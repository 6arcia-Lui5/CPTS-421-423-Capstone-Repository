import { ArrowUpRight } from "lucide-react";
import RecordLink from "./RecordLink";
import ResearchImage from "./ResearchImage";
import { formatYear } from "./research/catalogParams";

export default function RecordCard({ record }) {
  const years = [...new Set([record.dateStart, record.dateEnd].map(formatYear).filter(Boolean))].join(" – ");
  const date = record.dateCulturePeriod || years;
  const excerpt = record.inscriptions?.find(entry => entry.content?.trim())?.content;
  const attribution = record.sourceProvenance?.attribution?.display;
  const facts = [record.materials, record.productionPlace].filter(Boolean).join(" · ");
  const fallback = excerpt
    ? <div className="catalog-reading"><span>Inscription excerpt</span><blockquote dir="auto">{excerpt}</blockquote></div>
    : (attribution || facts) && <div className="catalog-facts">
      <span>{record.imageSourceUrl || record.primaryImage ? "Image unavailable" : "Object details"}</span>
      <strong>{attribution || record.objectType?.name}</strong><p>{facts}</p>
    </div>;
  return <RecordLink id={record.id} className="catalog-object">
    <div className="catalog-object-photo"><ResearchImage record={record} className="catalog-object-image" fallback={fallback} /></div>
    <div className="catalog-object-title"><h3>{record.itemName}</h3><ArrowUpRight size={16} aria-hidden="true" /></div>
    {date && <p>{date}</p>}
    {record.museumName && <p>{record.museumName}</p>}
    {record.moderationStatus && record.moderationStatus !== "approved" && <p className="object-status">{record.moderationStatus === "changes_requested" ? "Changes requested" : "Pending approval"}</p>}
  </RecordLink>;
}
