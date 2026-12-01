import React from 'react'
import { ArrowLeftIcon, EditIcon, Trash2Icon } from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useAuth } from '@clerk/react'
import { useRecord, useDeleteRecord } from '../../hooks/useRecords'
import { useParams, Link, useNavigate, useLocation } from 'react-router'
import { recordFields } from '../components/recordFields'
import InscriptionDetails from '../components/InscriptionDetails'
import MlReview from '../components/MlReview'
import ArtifactImages from '../components/ArtifactImages'
import RecordCuration from '../components/RecordCuration'
import { SuggestMaterials } from '../components/MaterialCorrections'
import { useResearchAccess } from '../../hooks/useResearchAccess'
import { safeHttpUrl, sourceInscriptionNote } from '../../lib/ingestApi'
import { catalogDate } from '../components/research/catalogParams'
import './record.css'


function RecordPage() {
  const { id } = useParams();
  const { state } = useLocation();
  const origin = state?.catalogFrom;
  const backTo = typeof origin === 'string' && /^\/(?:search|explore|collections\/[a-z\d-]+)?(?:\?|$)/i.test(origin) ? origin : '/';
  const backLabel = backTo.startsWith('/explore') ? 'Back to map' : backTo.startsWith('/search') ? 'Back to results' : backTo.startsWith('/collections/') ? 'Back to collection' : 'Back to catalog';
  const { userId } = useAuth();
  const access = useResearchAccess();
  const navigate = useNavigate();

  const { data: record, isLoading, error } = useRecord(id);
  const deleteMutation = useDeleteRecord(id);

  const handleDelete = (id) => {
    if (confirm("Deletes this record permanently?")){
        deleteMutation.mutate(id, {
        onSuccess: () => navigate("/")
      });
    }
  };

  if (isLoading) return <LoadingSpinner />

  if (error || !record) {
    return (
      <div className='card bg-base-300 max-w-md mx-auto'>
        <div className='card-body items-center text-center'>
          <h2 className='card-title text-error'>Records not found</h2>
          <Link to="/" className='btn btn-primary btn-sm'>
          Go Home
          </Link>
        </div>
      </div>
    );
  }

  const isOwner = userId === record.userId || access.data?.role === 'admin';
  const source = record.sourceProvenance || {};
  const hasReading = Boolean(record.inscribed || record.inscriptions?.length || sourceInscriptionNote(source) || source.edition || source.editionXml || safeHttpUrl(source.epidocUrl));
  const attribution = record.sourceProvider === 'chicago' ? source.attribution : null;
  const artistIds = Array.isArray(attribution?.ids) ? [...new Set(attribution.ids.filter(id => Number.isSafeInteger(id) && id > 0))] : [];
  const objectFacts = [
    ['Museum', record.museumName], ['Accession number', record.museumNumber],
    ['Object type', record.objectType?.name], ['Materials', record.materials],
    ['Dimensions', record.dimensions], ['Findspot', record.findspot],
  ].filter(([, value]) => value);


  return (
  <div className='max-w-5xl mx-auto space-y-6'>
    <div className='flex items-center justify-between'>
      <Link to={backTo} className='btn btn-ghost btn-sm gap-1'>
        <ArrowLeftIcon className='size-4' /> {backLabel}
      </Link>
      {isOwner && (
        <div className='flex gap-2'>
          <Link to={`/edit/${record.id}`} className='btn btn-ghost btn-sm gap-1'>
            <EditIcon className='size-4' /> Edit
          </Link>
          <details className="record-menu"><summary className="btn btn-sm btn-outline">More</summary>
          <button
            onClick={() => handleDelete(record.id)}
            className='btn btn-error btn-sm gap-1'
            disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <span className='loading loading-spinner loading-xs' />
              ) : (
                <Trash2Icon className='size-4'/>
              )}
              Delete
            </button></details>
        </div>
      )}
    </div>

    <header className="record-identity">
      <h1>{record.itemName}</h1>
      <p>{[catalogDate(record), record.materials || record.objectType?.name].filter(Boolean).join(' · ')}</p>
    </header>
    <div className="record-study">
      <ArtifactImages key={record.id} record={record} isOwner={isOwner} />
      <div className="record-study-notes">
      {hasReading && <InscriptionDetails record={record} entries={record.inscriptions ?? []} />}
      <div className="record-description">
          <h2 className="record-subtitle">Object details</h2>
          {record.museumDescription && <p className='whitespace-pre-wrap break-words leading-relaxed'>{record.museumDescription}</p>}
          {objectFacts.length > 0 && <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {objectFacts.map(([label, value]) => <div key={label}><dt className="font-semibold">{label}</dt><dd className="break-words whitespace-pre-wrap">{value}</dd></div>)}
          </dl>}
          {safeHttpUrl(record.sourceUrl) && <a className="link inline-block text-sm" href={safeHttpUrl(record.sourceUrl)} target="_blank" rel="noreferrer">Open source record</a>}
          {userId && userId !== record.userId && record.moderationStatus === 'approved' &&
            <SuggestMaterials key={`${record.id}-${userId}`} record={record} userId={userId} />}
          {attribution && (attribution.display || attribution.primaryName || artistIds.length > 0) && <div>
            <h2 className="font-semibold">Museum attribution</h2>
            <p className="whitespace-pre-wrap">{attribution.display || attribution.primaryName}</p>
            {artistIds.map(id => <Link key={id} className="link block mt-2 text-sm" to={`/search?chicagoArtist=${id}`}>
              {artistIds.length === 1 ? "Find records with this attribution" : `Find records with Chicago attribution ${id}`}
            </Link>)}
          </div>}

          <p className="text-sm text-base-content/70">Added {new Date(record.createdAt).toLocaleDateString()}{record.user?.name && ` by ${record.user.name}`}</p>
      </div></div>
    </div>
    <nav className="record-jumps" aria-label="Record sections">
      <a href="#object-overview">Catalog fields</a><a href="#review-history">Review and source history</a><a href="#model-suggestions">Date and place suggestions</a>
    </nav>
    <details id='object-overview' className='record-overview'>
      <summary className='section-heading cursor-pointer'>All catalog fields</summary>
          <dl className='overview-fields'>
            {recordFields.filter(field => !field.condition || record[field.condition.field] === field.condition.value).map(({ key, label, type }) => {
              const value = type === 'object-type' ? record.objectType?.name : record[key];
              if (value === null || value === undefined || value === '') return null;
              return <div key={key}>
                <dt className='font-semibold'>{key === 'productionPlace' && record.sourceProvider === 'chicago' ? 'Place of origin (Chicago)' : label}</dt>
                <dd className='text-base-content/80 whitespace-pre-wrap break-words'>{typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value}</dd>
              </div>;
            })}
            {(record.dateStart != null || record.dateEnd != null) && <div><dt className='font-semibold'>Searchable date interval</dt><dd>{record.dateStart ?? 'Unknown'} to {record.dateEnd ?? 'Unknown'} (negative years are BCE)</dd></div>}
            <div><dt className='font-semibold'>Collections</dt><dd><Link to="/collections" className="link">Browse research collections</Link></dd></div>
          </dl>
    </details>
    <RecordCuration key={record.id} record={record} isOwner={isOwner} canReadHistory={Boolean(access.data?.canReview)} />
    <div id="model-suggestions"><MlReview key={`${record.id}-${record.updatedAt}`} record={record} /></div>

  </div>
  );
}

export default RecordPage
