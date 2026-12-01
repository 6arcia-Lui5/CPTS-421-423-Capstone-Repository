import EpiDocDownload from './EpiDocDownload';
import { safeHttpUrl, sourceInscriptionNote } from '../../lib/ingestApi';

export default function InscriptionDetails({ entries = [], record }) {
  const source = record?.sourceProvenance || {};
  const note = sourceInscriptionNote(source);
  const sourceXml = safeHttpUrl(source.epidocUrl);
  return <section className="record-reading min-w-0" aria-labelledby="record-inscriptions">
    <h2 className="record-inscription-heading" id="record-inscriptions">Inscriptions</h2>
    {entries.length === 0 ? <p className="text-base-content/70">No original inscription text has been recorded.</p>
      : entries.map((entry, index) => <section key={entry.id ?? index} className="space-y-2 min-w-0">
        <h3 className="record-reading-label">{entries.length > 1 ? `Inscription ${index + 1}` : 'Original lettering'}</h3>
        <p className="record-lettering whitespace-pre-wrap break-words" dir="auto">{entry.content}</p>
        {entry.translation && <div className="mt-3"><h4 className="record-reading-label">English translation</h4><p className="whitespace-pre-wrap break-words">{entry.translation}</p></div>}
        <details className="record-reading-details"><summary>Lettering details</summary><dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div><dt className="font-semibold">Language</dt><dd>{entry.language || "Not recorded"}</dd></div>
          <div><dt className="font-semibold">Script</dt><dd>{entry.script || "Not recorded"}</dd></div>
          <div><dt className="font-semibold">Serifs present</dt><dd>{entry.serifsPresent == null ? 'Unknown' : entry.serifsPresent ? "Yes" : "No"}</dd></div>
          <div><dt className="font-semibold">Stopmarks present</dt><dd>{entry.stopmarksPresent == null ? 'Unknown' : entry.stopmarksPresent ? "Yes" : "No"}</dd></div>
        </dl></details>
      </section>)}
    {note && <div><h3 className="record-reading-label">Museum inscription note</h3><p className="whitespace-pre-wrap break-words" dir="auto">{note}</p></div>}
    {source.edition && <div><h3 className="record-reading-label">Published edition</h3><p className="record-edition whitespace-pre-wrap break-words" dir="auto">{source.edition}</p></div>}
    {(source.editionXml || sourceXml || ((source.edition || note) && source.credit)) && <details className="record-reading-details"><summary>Edition sources and markup</summary>
      {source.editionXml && <div className="mt-3"><p className="font-medium">Published edition with editorial markup{source.languageCode ? ` (${source.languageCode})` : ''}</p><pre className="mt-1 whitespace-pre-wrap break-words text-sm">{source.editionXml}</pre></div>}
      {source.credit && <p className="mt-2 text-sm">{source.credit}{source.license ? ` · ${source.license}` : ''}</p>}
      {sourceXml && <a href={sourceXml} className="link text-sm" target="_blank" rel="noreferrer">Open the source EpiDoc XML</a>}
    </details>}
    {record && entries.length > 0 && <EpiDocDownload record={record} />}
  </section>;
}
