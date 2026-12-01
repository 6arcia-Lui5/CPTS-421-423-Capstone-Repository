import { ApiError, sourceUrl, text, year } from "./validation";
import { apiHosts, canonicalObjectId, chicagoClient, isProvider, normalizeResearchSource, objectUrl, sicilyRepository } from "./collectionSources";
import { normalizeSicily } from "./sicilySource";
import { normalizeMiaOrSmk } from "./miaSmkSources";
import { leadingPlace } from "./placeNames";
export { sources } from "./collectionSources";
export async function boundedSourceBytes(response: Response, limit: number) {
    if (!response.ok) throw new Error("Source returned HTTP " + response.status);
    if (Number(response.headers.get("content-length")) > limit) throw new Error("Source response too large");
    if (!response.body) throw new Error("Empty source response");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > limit) throw new Error("Source response too large");
            chunks.push(value);
        }
        return Buffer.concat(chunks, size);
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
}
async function boundedDocument(url: string, xml: boolean, fetcher: typeof fetch, signal?: AbortSignal) {
    const u = new URL(url);
    const allowed = xml ? url.startsWith(sicilyRepository) && /^ISic\d{6}\.xml$/.test(url.slice(sicilyRepository.length)) : apiHosts.has(u.hostname);
    if (u.protocol !== "https:" || !allowed || u.port || u.username || u.password)
        throw new ApiError(400, "Untrusted upstream");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let response: Response | undefined;
    try {
        response = await fetcher(url, { redirect: "error", signal: signal ? AbortSignal.any([controller.signal, signal]) : controller.signal, headers: { Accept: xml ? "application/xml, text/plain" : "application/json", ...(u.hostname === "api.artic.edu" ? { "AIC-User-Agent": chicagoClient } : {}) } });
        const bytes = await boundedSourceBytes(response, xml ? 262144 : 1048576);
        return xml ? new TextDecoder("utf-8", { fatal: true }).decode(bytes) : JSON.parse(bytes.toString("utf8"));
    }
    finally {
        controller.abort();
        await response?.body?.cancel().catch(() => {
        });
        clearTimeout(timer);
    }
}
export const boundedJson = (url: string, fetcher: typeof fetch = fetch, signal?: AbortSignal) => boundedDocument(url, false, fetcher, signal);
function knownImage(value: unknown, provider: string) {
    if (!value)
        return null;
    const url = sourceUrl(value, true);
    const host = new URL(url).hostname;
    const allowed = provider === "met" ? ["images.metmuseum.org"] : ["openaccess-cdn.clevelandart.org"];
    if (!allowed.includes(host))
        throw new Error("Source supplied an untrusted image URL");
    return url;
}
const val = (v: unknown) => {
    if (typeof v !== "string" || !v.trim())
        return null;
    if (v.length > 16000)
        throw new Error("Source field exceeds 16000 characters");
    return v.trim();
};
const date = (v: unknown) => v === null || v === undefined || v === "" ? null : year(v);
export function normalizeMuseum(provider: string, id: string, body: any) {
    if (provider === "isicily") return normalizeSicily(id, body);
    if (provider === "mia" || provider === "smk") return normalizeMiaOrSmk(provider, id, body);
    if (provider === "chicago" || provider === "edh") return normalizeResearchSource(provider, id, body);
    let o = body;
    const retrieved = new Date().toISOString();
    if (provider === "cleveland")
        o = Array.isArray(body.data) ? body.data[0] : body.data;
    if (!o || String(provider === "met" ? o.objectID : o.id) !== id)
        throw new Error("Source object ID did not match requested ID");
    const met = provider === "met";
    const image = knownImage(met ? o.primaryImageSmall : o.images?.web?.url, provider);
    const source = { provider, objectId: id, url: met ? `https://www.metmuseum.org/art/collection/search/${id}` : `https://www.clevelandart.org/art/${encodeURIComponent(String(o.accession_number ?? id))}`, retrievedAt: retrieved, isPublicDomain: met ? o.isPublicDomain === true : null, license: met ? (o.isPublicDomain === true ? "CC0" : "Reuse not confirmed") : val(o.share_license_status), credit: val(met ? o.creditLine : o.creditline), originalObjectType: val(met ? o.objectName : o.type) };
    const data: any = { itemName: val(o.title), objectTypeId: null, museumName: met ? "The Metropolitan Museum of Art" : "Cleveland Museum of Art", museumCity: met ? "New York" : "Cleveland", museumCountry: "United States", museumNumber: val(met ? o.accessionNumber : o.accession_number), museumDepartment: val(o.department), museumDescription: val(met ? null : o.description), dateCulturePeriod: val(met ? o.objectDate : o.creation_date), dateStart: date(met ? o.objectBeginDate : o.creation_date_earliest), dateEnd: date(met ? o.objectEndDate : o.creation_date_latest), materials: val(met ? o.medium : null), technique: val(met ? null : o.technique), dimensions: val(met ? o.dimensions : o.measurements), productionPlace: null, imageSourceUrl: image, imageCopyrightDetails: source.license, inscribed: null, imagery: null, sourceProvider: provider, sourceObjectId: id, sourceUrl: source.url, sourceRetrievedAt: retrieved };
    if (met) {
        const geography = { role: val(o.geographyType), city: val(o.city), region: val(o.region),
            country: val(o.country), locale: val(o.locale), excavation: val(o.excavation) };
        const location = [geography.city, geography.region, geography.country].filter(Boolean).join(", ") || null;
        Object.assign(source, { geography, ...(val(o.culture) ? { culture: [val(o.culture)] } : {}) });
        // "Attributed to" states the attributed place of production. Hedged roles such as "Probably made in" stay in source facts only.
        if (/^(?:(?:made|manufactured|produced|minted) in|attributed to)$/i.test(geography.role ?? "")) data.productionPlace = location;
        const excavated = geography.role?.toLowerCase() === "from" && geography.excavation && geography.locale;
        // The Met also publishes the bare role "Found".
        if (excavated || /^(?:found|excavated|discovered)(?: (?:in|at))?$/i.test(geography.role ?? "")) {
            data.findspot = [geography.locale, location].filter(Boolean).join(", ") || null;
            Object.assign(source, { findspotCountry: geography.country });
        }
        Object.assign(geography, { productionPlaceAsImported: data.productionPlace, findspotAsImported: data.findspot ?? null });
    } else {
        // Cleveland states culture as "Country, place or period". Only a recognized leading place becomes the stated origin.
        const cultures = Array.isArray(o.culture) ? o.culture.map(val).filter(Boolean) : [];
        if (cultures.length) Object.assign(source, { culture: cultures });
        data.productionPlace = leadingPlace(cultures[0]);
    }
    // CMA explicitly distinguishes published inscription transcription from translation.
    const literal = !met && Array.isArray(o.inscriptions) ? o.inscriptions.filter((i: any) => typeof i.inscription === "string" && i.inscription.trim()).slice(0, 20).map((i: any) => ({ content: val(i.inscription), translation: val(i.inscription_translation), language: null, script: null, serifsPresent: null, stopmarksPresent: null })) : [];
    if (met && !val(o.objectDate)) {
        data.dateStart = null;
        data.dateEnd = null;
    }
    if (data.dateStart != null && data.dateEnd != null && data.dateStart > data.dateEnd)
        throw new Error("Source dates are reversed");
    if (literal.some((i: any) => i.content.length > 10000))
        throw new Error("Published inscription exceeds 10000 characters");
    if (literal.length) {
        data.inscriptions = literal;
        data.inscribed = true;
    }
    return { data, source, warnings: ["Imported as draft. Unknown fields are null; review source facts and reuse rights."], errors: data.itemName ? [] : ["Source has no title"] };
}
export async function museumRows(provider: string, ids: unknown, fetcher: typeof fetch = fetch) {
    if (!isProvider(provider) || !Array.isArray(ids) || ids.length < 1 || ids.length > 25 || ids.some(id => !canonicalObjectId(provider, id)))
        throw new ApiError(400, "Choose a collection source and 1–25 valid object IDs");
    const rows: any[] = [];
    const deadline = new AbortController();
    const deadlineTimer = setTimeout(() => deadline.abort(), 24000);
    let next = 0;
    try {
        await Promise.all([0, 1].map(async () => {
            for (;;) {
                const n = next++;
                if (n >= ids.length)
                    return;
                const id = canonicalObjectId(provider, ids[n])!;
                try {
                    deadline.signal.throwIfAborted();
                    const url = objectUrl(provider, id);
                    rows[n] = { rowNumber: n + 1, ...normalizeMuseum(provider, id, await boundedDocument(url, provider === "isicily", fetcher, deadline.signal)) };
                }
                catch (e: any) {
                    rows[n] = { rowNumber: n + 1, source: { provider, objectId: id }, data: {}, warnings: [], errors: [e.name === "AbortError" ? "Source timed out" : e.message] };
                }
            }
        }));
        return rows;
    }
    finally {
        clearTimeout(deadlineTimer);
        deadline.abort();
    }
}
