import { Landmark, FileSpreadsheet, Hash } from "lucide-react";
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import MuseumDiscovery from '../components/MuseumDiscovery';
import ImportDestination from '../components/ImportDestination';
import { recordFields } from '../components/recordFields';
import { commitImport, getImportJob, getImportJobs, getImportSources, importProgressIssue, ingestError, invalidateCatalog, museumNames, objectIdHint, parseObjectIds, previewImport, selectableRows, sourceInscriptionNote, validateImportFile } from '../../lib/ingestApi';

const empty = [];
const fields = [...recordFields.filter(field => !field.key.startsWith('inscription')).map(field => ({ value: field.key, label: field.key === 'objectTypeId' ? 'Object type ID (UUID)' : field.label })),
  { value: 'dateStart', label: 'Start year (signed)' }, { value: 'dateEnd', label: 'End year (signed)' },
  { value: 'objectTypeName', label: 'Object type name' },
  { value: 'inscriptionContent', label: 'Inscription: literal original text' },
  { value: 'inscriptionLanguage', label: 'Inscription: language' },
  { value: 'inscriptionScript', label: 'Inscription: script' },
  { value: 'inscriptionTranslation', label: 'Inscription: translation (optional)' }];
const text = value => value === null || value === undefined || value === '' ? 'Unknown' : typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const isDuplicate = row => row.duplicate || !!row.duplicateRecordId;
const repeatsInput = row => !row.duplicateRecordId && row.warnings?.some(warning => warning.startsWith('Duplicate of preview row '));
const sourceName = job => job.sourceProvider ? museumNames[job.sourceProvider] || job.sourceProvider : 'Spreadsheet';
const when = value => value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';

function jobOutcome(job) {
  const added = job.importedCount ?? 0;
  if (added) return `${added} added${job.status === 'partial' ? ', paused' : ''}`;
  if (['completed', 'completed_with_errors', 'complete', 'committed'].includes(job.status)) return 'Nothing added';
  return 'Preview, nothing added yet';
}

function missingSourceDetails(row) {
  if (!row.source?.provider || row.errors?.length) return [];
  const { data, source } = row;
  return [
    !data.materials && 'material',
    (data.dateStart == null || data.dateEnd == null) && 'date range',
    !data.productionPlace && !data.findspot && 'origin or findspot',
    source.provider === 'chicago' && !source.attribution?.primaryName && 'artist attribution',
    (data.inscribed || sourceInscriptionNote(source)) && !data.inscriptions?.length && 'literal reading',
    data.inscriptions?.some(reading => !reading.language) && 'inscription language',
    data.inscriptions?.some(reading => !reading.script) && 'inscription script',
  ].filter(Boolean);
}

