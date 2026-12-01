import { Link, useNavigate } from "react-router";
import { useAuth } from "@clerk/react";
import { useDeleteRecord } from "../../hooks/useRecords";
import { useCatalogLocation, useResearchRecords } from "../../hooks/useResearchCatalog";
import { CatalogPagination, CatalogSort, QueryError } from "../components/research/CatalogFeedback";
import ArtifactRow from "../components/research/ArtifactRow";
import LoadingSpinner from "../components/LoadingSpinner";
import { CorrectionInbox } from "../components/MaterialCorrections";
import {
  PlusIcon,
  PackageIcon,
  EditIcon,
  Trash2Icon,
} from "lucide-react";

const ProfilePage = () => {
  const navigate = useNavigate();
  const { userId } = useAuth();
  const location = useCatalogLocation({ mine: 1 });
  const query = useResearchRecords(location.params, !!userId);
  const records = query.data?.items || [];
  const deleteRecord = useDeleteRecord();

  const handleDelete = (id) => {
    if (confirm("Delete this record?")) {
      deleteRecord.mutate(id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">My Records</h1>
          <p className="text-base-content/60 text-sm">
            {query.data ? `${query.data.total} artifacts` : "Manage your records"}
          </p>
        </div>

        <Link to="/create" className="btn btn-primary btn-sm gap-1">
          <PlusIcon className="size-4" />
          New
        </Link>
      </div>

      {userId && <CorrectionInbox key={userId} userId={userId} />}
      {/* Records */}
      <div className="flex flex-wrap items-center justify-between gap-3"><Link to="/collections" className="link text-sm">Manage collections</Link><CatalogSort params={location.params} update={location.update} /></div>
      {deleteRecord.isError ? <QueryError error={deleteRecord.error} /> : null}
      {location.dateError ? <div role="alert" className="alert alert-error">{location.dateError}<button className="btn btn-sm" onClick={location.clear}>Clear filters</button></div> : query.isPending ? <LoadingSpinner /> : query.isError ? <QueryError error={query.error} retry={() => query.refetch()} /> : records.length === 0 ? (
        <div className="card bg-base-300">
          <div className="card-body items-center text-center py-16">
            <PackageIcon className="size-16 text-base-content/20" />

            <h3 className="card-title text-base-content/50">
              {query.data.total > 0 ? "No records on this page" : "No records yet"}
            </h3>

            <p className="text-base-content/40 text-sm">
              {query.data.total > 0 ? "Use Previous below to return to your records." : "Start by creating your first record"}
            </p>

            <Link
              to="/create"
              className="btn btn-primary btn-sm mt-4"
            >
              Create Record
            </Link>
          </div>
        </div>
      ) : (
        <div className="artifact-index">
          {records.map(record => <ArtifactRow key={record.id} record={record} showStatus actions={userId && record.userId === userId && <>
            <button className="btn btn-outline btn-sm" onClick={() => navigate(`/edit/${record.id}`)}><EditIcon size={15} />Edit</button>
            <details className="record-menu"><summary className="btn btn-sm btn-ghost">More</summary>
              <button className="btn btn-sm text-error" disabled={deleteRecord.isPending} onClick={() => handleDelete(record.id)}><Trash2Icon size={15} />Delete</button>
            </details>
          </>} />)}
        </div>
      )}
      {!location.dateError && !query.isError ? <CatalogPagination data={query.data} params={location.params} update={location.update} /> : null}
    </div>
  );
};

export default ProfilePage;
