import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getImportSources, ingestError, museumNames, safeHttpUrl, searchMuseum } from '../../lib/ingestApi';
import { addDiscoveries } from '../../lib/discoveriesApi';
import useUserSync from '../../hooks/useUserSync';
import ResearchImage from './ResearchImage';

export default function MuseumDiscovery({ onPreview, previewBusy, title = 'Search external collections' }) {
  const account = useUserSync();
  const client = useQueryClient();
  const sources = useQuery({ queryKey: ['researchImportSources'], queryFn: ({ signal }) => getImportSources(signal), retry: false });
  const searchable = sources.data?.items?.filter(source => source.keywordSearch !== false)
    || Object.entries(museumNames).filter(([id]) => id !== 'isicily').map(([id, name]) => ({ id, name }));
  const [provider, setProvider] = useState('met');
  const [term, setTerm] = useState('');
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [added, setAdded] = useState(() => new Set());
  const [addErrors, setAddErrors] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const controller = useRef(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);
  function reset() { setResult(null); setSelected(new Set()); setAdded(new Set()); setAddErrors([]); setError(''); setMessage(''); }
  async function search(event, page = 1) {
    event?.preventDefault();
    setSelected(new Set()); setError(''); setMessage(''); setAddErrors([]); setBusy(true);
    const request = new AbortController(); controller.current = request;
    try {
      const next = await searchMuseum(provider, term, request.signal, page);
      if (mounted.current && !request.signal.aborted) setResult(next);
    } catch (failure) {
      if (mounted.current) setError(request.signal.aborted ? 'Search cancelled. Try another search when ready.' : ingestError(failure));
    } finally {
      if (mounted.current) setBusy(false);
      controller.current = null;
    }
  }
  async function preview() {
    if (previewing) return;
    setPreviewing(true); setError(''); setMessage('');
    try {
      await onPreview(result.provider, result.items.filter(item => selected.has(item.objectId)).map(item => item.objectId));
      if (mounted.current) setMessage('Preview ready. Review it before importing.');
    } catch (failure) { if (mounted.current) setError(ingestError(failure)); }
    finally { if (mounted.current) setPreviewing(false); }
  }
  async function addSelected() {
    if (!account.isSuccess || !selected.size || adding) return;
    setAdding(true); setError(''); setMessage(''); setAddErrors([]);
    const objectIds = result.items.filter(item => selected.has(item.objectId)).map(item => item.objectId);
    try {
      const saved = await addDiscoveries({ sourceProvider: result.provider, objectIds });
      await client.invalidateQueries({ queryKey: ['researchDiscoveries'] });
      if (mounted.current) {
        const failed = new Set(saved.errors.map(item => item.objectId));
        setAdded(current => new Set([...current, ...objectIds.filter(id => !failed.has(id))]));
        setSelected(new Set(objectIds.filter(id => failed.has(id))));
        setAddErrors(saved.errors);
        setMessage(`${saved.added} added. ${saved.existing} already in your research list. Existing decisions are unchanged.`);
      }
    } catch (failure) { if (mounted.current) setError(`${ingestError(failure)} Your selection is kept. You can check your research list before retrying.`); }
    finally { if (mounted.current) setAdding(false); }
  }
  const disabled = busy || previewBusy || previewing || adding;
  return <section className="card bg-base-300" aria-labelledby="museum-discovery-title"><div className="card-body space-y-4">
    <h2 id="museum-discovery-title" className="card-title">{title}</h2>
    <form onSubmit={search} className="flex flex-wrap items-end gap-3">
      <div className="form-control space-y-1 flex-1 min-w-48"><label htmlFor="museum-discovery-provider">Source</label><select id="museum-discovery-provider" className="select select-bordered w-full" value={provider} disabled={disabled} onChange={event => { setProvider(event.target.value); reset(); }}>
        {searchable.map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
      </select></div>
      <label className="form-control space-y-1 flex-1 min-w-48"><span>{provider === 'edh' ? 'Words in the inscription' : 'Search terms'}</span><input className="input input-bordered w-full" value={term} maxLength={80} required disabled={disabled} placeholder={provider === 'edh' ? 'e.g. votum' : 'e.g. coin pendant'} onChange={event => { setTerm(event.target.value); reset(); }} /></label>
      <button className="btn btn-primary" disabled={disabled || !term.trim()}>{busy ? 'Searching…' : 'Search source'}</button>
      {busy && <button type="button" className="btn btn-outline" onClick={() => controller.current?.abort()}>Cancel search</button>}
    </form>
    <details><summary className="cursor-pointer">How this search works</summary><div className="mt-2 space-y-2 max-w-prose">
      <p>Searches the selected source by keyword, with up to 25 objects per page. Word order, hyphen, and jewelry/jewellery variants share the page; an object may match multiple variants or appear again on another page. Add selected objects to your research list or preview their catalog import. Paging clears the current selection.</p>
      <p>Supported roots: blunder*, erro*, forg*, garble*, imitate*, nonsens*, pseudo*, mistake*. Each uses a short, explicit word list; other roots are rejected. French, German, and Italian terms can be entered directly; automatic translation is not included.</p>
    </div></details>
    {busy && <p role="status">Searching the source. This can take up to 18 seconds.</p>}
    {result && <>
      <p role="status">{result.items.length} objects on page {result.page || 1} of {result.totalPages || 1}{result.partial ? ' (some results may be incomplete)' : ''}.</p>
      <div className="flex flex-wrap items-center gap-3" aria-label="Museum search pages">
        <button type="button" className="btn btn-sm btn-outline" disabled={disabled || !(result.page > 1)} onClick={() => search(null, result.page - 1)}>Previous results</button>
        <button type="button" className="btn btn-sm btn-outline" disabled={disabled || !result.hasNext} onClick={() => search(null, result.page + 1)}>Next results</button>
        {result.partial && <button type="button" className="btn btn-sm btn-outline" disabled={disabled} onClick={() => search(null, result.page || 1)}>Retry this page</button>}
        <button type="button" className="btn btn-sm btn-outline" disabled={disabled || !result.items.length} onClick={() => setSelected(new Set(result.items.map(item => item.objectId)))}>Select this page</button>
      </div>
      {result.warnings?.length > 0 && <div role="status" className="space-y-2">{result.warnings.map(warning => <p key={warning}>{warning}</p>)}</div>}
      {result.items.length === 0 && <p>Try a broader term or choose another source.</p>}
      <ul className="divide-y divide-base-content/15">{result.items.map(item => <li key={item.key} className="py-4 flex items-start gap-4">
        <ResearchImage record={item} className="w-20 h-20 object-contain rounded-lg shrink-0 bg-base-100" />
        <div className="min-w-0 flex-1 space-y-2">
          <label className="flex items-start gap-3 font-semibold"><input type="checkbox" className="checkbox checkbox-sm mt-1 shrink-0" disabled={disabled} checked={selected.has(item.objectId)} onChange={event => setSelected(current => {
            const next = new Set(current); if (event.target.checked) next.add(item.objectId); else next.delete(item.objectId); return next;
          })} /><span className="break-words">{item.itemName}</span></label>
          {item.researchList || added.has(item.objectId) ? <div className="flex flex-wrap items-center gap-3"><span className="badge badge-outline">{item.researchList?.decision === 'kept' ? 'Kept' : item.researchList?.decision === 'dismissed' ? 'Dismissed earlier' : 'In research list'}</span><Link className="link text-sm" to={`/discoveries?status=${item.researchList?.decision || 'active'}`}>Review decision</Link></div> : null}
          {safeHttpUrl(item.sourceUrl) && <a className="link inline-block" href={safeHttpUrl(item.sourceUrl)} target="_blank" rel="noreferrer">View source record</a>}
          <details><summary className="cursor-pointer">Details</summary><dl className="mt-2 space-y-1 break-words">
            <div><dt className="font-semibold inline">Source: </dt><dd className="inline">{item.museumName}</dd></div>
            <div><dt className="font-semibold inline">Object ID: </dt><dd className="inline">{item.objectId}</dd></div>
            <div><dt className="font-semibold inline">Matched searches: </dt><dd className="inline">{item.matches.join(', ')}</dd></div>
            <div><dt className="font-semibold inline">Retrieved: </dt><dd className="inline">{new Date(item.retrievedAt).toLocaleString()}</dd></div>
          </dl></details>
        </div>
      </li>)}</ul>
      <details><summary className="cursor-pointer">Queries tried</summary><ul className="mt-2 space-y-1">{result.queries.map(query => <li key={query.query} className="break-words">{query.query}: {query.error || `${query.total} museum matches`}</li>)}</ul></details>
      {result.items.length > 0 && <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={disabled || !selected.size || !account.isSuccess} onClick={addSelected}>{adding ? 'Adding to research list…' : `Add selected to research list (${selected.size})`}</button>
        <button type="button" className="btn btn-outline" disabled={disabled || !selected.size || !account.isSuccess} onClick={preview}>{previewBusy || previewing ? 'Preparing preview…' : `Preview selected (${selected.size})`}</button>
        <Link className="link" to="/discoveries">Open research list</Link>
      </div>}
      {result.items.length > 0 && account.isPending ? <p role="status">Connecting your account before saving…</p> : null}
      {result.items.length > 0 && account.isError ? <p role="alert">{ingestError(account.error)} <button className="link" onClick={() => account.refetch()}>Reconnect account</button></p> : null}
    </>}
    {message && <p role="status">{message}</p>}
    {addErrors.length ? <ul role="alert" className="list-disc pl-5">{addErrors.map(item => <li key={item.objectId}>Object {item.objectId}: {item.message}</li>)}</ul> : null}
    {error && <p role="alert">{error}</p>}
  </div></section>;
}
