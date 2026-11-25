import { useMutation } from '@tanstack/react-query';
import { getCurrentSource, ingestError, museumNames, safeHttpUrl, sourceInscriptionNote } from '../../lib/ingestApi';
import { formatYear } from './research/catalogParams';

const fields = [
  ['itemName', 'Title'], ['museumNumber', 'Accession number'], ['materials', 'Material'],
  ['dateCulturePeriod', 'Published date'], ['dateStart', 'Start year'], ['dateEnd', 'End year'],
  ['productionPlace', 'Production / stated origin'], ['findspot', 'Findspot'], ['dimensions', 'Dimensions'],
  ['inscriptions', 'Inscription text'], ['inscriptionNote', 'Inscription note'], ['edition', 'Published edition'],
];

function valueFor(data, provenance, key) {
  if (key === 'inscriptions') return data.inscriptions?.map(entry => entry.content).join('\n\n');
  if (key === 'inscriptionNote') return sourceInscriptionNote(provenance);
  if (key === 'edition') return provenance?.edition || provenance?.editionXml;
  if (key === 'dateStart' || key === 'dateEnd') return formatYear(data[key]);
  return data[key];
}

export default function SourceComparison({ record }) {
  const lookup = useMutation({ mutationFn: () => getCurrentSource(record.id), retry: false });
  const latest = lookup.data;
  return <div className="space-y-2">
    <button type="button" className="btn btn-outline btn-sm" disabled={lookup.isPending} onClick={() => lookup.mutate()}>
      {lookup.isPending ? 'Reading source…' : 'Compare with current source'}
    </button>
    {lookup.isError && <p role="alert" className="text-error text-sm">{ingestError(lookup.error)}</p>}
    {latest && <div className="space-y-2">
      <p className="text-sm">{museumNames[latest.source.provider]} · {latest.source.objectId} · Retrieved {new Date(latest.source.retrievedAt).toLocaleString()}</p>
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">Saved catalog values and current source values</caption>
        <thead><tr className="text-left"><th className="w-1/4">Field</th><th>Saved catalog</th><th>Current source</th></tr></thead>
        <tbody>{fields.map(([key, label]) => {
          const saved = valueFor(record, record.sourceProvenance, key);
          const current = valueFor(latest.data, latest.source, key);
          if (!saved && !current) return null;
          return <tr key={key} className="align-top border-t border-base-content/20">
            <th scope="row" className="py-2 pr-2 text-left break-words">{label}</th>
            {[saved, current].map((value, index) => <td key={index} className="py-2 pr-2 whitespace-pre-wrap break-words" dir="auto">{value || 'Unknown'}</td>)}
          </tr>;
        })}</tbody>
      </table>
      {safeHttpUrl(latest.source.url) && <a className="link text-sm" href={latest.source.url} target="_blank" rel="noreferrer">Open current source record</a>}
      <details><summary className="cursor-pointer text-sm">Current source attribution and provenance</summary>
        <pre className="whitespace-pre-wrap break-words text-xs mt-2">{JSON.stringify(latest.source, null, 2)}</pre>
      </details>
    </div>}
  </div>;
}
