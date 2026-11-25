import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import { getResearchCollections } from '../../lib/researchApi';
import { ingestError } from '../../lib/ingestApi';
import { useResearchCollection } from '../../hooks/useResearchCatalog';

export default function ImportDestination({ value, onChange, disabled }) {
  const { userId } = useAuth();
  const list = useQuery({ queryKey: ['researchCollections', 'mine', userId], enabled: !!userId,
    queryFn: ({ signal }) => getResearchCollections(signal, true), retry: false });
  const options = list.data?.items || [];
  const missing = !!value && !options.some(collection => collection.id === value);
  const linked = useResearchCollection(missing && list.isSuccess ? value : null);
  const linkedTitle = linked.data?.userId === userId ? linked.data?.title : null;
  return <div className="max-w-xl space-y-1">
    <label className="form-control"><span className="font-semibold">New import destination</span>
      <select className="select select-bordered w-full" value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
        <option value="">Catalog only</option>
        {missing && <option value={value}>{linkedTitle || (linked.isError || linked.isSuccess ? 'Collection unavailable' : 'Loading collection…')}</option>}
        {options.map(collection => <option key={collection.id} value={collection.id}>{collection.title}</option>)}
      </select>
    </label>
    {list.isError && <p role="alert" className="text-sm">Could not load your collections. {ingestError(list.error)} <button type="button" className="link" onClick={() => list.refetch()}>Retry</button></p>}
  </div>;
}
