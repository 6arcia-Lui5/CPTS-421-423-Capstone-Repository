import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { decideMaterialCorrection, getMaterialCorrections, sendMaterialCorrection } from "../../lib/materialCorrections";
import { QueryError } from "./research/CatalogFeedback";
import { invalidateCatalog } from "../../lib/ingestApi";

export function SuggestMaterials({ record, userId }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [originalMaterials] = useState(record.materials ?? null);
  const client = useQueryClient();
  const send = useMutation({
    mutationFn: sendMaterialCorrection,
    onSuccess: () => client.invalidateQueries({ queryKey: ["materialCorrections", userId] }),
  });
  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    send.mutate({ id: requestId, recordId: record.id, originalMaterials,
      materials: data.get("materials"), citation: data.get("citation") });
  }
  return <details className="mt-4">
    <summary className="link cursor-pointer">Suggest a materials correction</summary>
    {send.isSuccess ? <p role="status" className="mt-3">Suggestion sent to the record owner. Follow its progress in <Link className="link" to="/profile">My Records</Link>.</p> :
      <form onSubmit={submit} className="mt-3 grid max-w-lg gap-3">
        <p>Recorded materials: <strong>{originalMaterials || "Unspecified"}</strong></p>
        <label className="grid gap-1">Proposed materials
          <input className="input input-bordered w-full" name="materials" required maxLength={1000} />
        </label>
        <label className="grid gap-1">Supporting source
          <textarea className="textarea textarea-bordered w-full" name="citation" placeholder="Museum link or bibliographic reference" required maxLength={1000} />
        </label>
        {send.isError && <QueryError error={send.error} />}
        {send.error?.response?.status === 409 && <Link className="link" to="/profile">Check My Records</Link>}
        <button className="btn btn-primary btn-sm justify-self-start" disabled={send.isPending}>Send suggestion</button>
      </form>}
  </details>;
}

function Suggestion({ item, userId }) {
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: status => decideMaterialCorrection({ id: item.id, status }),
    onSuccess: async ({ status }) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["materialCorrections", userId] }),
        status === "accepted" && invalidateCatalog(client, item.recordId),
      ]);
    },
    onError: () => client.invalidateQueries({ queryKey: ["materialCorrections", userId] }),
  });
  const pending = item.status === "pending";
  const changed = item.incoming && pending && item.current !== item.original;
  const statusLabel = { pending: "Awaiting decision", accepted: "Accepted", declined: "Declined" }[item.status];
  return <article className="grid min-w-0 gap-2 border-t border-base-300 py-3 text-sm [overflow-wrap:anywhere]">
    <h3 className="font-semibold">{item.recordId ? <Link className="link" to={`/record/${item.recordId}`}>{item.title}</Link> : item.title}</h3>
    <p>{item.incoming ? `From ${item.proposer}` : "Your suggestion"} · <strong>{statusLabel}</strong></p>
    <dl className="grid gap-1">
      <div><dt className="inline font-semibold">Original materials: </dt><dd className="inline">{item.original || "Unspecified"}</dd></div>
      <div><dt className="inline font-semibold">Proposed materials: </dt><dd className="inline">{item.proposed}</dd></div>
      <div><dt className="inline font-semibold">Source: </dt><dd className="inline">{item.citation}</dd></div>
    </dl>
    {changed && <p role="status">The materials have changed to <strong>{item.current || "Unspecified"}</strong>. This suggestion can be declined.</p>}
    {item.incoming && pending && <div className="flex flex-wrap gap-2">
      <button className="btn btn-primary btn-sm" disabled={changed || decide.isPending} onClick={() => decide.mutate("accepted")}>Accept correction</button>
      <button className="btn btn-outline btn-sm" disabled={decide.isPending} onClick={() => decide.mutate("declined")}>Decline correction</button>
    </div>}
    {decide.isError && <QueryError error={decide.error} />}
  </article>;
}

export function CorrectionInbox({ userId }) {
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["materialCorrections", userId, page],
    queryFn: ({ signal }) => getMaterialCorrections(page, signal), enabled: Boolean(userId) });
  return <section aria-label="Materials corrections" className="space-y-2">
    <h2 className="section-heading">Materials corrections</h2>
    {query.isPending ? <p role="status">Loading suggestions…</p> : query.isError ?
      <QueryError error={query.error} retry={query.refetch} /> : <>
        {query.data.items.length === 0 && <p className="text-sm">No suggestions on this page.</p>}
        {query.data.items.map(item => <Suggestion key={item.id} item={item} userId={userId} />)}
        {(page > 1 || query.data.hasMore) && <div className="flex gap-3">
          <button className="btn btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous suggestions</button>
          <button className="btn btn-sm" disabled={!query.data.hasMore} onClick={() => setPage(page + 1)}>Next suggestions</button>
        </div>}
      </>}
  </section>;
}
