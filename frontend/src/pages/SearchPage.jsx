import { Map } from "lucide-react";
import { Link } from "react-router";
import { useCatalogLocation, useResearchRecords } from "../../hooks/useResearchCatalog";
import CatalogFilters from "../components/research/CatalogFilters";
import CatalogResults from "../components/research/CatalogResults";

export default function SearchPage() {
  const location = useCatalogLocation();
  const records = useResearchRecords(location.params);
  return <div className="flex flex-col gap-6">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div><h1 className="catalog-page-title">Search the catalog</h1><p className="text-base-content/70 mt-1">Search saved artifacts by description, inscription, or translation.</p></div>
      <Link to={{ pathname: "/explore", search: new URLSearchParams({ role: "findspot", fromSearch: location.searchKey }).toString() }} className="catalog-map-link">
        <Map size={16} aria-hidden="true" />Catalog findspot map
      </Link>
    </div>
    <CatalogFilters key={`filters-${location.searchKey}`} params={location.params} onSubmit={location.update} onClear={location.clear} />
    {location.dateError ? <p role="alert" className="alert alert-error">{location.dateError} Correct the dates above or clear filters.</p> : <CatalogResults key={`results-${location.searchKey}`} query={records} params={location.params} update={location.update} />}
  </div>;
}
