import { useState } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "react-router";
import { useResearchCollections, useCollectionMutation } from "../../hooks/useResearchCatalog";
import { QueryError } from "../components/research/CatalogFeedback";
import ResearchImage from "../components/ResearchImage";
import { Library } from "lucide-react";
import CollectionForm from "../components/research/CollectionForm";
import useUserSync from "../../hooks/useUserSync";

export default function CollectionPage() {
  const { isSignedIn } = useAuth();
  const collections = useResearchCollections();
  const account = useUserSync();
  const create = useCollectionMutation("create");
  const [editing, setEditing] = useState(false);
  async function save(values) {
    try { await create.mutateAsync(values); setEditing(false); } catch { /* Form displays mutation error. */ }
  }
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-bold">Collections</h1><p className="text-base-content/60 mt-1">Organize readable artifacts into research collections.</p></div>{isSignedIn && !editing ? <button className="btn btn-primary btn-sm" disabled={!account.isSuccess} onClick={() => { create.reset(); setEditing(true); }}>New collection</button> : null}</div>
    {account.isError ? <QueryError error={account.error} retry={() => account.refetch()} /> : account.isPending ? <p role="status">Connecting your account…</p> : null}
    {editing ? <CollectionForm mutation={create} onSave={save} onCancel={() => setEditing(false)} /> : null}
    {collections.isPending ? <p role="status">Loading collections…</p> : collections.isError ? <QueryError error={collections.error} retry={() => collections.refetch()} /> : collections.data.items.length ? <div className="collection-index">{collections.data.items.map(collection =>
      <Link to={`/collections/${collection.id}`} key={collection.id} className="collection-entry">
        <div className="collection-cover">{collection.imageUrl
          ? <ResearchImage record={{ imageSourceUrl: collection.imageUrl, itemName: collection.title }} className="collection-image" />
          : collection.coverRecords?.length
          ? collection.coverRecords.map(record => <ResearchImage key={record.id} record={record} className="collection-image" />)
          : <Library size={36} aria-hidden="true" />}</div>
        <div><h2>{collection.title}</h2>{collection.description && <p>{collection.description}</p>}
          {collection.timePeriod && <p>{collection.timePeriod}</p>}<p>{collection.recordCount} records</p>
          <span className="text-sm font-semibold">Open collection →</span></div>
      </Link>)}</div> : <div className="card bg-base-200"><div className="card-body"><p>No collections yet. Create one and add records from Search Records.</p></div></div>}
  </div>;
}