function ImportPreview({ job, reload, editMapping, hasOriginalFile }) {
  const client = useQueryClient();
  const [selected, setSelected] = useState(() => new Set(selectableRows(job.rows)));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const pause = useRef(false);
  const mounted = useRef(true);
  const heading = useRef(null);
  useEffect(() => {
    mounted.current = true;
    // The review renders above the setup forms, so bring it into view when it opens.
    heading.current?.focus();
    return () => { mounted.current = false; pause.current = true; };
  }, []);
  const rows = job.rows || empty;
  const allowed = selectableRows(rows);
  const chosen = allowed.filter(number => selected.has(number));
  const progress = result || job.progress;
  const imported = progress?.importedCount ?? progress?.imported ?? 0;
  const started = !!result || (progress && imported + (progress.skippedCount ?? progress.skipped ?? 0) > 0) || job.status === 'partial';
  const finished = ['completed', 'completed_with_errors', 'complete', 'committed'].includes(result?.status || job.status) || (started && progress?.remaining === 0);
  const pending = rows.filter(row => !row.state);
  const duplicates = pending.filter(isDuplicate);
  const existingDuplicates = duplicates.filter(row => !repeatsInput(row));
  const invalid = pending.filter(row => row.errors?.length && !isDuplicate(row));
  const destination = job.collectionId ? <Link className="link" to={`/collections/${job.collectionId}`}>{job.collectionTitle || 'Selected collection'}</Link> : null;
  async function commit() {
    if (!confirmed || !chosen.length || busy || uncertain) return;
    setBusy(true); setError(''); setMessage(''); pause.current = false;
    try {
      let previous = result || job.progress;
      // Bound each explicit start. Pausing never aborts an in-flight write.
      for (let batch = 0; batch < 40 && !pause.current && mounted.current; batch += 1) {
        const next = await commitImport(job.id, chosen);
        if (mounted.current) setResult(next);
        const issue = importProgressIssue(next, previous);
        if (issue) {
          if (mounted.current) {
            setError(issue);
            setUncertain(true);
          }
          break;
        }
        if (next.remaining === 0 || ['completed', 'complete', 'committed'].includes(next.status)) break;
        const savedJob = await getImportJob(job.id);
        client.setQueryData(['researchImport', String(job.id)], savedJob);
        if (!selectableRows(savedJob.rows).some(number => chosen.includes(number))) {
          if (mounted.current) setMessage('The selected records have been processed. Other unselected rows remain in the saved job.');
          break;
        }
        previous = next;
        if (mounted.current) setMessage(`Saved batch ${batch + 1}. Continuing with up to 25 more selected rows.`);
        if (batch === 39 && mounted.current) setMessage('Import paused after 40 batches. Review progress and resume to continue.');
      }
      if (pause.current && mounted.current) setMessage('Import paused after the current batch. Saved records are retained. Resume to continue.');
      if (mounted.current) {
        const refreshed = await reload();
        if (refreshed.error) throw refreshed.error;
      }
    } catch (failure) {
      if (mounted.current) {
        setError(`${ingestError(failure)} The request may have reached the server. Check import status before trying again.`);
        setUncertain(true);
      }
    } finally {
      await Promise.all([invalidateCatalog(client), client.invalidateQueries({ queryKey: ['researchImports'] })]);
      if (mounted.current) { setBusy(false); setConfirmed(false); }
    }
  }
  async function reloadProgress() {
    setBusy(true);
    try {
      const next = await reload();
      if (next.error) throw next.error;
      setResult(null); setUncertain(false); setError(''); setConfirmed(false); setMessage('Status checked. Review the new rows below before starting or resuming.');
    } catch (failure) { setError(ingestError(failure)); setUncertain(true); }
    finally { setBusy(false); }
  }
  const onlyDuplicate = existingDuplicates.length === 1 && pending.length === 1 ? existingDuplicates[0] : null;
  const addedRows = rows.filter(row => row.state === 'imported' && row.recordId);
  const singleNewId = imported === 1 ? addedRows[0]?.recordId || result?.recordIds?.[0] : null;
  let headline;
  if (finished) headline = null;
  else if (allowed.length) headline = `${plural(allowed.length, 'new artifact')} can be added.`;
  else if (onlyDuplicate) headline = onlyDuplicate.data?.itemName || 'Existing artifact';
  else if (existingDuplicates.length === pending.length && pending.length) headline = `All ${existingDuplicates.length} are already in the catalog. Nothing to import.`;
  else if (invalid.length) headline = 'Nothing can be imported yet.';
  else headline = 'Nothing to import.';
  const notes = finished ? [] : [
    allowed.length > 0 && duplicates.length > 0 && `${plural(duplicates.length, 'duplicate')} will be skipped.`,
    invalid.length > 0 && (job.sourceType === 'spreadsheet' ? 'Check the flagged rows and spreadsheet columns, then preview again.' : 'Check the flagged source records before creating a fresh preview.'),
  ].filter(Boolean);
  const showStatusCheck = !busy && (uncertain || (started && !finished));
  return <section className="card bg-base-300" aria-labelledby="import-preview-title"><div className="card-body space-y-5 max-sm:px-4">
    <div className="space-y-2">
      <h2 id="import-preview-title" ref={heading} tabIndex={-1} className="card-title focus:outline-none">Import preview</h2>
      {headline && <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-[1_1_6.5rem]">
          <p className="break-words text-lg font-semibold sm:text-xl">{headline}</p>
          {onlyDuplicate && <p className="text-sm text-base-content/75">Already in the catalog. Nothing to import.</p>}
        </div>
        {onlyDuplicate?.duplicateRecordId && <Link className="btn btn-sm btn-outline shrink-0" to={`/record/${onlyDuplicate.duplicateRecordId}`}>View existing record</Link>}
      </div>}
      {notes.map(note => <p key={note}>{note}</p>)}
      {started && !finished && <p>{plural(imported, 'artifact')} added so far.</p>}
    </div>
    {finished && <div role="status" className="space-y-2">
      <p className="text-xl font-semibold">This job has finished. {imported ? `${plural(imported, 'artifact')} added to the catalog.` : 'No new records were imported.'}</p>
      {destination && <p>Collection: {destination}</p>}
      <div className="flex flex-wrap gap-4">
        {singleNewId && <Link className="link" to={`/record/${singleNewId}`}>Open the new record</Link>}
        {imported > 0 && <Link className="link" to={job.sourceProvider ? '/search?sourceProvider=' + encodeURIComponent(job.sourceProvider) : '/search'}>Browse this source in the catalog</Link>}
      </div>
    </div>}
    {!finished && allowed.length > 0 && <div className="rounded-box border border-primary/50 bg-base-100 p-4 space-y-3">
      <dl className="grid sm:grid-cols-2 gap-2">
        <div><dt className="text-sm text-base-content/70">Will add</dt><dd className="font-semibold">{chosen.length} of {plural(allowed.length, 'new artifact')}</dd></div>
        <div><dt className="text-sm text-base-content/70">Destination</dt><dd className="font-semibold">{destination ? <>Catalog and {destination}</> : 'Catalog only'}</dd></div>
      </dl>
      {allowed.length > 1 && <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => { setSelected(new Set(allowed)); setConfirmed(false); }}>Select valid new rows</button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => { setSelected(new Set()); setConfirmed(false); }}>Clear selection</button>
      </div>}
      <label className="flex items-start gap-2"><input type="checkbox" className="checkbox checkbox-sm" disabled={busy || uncertain || !chosen.length} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />I confirm importing the selected new records.</label>
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary" disabled={busy || uncertain || !confirmed || !chosen.length} onClick={commit}>{busy ? 'Importing selected records...' : started ? 'Resume import' : 'Start import'}</button>{busy && <button className="btn btn-outline" onClick={() => { pause.current = true; setMessage('Pause requested. Waiting for the current batch to finish.'); }}>Pause after current batch</button>}</div>
      <details className="text-sm"><summary className="cursor-pointer">How importing works</summary><ul className="list-disc pl-5 mt-2 space-y-1 max-w-prose">
        <li>Rows are added in batches of up to 25. Pause stops after the current batch; reopen this job from My imports to resume.</li>
        <li>Rows already in the catalog are skipped. Existing records are never changed.</li>
        <li>Museum photographs stay as links to the source. Importing does not copy photographs or run transcription.</li>
      </ul></details>
    </div>}
    {showStatusCheck && <button type="button" className="btn btn-sm btn-outline" onClick={reloadProgress}>Check import status</button>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {error && <p role="alert" className="alert alert-error">{error}</p>}
    <div className="space-y-2">
      {!(onlyDuplicate && rows.length === 1) && <h3 className="font-semibold">{rows.length === 1 ? 'Source row' : `Source rows (${rows.length})`}</h3>}
      <div className="space-y-3 max-h-[36rem] overflow-auto">
        {rows.map(row => {
          const missing = missingSourceDetails(row);
          const selectable = allowed.includes(row.rowNumber) && !finished;
          const label = row.state || (repeatsInput(row) ? 'repeats a source row' : isDuplicate(row) ? 'already in catalog' : row.errors?.length ? 'needs fixes' : 'new');
          return <details key={row.rowNumber} className="rounded-lg bg-base-100 p-3">
            <summary className="cursor-pointer break-words">{row === onlyDuplicate && rows.length === 1 ? 'Source details' : <>Row {row.rowNumber}: {text(row.data?.itemName)} <span className="badge badge-sm badge-outline ml-1">{label}</span></>}{missing.length > 0 && <span className="ml-2 text-sm text-base-content/70">{missing.length} {missing.length === 1 ? 'detail' : 'details'} to review</span>}</summary>
            {missing.length > 0 && <p className="my-2 text-sm">Missing from this draft: {missing.join(', ')}.</p>}
            {selectable && <label className="flex items-center gap-2 py-3"><input type="checkbox" className="checkbox checkbox-sm" checked={selected.has(row.rowNumber)} disabled={busy} onChange={event => {
              setSelected(current => { const next = new Set(current); if (event.target.checked) next.add(row.rowNumber); else next.delete(row.rowNumber); return next; }); setConfirmed(false);
            }} />Import row {row.rowNumber}</label>}
            {row.duplicateRecordId && (row !== onlyDuplicate || !headline) && <p className="my-2 flex flex-wrap items-center justify-between gap-2">
              Already in the catalog. <Link className="link" to={`/record/${row.duplicateRecordId}`}>View existing record</Link>
            </p>}
            {!!row.warnings?.length && <ul className="list-disc pl-5 text-sm">{row.warnings.map((warning, i) => <li key={i}>Warning: {text(warning)}</li>)}</ul>}
            {!!row.errors?.length && <ul className="list-disc pl-5 text-sm text-error">{row.errors.map((failure, i) => <li key={i}>Error: {text(failure)}</li>)}</ul>}
            <h4 className="font-semibold mt-3">Mapped source facts</h4>
            <dl className="grid sm:grid-cols-2 gap-3 text-sm mt-2">{Object.entries(row.data || {}).map(([key, value]) => <div key={key}><dt className="font-semibold">{fields.find(field => field.value === key)?.label || key}</dt><dd className="whitespace-pre-wrap break-words">{text(value)}</dd></div>)}</dl>
            {row.source && <details className="mt-3"><summary className="cursor-pointer">Original source facts</summary><pre className="text-xs whitespace-pre-wrap break-words mt-2">{text(row.source)}</pre></details>}
          </details>;
        })}
      </div>
    </div>
    {!!job.columns?.length && !finished && <button type="button" disabled={busy} className="btn btn-sm btn-outline w-fit" onClick={editMapping}>{hasOriginalFile ? 'Review spreadsheet columns' : 'Choose original spreadsheet to revise columns'}</button>}
    <details className="text-sm"><summary className="cursor-pointer">Preview details</summary><div className="mt-2 space-y-2">
      <p>Job {job.id}. Status: {text(result?.status || job.status)}.</p>
      <p>{job.summary?.total ?? rows.length} rows; {job.summary?.valid ?? 'Unknown'} valid; {job.summary?.invalid ?? 'Unknown'} invalid; {job.summary?.duplicates ?? 'Unknown'} duplicates.</p>
      {progress && <p>Imported: {imported}. Skipped: {progress.skippedCount ?? progress.skipped ?? 0}. Errors: {progress.errorCount ?? progress.errors ?? 0}. Unprocessed rows, including duplicates: {progress.remaining ?? 'Unknown'}.</p>}
      {job.columns?.length > 0 && <><h4 className="font-semibold">Saved column mapping</h4><dl className="grid sm:grid-cols-2 gap-2">{job.columns.map(column => <div key={column}><dt className="font-semibold">{column}</dt><dd>{fields.find(field => field.value === job.mapping?.[column])?.label || job.mapping?.[column] || 'Ignored'}</dd></div>)}</dl><p>To change mappings, choose the original file and create a fresh preview.</p></>}
    </div></details>
  </div></section>;
}

