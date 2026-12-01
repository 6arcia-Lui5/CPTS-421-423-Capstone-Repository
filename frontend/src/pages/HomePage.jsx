import { ArrowRight, Map, Search, SlidersHorizontal } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { useCatalogLocation, useResearchRecords } from "../../hooks/useResearchCatalog";
import LoadingSpinner from "../components/LoadingSpinner";
import RecordCard from "../components/RecordCard";
import { CatalogPagination, CatalogSort, QueryError } from "../components/research/CatalogFeedback";

export default function HomePage() {
  const location = useCatalogLocation();
  const navigate = useNavigate();
  const query = useResearchRecords(location.params);
  const records = query.data?.items || [];
  function searchCatalog(event) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("q") || "").trim();
    navigate(term ? "/search?" + new URLSearchParams({ q: term }) : "/search");
  }
  return <div className="catalog-home">
    <section className="catalog-intro" aria-labelledby="catalog-title">
      <div className="catalog-intro-copy">
        <p className="catalog-eyebrow">Artifact catalog</p>
        <h1 id="catalog-title">Handheld Words</h1>
        <p>Search inscribed artifacts by object, inscription, or translation.</p>
        <form role="search" onSubmit={searchCatalog} className="home-search">
          <Search size={19} aria-hidden="true" />
          <input type="search" name="q" aria-label="Search the catalog" placeholder="Search the catalog" maxLength={300} />
          <button type="submit">Search</button>
        </form>
        <div className="catalog-shortcuts">
          <Link to="/search"><SlidersHorizontal size={16} aria-hidden="true" />Catalog filters</Link>
          <Link to="/explore?role=findspot" className="catalog-map-link"><Map size={16} aria-hidden="true" />Findspot map</Link>
        </div>
      </div>
      <figure className="catalog-specimen">
        <a href="https://www.metmuseum.org/art/collection/search/256774" target="_blank" rel="noreferrer">
          <img src="/assets/met-256774.webp" width="720" height="562" alt="Latin lettering carved into a broken marble plaque" />
          <div className="specimen-caption"><span>Marble funerary inscription<small>The Met · 2nd–3rd century CE</small></span><ArrowRight size={17} aria-hidden="true" /></div>
        </a>
      </figure>
    </section>
    <section aria-labelledby="all-artifacts">
      <div className="catalog-section-title flex-wrap"><h2 id="all-artifacts">All Artifacts</h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">

          <CatalogSort params={location.params} update={location.update} />
        </div>
      </div>
      {location.dateError ? <div role="alert" className="alert alert-error">{location.dateError}<button className="btn btn-sm" onClick={location.clear}>Clear filters</button></div>
        : query.isPending ? <LoadingSpinner /> : query.isError ? <QueryError error={query.error} retry={() => query.refetch()} />
        : records.length ? <div className="catalog-grid">{records.map(record => <RecordCard key={record.id} record={record} />)}</div>
        : <div className="catalog-empty">
          <h3>{query.data.total > 0 ? "No artifacts on this page" : "No artifact records available"}</h3>
          {query.data.total > 0 ? <button className="link" onClick={() => location.update({ page: 1 })}>Return to the first page</button> : <Link className="link" to="/create">Create a new record</Link>}
        </div>}
      {!location.dateError && !query.isError && <CatalogPagination data={query.data} params={location.params} update={location.update} />}
    </section>
  </div>;
}
