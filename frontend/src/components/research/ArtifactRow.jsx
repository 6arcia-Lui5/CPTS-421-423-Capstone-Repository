import { ArrowRight } from "lucide-react";
import { museumNames } from "../../../lib/ingestApi";
import { catalogDate } from "./catalogParams";
import RecordLink from "../RecordLink";
import ResearchImage from "../ResearchImage";

export default function ArtifactRow({ record, selection, actions, showStatus = false }) {
  const source = record.sourceProvenance || {};
  const culture = Array.isArray(source.culture) ? source.culture.join(", ") : source.culture;
  const location = record.productionPlace || culture || (record.findspot && `Findspot: ${record.findspot}`);
  const context = [location, record.materials || record.technique || record.objectType?.name].filter(Boolean).join(" · ");
  const museum = record.museumName || museumNames[record.sourceProvider];
  return <article className="artifact-row">
    {selection}
    <RecordLink id={record.id} className="row-photo" aria-label={`Open record for ${record.itemName}`}>
      <ResearchImage record={record} className="row-image" />
    </RecordLink>
    <div className="row-copy">
      <h3><RecordLink id={record.id}>{record.itemName}</RecordLink></h3>
      <p className="row-facts"><strong>{catalogDate(record)}</strong>{context && <span> · {context}</span>}</p>
      {museum && <p className="row-institution">{museum}</p>}
      {showStatus && <p className="row-review">{record.moderationStatus === "approved" ? "Approved" : record.moderationStatus === "changes_requested" ? "Changes requested" : record.moderationStatus === "pending" ? "Pending approval" : "Approval unrecorded"}</p>}
    </div>
    <div className="row-actions">{actions || <RecordLink id={record.id} aria-label={`View ${record.itemName}`} className="row-open"><ArrowRight size={19} /></RecordLink>}</div>
  </article>;
}
