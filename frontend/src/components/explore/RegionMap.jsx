import { useState } from "react";
import { Link } from "react-router";
// Public-domain Natural Earth v5.1.2, ne_110m_admin_0_countries, keyed by ADM0_A3.
// Path coordinates use x = 2 * (longitude + 180), y = 2 * (85 - latitude).
import countries from "./countries.json";

export default function RegionMap({ counts, selected, regionLink }) {
  const [detail, setDetail] = useState(false);
  const maxCount = Math.max(1, ...Object.entries(counts).filter(([key]) => key !== "unmapped").map(([, value]) => value));
  return <figure className="atlas-figure">
    <div className="atlas-map-tools" role="group" aria-label="Map extent">
      <button type="button" aria-pressed={!detail} onClick={() => setDetail(false)}>World</button>
      <button type="button" aria-pressed={detail} onClick={() => setDetail(true)}>Mediterranean</button>
    </div>
    <svg className="atlas-map" viewBox={detail ? "336 64 138 68" : "0 0 720 312"} aria-labelledby="map-title">
      <title id="map-title">Artifact counts by present-day region. Regions with matching records are selectable.</title>
      {Object.entries(countries).map(([code, [label, path]]) => {
        const count = counts[code] || 0;
        const shape = <path d={path} fillRule="evenodd" className={count ? "atlas-populated" : ""} fill={selected === code ? "#573550" : count ? `hsl(163 29% ${64 - 30 * Math.sqrt(count / maxCount)}%)` : "#e1dfcf"} />;
        return count ? <Link key={code} to={regionLink(code)} preventScrollReset aria-label={`${label}, ${count} ${count === 1 ? "artifact" : "artifacts"}`}><title>{label} · {count}</title>{shape}</Link> : <g key={code} aria-hidden="true">{shape}</g>;
      })}
    </svg>
    <figcaption><b>Present-day regions</b><span><i /> Artifacts with matched places</span>{selected && selected !== "unmapped" && <span><i className="atlas-selected-swatch" /> Selected region</span>}</figcaption>
  </figure>;
}
