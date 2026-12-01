import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import api from "../../lib/axios";
import RecordLink from "../components/RecordLink";
import { QueryError } from "../components/research/CatalogFeedback";
import { catalogDate, validateDateRange } from "../components/research/catalogParams";
import RegionMap from "../components/explore/RegionMap";
import countries from "../components/explore/countries.json";
import "./explore.css";

const regionName = code => code === "unmapped" ? "Unmapped places" : countries[code]?.[0] || code;

function ExploreFilters({ params, apply }) {
  const [error, setError] = useState("");
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const changes = Object.fromEntries(Array.from(form, ([key, value]) => [key, value.trim()]));
    const message = validateDateRange(changes);
    setError(message);
    if (!message) apply(changes);
  }
  return <form className="atlas-filters" onSubmit={submit}>
    <label>Place name<input name="place" maxLength={200} className="input input-bordered" placeholder="Any place" defaultValue={params.place} /></label>
    <label>From year<input name="dateFrom" className="input input-bordered" placeholder="-500" defaultValue={params.dateFrom} /></label>
    <label>To year<input name="dateTo" className="input input-bordered" placeholder="200" defaultValue={params.dateTo} /></label>
    <button className="btn btn-primary" type="submit">Apply filters</button>
    <p className="atlas-help">Use a minus sign for BCE. A year range includes artifacts whose recorded dates overlap it.</p>
    {error && <p className="text-error atlas-help" role="alert">{error}</p>}
  </form>;
}