export default function ImportPage() {
  const [params, setParams] = useSearchParams();
  const jobId = params.get('job');
  const collectionId = params.get('collection') || '';
  const client = useQueryClient();
  const [provider, setProvider] = useState('met');
  const [method, setMethod] = useState('museum');
  const [file, setFile] = useState(null);
  const [fileJobId, setFileJobId] = useState(null);
  const fileInput = useRef(null);
  const [ids, setIds] = useState('');
  const [mapping, setMapping] = useState({});
  const [columns, setColumns] = useState([]);
  const [busy, setBusy] = useState('');
  const [fileError, setFileError] = useState('');
  const [idError, setIdError] = useState('');
  const controller = useRef(null);
  const historyPanel = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  const sources = useQuery({ queryKey: ['researchImportSources'], queryFn: ({ signal }) => getImportSources(signal), retry: false });
  const jobs = useQuery({ queryKey: ['researchImports'], queryFn: ({ signal }) => getImportJobs(signal), retry: false });
  const preview = useQuery({ queryKey: ['researchImport', jobId], queryFn: ({ signal }) => getImportJob(jobId, signal), enabled: !!jobId, retry: false });
  const museums = sources.data?.items || Object.entries(museumNames).map(([id, name]) => ({ id, name }));
  function openJob(id) {
    if (historyPanel.current) historyPanel.current.open = false;
    setParams({ job: String(id), ...(collectionId && { collection: collectionId }) });
  }
  function showOptions(nextMethod) {
    setMethod(nextMethod);
    if (nextMethod === 'file' && jobId && jobId !== fileJobId) {
      setFile(null); setFileJobId(null); setMapping({}); setColumns([]);
      if (fileInput.current) fileInput.current.value = '';
    }
    const destinationId = preview.data?.collectionId || collectionId;
    setParams(destinationId ? { collection: destinationId } : {});
  }
  async function previewDiscovered(sourceProvider, objectIds) {
    setBusy('museum');
    try {
      const next = await previewImport({ sourceProvider, objectIds, collectionId });
      client.setQueryData(['researchImport', String(next.id)], next);
      openJob(next.id);
      await client.invalidateQueries({ queryKey: ['researchImports'] });
    } finally { setBusy(''); }
  }
  async function makePreview(event, kind) {
    event.preventDefault();
    const setError = kind === 'file' ? setFileError : setIdError;
    setFileError(''); setIdError('');
    let objectIds;
    try {
      if (kind === 'file') { const message = validateImportFile(file); if (message) throw new Error(message); }
      else objectIds = parseObjectIds(ids, provider);
    } catch (failure) { setError(ingestError(failure)); return; }
    setBusy(kind); controller.current = new AbortController();
    try {
      const input = kind === 'file' ? { file, mapping: Object.keys(mapping).length ? mapping : undefined } : { sourceProvider: provider, objectIds };
      const next = await previewImport({ ...input, collectionId }, controller.current.signal);
      client.setQueryData(['researchImport', String(next.id)], next);
      openJob(next.id);
      if (kind === 'file') { setFileJobId(String(next.id)); setColumns(next.columns || []); setMapping(next.mapping || {}); }
      await client.invalidateQueries({ queryKey: ['researchImports'] });
    } catch (failure) { setError(controller.current.signal.aborted ? 'Preview cancelled. No artifacts were created.' : ingestError(failure)); }
    finally { setBusy(''); controller.current = null; }
  }
  const cancel = <button type="button" className="btn btn-outline" onClick={() => controller.current?.abort()}>Cancel preview</button>;
  return <div className="max-w-5xl mx-auto space-y-6">
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <h1 className="catalog-page-title">Import artifacts</h1>
      <details ref={historyPanel} className="min-w-0 max-w-full open:w-full">
        <summary className="cursor-pointer link font-semibold">My imports</summary>
        <div className="mt-3 space-y-2">
          <p className="text-sm text-base-content/70">Your previews and imports from the last 30 days.</p>
          {jobs.isPending && <p role="status">Loading your imports…</p>}
          {jobs.error && <p role="alert">{ingestError(jobs.error)} <button type="button" className="btn btn-sm" onClick={() => jobs.refetch()}>Retry</button></p>}
          {jobs.data?.items?.length === 0 && <p>No imports yet.</p>}
          <ul className="divide-y divide-base-content/15">{jobs.data?.items?.map(job => <li key={job.id}>
            <button type="button" className="w-full text-left py-2 hover:bg-base-200 rounded px-2" aria-current={String(job.id) === jobId ? 'true' : undefined} onClick={() => openJob(job.id)}>
              <span className="link font-semibold">{sourceName(job)}</span>{job.totalRows != null && <span>, {plural(job.totalRows, 'row')}</span>}
              <span className="block text-sm text-base-content/70">{[when(job.createdAt), jobOutcome(job)].filter(Boolean).join(' · ')}</span>
            </button>
          </li>)}</ul>
        </div>
      </details>
    </div>
    {jobId && <button type="button" className="btn btn-ghost btn-sm" onClick={() => showOptions(method)}>Back to import options</button>}
    {jobId && preview.isFetching && !preview.data && <p role="status">Loading saved preview…</p>}
    {jobId && preview.error && <p role="alert" className="alert alert-error">{ingestError(preview.error)} <button type="button" className="btn btn-sm" onClick={() => preview.refetch()}>Retry loading preview</button></p>}
    {jobId && preview.data && <ImportPreview key={preview.data.id} job={preview.data} reload={preview.refetch} editMapping={() => showOptions('file')} hasOriginalFile={!!file && jobId === fileJobId} />}
    <div hidden={!!jobId}>
    <p className="max-w-prose text-base-content/75">Preview source records here. Confirm an import to add the selected artifacts to your catalog.</p>
    <div role="group" aria-label="Import method" className="import-methods">
      {[
        ['museum','Find in a museum','Search a collection by keyword.',<Landmark key="icon" size={21} />],
        ['file','Upload a spreadsheet','Map the columns in your file.',<FileSpreadsheet key="icon" size={21} />],
        ['ids','Use known object IDs','Look up specific museum records.',<Hash key="icon" size={21} />],
      ].map(([id,label,description,icon]) => <button key={id} type="button" aria-label={label} aria-pressed={method === id}
        disabled={!!busy} onClick={() => setMethod(id)}>{icon}<strong>{label}</strong><span>{description}</span></button>)}
    </div>
    <div className="import-workspace">
    <aside className="import-destination"><ImportDestination value={collectionId} disabled={!!busy} onChange={id => setParams(id ? { collection: id } : {})} /></aside>
    <div className="import-entry">
    <div hidden={method !== 'museum'}>
    <MuseumDiscovery title="Find in a museum" onPreview={previewDiscovered} previewBusy={!!busy} />
    </div>
    <div hidden={method !== 'file'}><form className="card bg-base-300" onSubmit={event => makePreview(event, 'file')} aria-labelledby="import-file-title"><div className="card-body space-y-4">
      <h2 id="import-file-title" className="card-title">Upload a spreadsheet</h2>
      <label className="form-control space-y-1"><span>CSV or XLSX file, up to 4 MiB</span><input ref={fileInput} type="file" accept=".csv,.xlsx" className="file-input file-input-bordered w-full" disabled={!!busy} onChange={event => { setFile(event.target.files?.[0] || null); setFileJobId(null); setColumns([]); setMapping({}); }} /></label>
      {columns.length > 0 && <fieldset className="space-y-3"><legend className="font-semibold">Column mapping</legend><p className="text-sm">Change mappings, then create a fresh preview. Unmapped columns are ignored.</p><div className="grid sm:grid-cols-2 gap-3">{columns.map(column => <label key={column} className="form-control space-y-1"><span>{column}</span><select className="select select-bordered w-full" disabled={!!busy} value={mapping[column] || ''} onChange={event => setMapping(current => ({ ...current, [column]: event.target.value }))}><option value="">Ignore column</option>{fields.map(field => <option key={field.value} value={field.value}>{field.label}</option>)}</select></label>)}</div></fieldset>}
      <details className="text-sm"><summary className="cursor-pointer">Mapping inscriptions and missing facts</summary><div className="mt-2 space-y-2 max-w-prose text-base-content/80">
        <p>Map an inscription’s literal original text, language and script together. Translation is optional. Incomplete inscription fields show as row errors.</p>
        <p>Missing source facts stay unknown. Descriptions and translations are never used as original inscription text.</p>
      </div></details>
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary" disabled={!!busy}>{busy === 'file' ? 'Preparing preview...' : 'Create preview'}</button>{busy === 'file' && cancel}</div>
      {fileError && <p role="alert" className="alert alert-error">{fileError}</p>}
    </div></form></div>
    <div hidden={method !== 'ids'}><form aria-labelledby="import-id-title" className="card bg-base-300" onSubmit={event => makePreview(event, 'ids')}><div className="card-body space-y-4">
      <h2 id="import-id-title" className="card-title">Preview known object IDs</h2>
        <label className="form-control space-y-1 max-w-xl"><span>Source</span><select className="select select-bordered w-full" value={provider} disabled={!!busy} onChange={event => setProvider(event.target.value)}>
          {museums.map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
        </select></label>
        <label className="form-control space-y-1"><span>Object IDs (up to 25)</span><textarea className="textarea textarea-bordered w-full" value={ids} disabled={!!busy} onChange={event => setIds(event.target.value)} aria-describedby="import-id-help" /><span className="text-sm" id="import-id-help">{objectIdHint(provider)}</span></label>
        <div className="flex flex-wrap gap-2"><button className="btn btn-primary" disabled={!!busy}>{busy === 'ids' ? 'Preparing preview...' : 'Preview IDs'}</button>{busy === 'ids' && cancel}</div>
        {idError && <p role="alert" className="alert alert-error">{idError}</p>}
    </div></form></div>
    </div></div></div>
  </div>;
}
