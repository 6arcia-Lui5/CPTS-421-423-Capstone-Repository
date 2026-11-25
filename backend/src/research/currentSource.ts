import { canonicalObjectId, isProvider } from "./collectionSources";
import { museumRows } from "./sources";
import { ApiError } from "./validation";

export async function currentSource(provider: unknown, objectId: unknown, fetcher: typeof fetch = fetch) {
    if (!isProvider(provider) || !canonicalObjectId(provider, objectId))
        throw new ApiError(422, "This record has no supported external source ID");
    const [row] = await museumRows(provider, [objectId], fetcher);
    if (row.errors.length) throw new ApiError(502, "Could not read the current source record. " + row.errors.join(" "));
    return { data: row.data, source: row.source };
}