export default function ExplorePage() {
  const [search, setSearch] = useSearchParams();
  const params = Object.fromEntries(["role", "place", "dateFrom", "dateTo", "region", "chicagoArtist", "page"].filter(key => search.get(key)).map(key => [key, search.get(key)]));
  const dateError = validateDateRange(params);
  const query = useQuery({ queryKey: ["records", "explore", params], queryFn: async ({ signal }) => (await api.get("/research/explore", { params, signal })).data, enabled: !dateError, retry: 1 });
  function changed(changes) {
    const next = new URLSearchParams(search);
    if (!Object.hasOwn(changes, "page")) next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next;
  }
  const regionLink = region => ({ pathname: "/explore", search: changed({ region }).toString() });
  const catalogSearch = search.get("fromSearch");
  const catalogLink = catalogSearch === null ? "/" : { pathname: "/search", search: catalogSearch };
  const cleared = new URLSearchParams();
  if (params.role) cleared.set("role", params.role);
  if (catalogSearch !== null) cleared.set("fromSearch", catalogSearch);
  const clearLink = { pathname: "/explore", search: cleared.toString() };
  const data = query.data;
  const selectedAttribution = data?.attributions?.find(credit => credit.id === params.chicagoArtist)?.name;
  const mapped = data ? data.coverage - (data.counts.unmapped || 0) : 0;
  const regions = data ? Object.entries(data.counts).filter(([key]) => key !== "unmapped").sort((a, b) => b[1] - a[1] || regionName(a[0]).localeCompare(regionName(b[0]))) : [];
  return <div className="atlas-page">
    <header>
      <Link to={catalogLink} className="link text-sm inline-block mb-2">{catalogSearch === null ? "Back to catalog" : "Back to search results"}</Link>
      <h1>Catalog map</h1><p>Explore reported origins and findspots across the full catalog.</p>
    </header>
    <div className="map-controls"><div className="map-choice" aria-label="Location type">
      {[["findspot","Findspot"],["production","Production / stated origin"]].map(([role,label]) =>
        <button key={role} type="button" aria-pressed={(params.role || "production") === role}
          onClick={() => setSearch(changed({ role, region: null }))}>{label}</button>)}
      </div><details className="map-filter-options" open={Boolean(params.place || params.dateFrom || params.dateTo || dateError)}>
        <summary>Place and date filters</summary><ExploreFilters key={search.toString()} params={params} apply={changes => setSearch(changed(changes))} />
      </details></div>
    {Object.keys(params).some(key => key !== "role") && <Link className="link text-sm" to={clearLink}>Clear all filters</Link>}
    {dateError ? <p role="alert" className="text-error">{dateError}</p> : query.isError ? <QueryError error={query.error} retry={query.refetch} /> : !data ? <p role="status">Loading places and artifacts…</p> : <>
      <section className="atlas-panel" aria-label="Places">
        <RegionMap counts={data.counts} selected={params.region} regionLink={regionLink} />
        <div className="atlas-places">
          <h2>{params.role === "findspot" ? "Findspot coverage" : "Origin coverage"}</h2>
          <p><strong className="coverage-number">{mapped} of {data.coverage}</strong> artifacts mapped</p>
          {!mapped && data.coverage > 0 && <p>These {params.role === "findspot" ? "findspots" : "origins"} have no region match. <Link className="link" to={{ pathname: "/explore", search: changed({ role: params.role === "findspot" ? "production" : "findspot", region: null }).toString() }}>Try {params.role === "findspot" ? "production and origin" : "findspots"}</Link></p>}
          <div className="atlas-region-list">
            {[["", data.coverage], ...regions, ...(data.counts.unmapped ? [["unmapped", data.counts.unmapped]] : [])].map(([key, count]) => <Link key={key} to={regionLink(key)} aria-current={(params.region || "") === key ? "true" : undefined}><span>{key ? regionName(key) : "All regions"}</span><b>{count}</b></Link>)}
          </div>
        </div>
      </section>
      <details className="atlas-note"><summary>How places are mapped</summary><p>The map uses recorded country names, selected qualified city and regional names, and country information attached to identified locations in Met and Heidelberg records. In a label such as “Tarragona, Spain”, a recognized country part places the record; labels that name different countries, such as “Egypt or Syria”, stay unmapped.</p><p>Stated origin comes from each source: Chicago’s place of origin (where an artwork was produced, designed, or originally located), the Met’s “Made in” and “Attributed to” locations, the country Minneapolis records, the leading place in Cleveland’s culture statement, and the place of origin in I.Sicily editions. SMK records do not supply a place.</p><p>Shading locates a present-day region. Unmapped places include missing or unrecognized labels. Museum addresses are excluded. Boundaries courtesy of <a href="https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/" target="_blank" rel="noreferrer">Natural Earth</a>.</p></details>
      {data.total > 0 && <details className="atlas-attributions">
        <summary>Museum attributions</summary>
        <p>{data.attributedCount} of {data.total} matching artifacts carry an Art Institute of Chicago attribution ID. An artifact can have several attributions, including a culture or workshop.</p>
        {data.attributions?.length > 0 && <><h3>Most frequent attributions in this view</h3>
          <ul>{data.attributions.map(credit => <li key={credit.id}><Link to={{ pathname: "/explore", search: changed({ chicagoArtist: credit.id }).toString() }}>{credit.name || `Chicago attribution ${credit.id}`}</Link><span>{credit.count} {credit.count === 1 ? "artifact" : "artifacts"}</span></li>)}</ul>
        </>}
      </details>}
      <section className="atlas-results">
        {params.chicagoArtist && <p className="atlas-active-credit">Museum attribution · {selectedAttribution || `Chicago ID ${params.chicagoArtist}`} · <Link to={{ pathname: "/explore", search: changed({ chicagoArtist: null }).toString() }}>Remove attribution filter</Link></p>}
        <div className="atlas-result-title"><h2>{params.region ? regionName(params.region) : "Matching artifacts"}</h2><span>{data.total} {data.total === 1 ? "artifact" : "artifacts"}</span></div>
        {data.items.length ? <ul>{data.items.map(item => <li key={item.id}><RecordLink id={item.id}>{item.title}</RecordLink><span>{item.place || "Place unrecorded"} · {catalogDate(item)}{item.museum && ` · ${item.museum}`}</span></li>)}</ul> : <p>No artifacts match this view. <Link to={clearLink} className="link">Show all artifacts</Link></p>}
        {(data.totalPages > 1 || data.page > 1) && <nav aria-label="Matching artifact pages"><button className="btn btn-sm" disabled={data.page <= 1} onClick={() => setSearch(changed({ page: String(data.page - 1) }))}>Previous</button><span>Page {data.page} of {Math.max(data.totalPages, 1)}</span><button className="btn btn-sm" disabled={data.page >= data.totalPages} onClick={() => setSearch(changed({ page: String(data.page + 1) }))}>Next</button></nav>}
      </section>
    </>}
  </div>;
}
