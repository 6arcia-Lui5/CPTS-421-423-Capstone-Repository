import type { Router } from "express";
import type { Pool } from "pg";
import { ApiError } from "./validation";
import { boundedJson, normalizeMuseum } from "./sources";
import { canonicalObjectId, isProvider, objectUrl, searchUrl, sources } from "./collectionSources";
import type { SearchProvider } from "./collectionSources";

export const discoveryLimits = Object.freeze({ maxQueries: 8, maxRequests: 33, maxResults: 25, deadlineMs: 18000 });
// Explicit, reviewable vocabulary. These are finite expansions, not upstream wildcard syntax.
export const discoveryRoots: Readonly<Record<string, readonly string[]>> = Object.freeze({
    "blunder*": ["blunder", "blundered", "blundering"],
    "erro*": ["error", "errors", "erroneous"],
    "forg*": ["forged", "forgery", "forgeries"],
    "garble*": ["garble", "garbled"],
    "imitate*": ["imitate", "imitated", "imitation"],
    "nonsens*": ["nonsense", "nonsensical"],
    "pseudo*": ["pseudo", "pseudo-coin", "pseudocoin"],
    "mistake*": ["mistake", "mistakes", "mistaken"],
});

export function discoveryQueries(value: unknown) {
    if (typeof value !== "string" || value.length > 80 || !value.trim())
        throw new ApiError(400, "Enter a search term of 1–80 characters.");
    const input = value.normalize("NFC").toLowerCase().trim().replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, " ");
    if (!/^[\p{L}\p{N} *'-]+$/u.test(input) || !/[\p{L}\p{N}]/u.test(input))
        throw new ApiError(400, "Use words, spaces, hyphens, or a supported root such as forg*.");
    const words = input.replace(/-/g, " ").split(/\s+/).filter(Boolean);
    if (words.length > 4) throw new ApiError(400, "Search up to four words at a time.");
    let phrases = [""];
    for (const word of words) {
        const choices = word.includes("*") ? discoveryRoots[word] : word === "jewelry" || word === "jewellery" ? [word, word === "jewelry" ? "jewellery" : "jewelry"] : [word];
        if (!choices) throw new ApiError(400, "Unsupported root. Try blunder*, erro*, forg*, garble*, imitate*, nonsens*, pseudo*, or mistake*.");
        // Bounded intermediate expansion as well as bounded upstream queries.
        phrases = phrases.flatMap(prefix => choices.map(choice => `${prefix} ${choice}`.trim())).slice(0, 9);
    }
    const variants = new Set<string>();
    for (const phrase of phrases) {
        variants.add(phrase);
        if (words.length > 1) variants.add(phrase.replace(/ /g, "-"));
        if (words.length === 2) {
            const reversed = phrase.split(" ").reverse().join(" ");
            variants.add(reversed);
            variants.add(reversed.replace(/ /g, "-"));
        }
    }
    return { input, queries: [...variants].slice(0, discoveryLimits.maxQueries), limited: variants.size > discoveryLimits.maxQueries };
}

type QueryResult = { query: string; total: number; returned: number; limited: boolean; error?: string };
type Candidate = { id: string; body?: any; matches: string[] };
function unpackSearch(provider: SearchProvider, body: any): { total: number; raw: any[] | null; candidate: (entry: any) => { id: unknown; body?: any } } {
    switch (provider) {
        case "met": return { total: body.total, raw: body.objectIDs, candidate: id => ({ id }) };
        case "chicago":
        case "cleveland": return { total: provider === "chicago" ? body.pagination?.total : body.info?.total,
            raw: body.data, candidate: entry => ({ id: entry?.id, body: { data: entry } }) };
        case "edh": return { total: body.total, raw: body.items, candidate: entry => ({ id: entry?.id, body: { items: [entry] } }) };
        case "smk": return { total: body.found, raw: body.items, candidate: entry => ({ id: entry?.object_number, body: { items: [entry] } }) };
        case "mia": return { total: body.hits?.total?.value, raw: body.hits?.hits, candidate: hit => ({ id: hit?._id, body: hit?._source }) };
    }
}
export async function searchMuseums(provider: unknown, value: unknown, fetcher: typeof fetch = fetch, options: { signal?: AbortSignal; deadlineMs?: number; page?: unknown } = {}) {
    if (!isProvider(provider)) throw new ApiError(400, "Choose a supported museum or inscription database.");
    if (provider === "isicily") throw new ApiError(400, "Use an I.Sicily object ID to look up its published edition.");
    const plan = discoveryQueries(value);
    const page = Number(options.page ?? 1);
    const perQuery = Math.floor(discoveryLimits.maxResults / plan.queries.length);
    const maxPages = Math.ceil(10000 / perQuery);
    if (!Number.isInteger(page) || page < 1 || page > maxPages || Array.isArray(options.page)) throw new ApiError(400, `Choose a page from 1 to ${maxPages}.`);
    const offset = (page - 1) * perQuery;
    const controller = new AbortController();
    const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
    const timer = setTimeout(() => controller.abort(), Math.min(options.deadlineMs ?? discoveryLimits.deadlineMs, discoveryLimits.deadlineMs));
    let requests = 0;
    const warnings = new Set<string>();
    const queryResults: QueryResult[] = [];
    const pages: Candidate[][] = [];
    const request = async (url: string) => {
        signal.throwIfAborted();
        if (requests >= discoveryLimits.maxRequests) throw Error("Request limit reached");
        requests++;
        return boundedJson(url, fetcher, signal);
    };
    async function parallel<T>(list: T[], action: (item: T, index: number) => Promise<void>) {
        let next = 0;
        await Promise.all([0, 1].map(async () => {
            for (;;) {
                const index = next++;
                if (index >= list.length) return;
                await action(list[index], index);
            }
        }));
    }
    const failure = (error: any) => signal.aborted ? "Search time limit reached. Try a narrower term." : ["AbortError", "TimeoutError"].includes(error?.name) ? "Museum request timed out. Try a narrower term or retry." : "Museum request failed. Retry this search.";
    try {
        await parallel(plan.queries, async (query, index) => {
            try {
                const body = await request(searchUrl(provider, query, offset, Math.min(perQuery, 10000 - offset)));
                const { total, raw, candidate } = unpackSearch(provider, body);
                if (!Number.isSafeInteger(total) || total < 0 || !(Array.isArray(raw) || total === 0 && raw === null)) throw Error("Invalid source response");
                if (provider === "mia" && (body.timed_out || body._shards?.failed > 0 || body.hits?.total?.relation === "gte"))
                    warnings.add("Minneapolis reported incomplete matches or a lower-bound count. Narrow your search for more specific results.");
                const entries = (raw || []).slice(0, Math.min(perQuery, 10000 - offset));
                pages[index] = entries.flatMap(entry => {
                    const object = candidate(entry);
                    const rawId = String(object.id);
                    const id = canonicalObjectId(provider, rawId);
                    if (!id || id !== rawId) {
                        warnings.add("Some objects had unsupported source IDs and could not be loaded.");
                        return [];
                    }
                    return [{ id, body: object.body, matches: [query] }];
                });
                queryResults[index] = { query, total, returned: entries.length, limited: total > offset + entries.length };
            } catch (error) {
                pages[index] = [];
                queryResults[index] = { query, total: 0, returned: 0, limited: false, error: failure(error) };
            }
        });
        const candidates = new Map<string, Candidate>();
        // Round-robin gives later spelling/query variants room in the bounded sample.
        for (let position = 0; position < discoveryLimits.maxResults; position++) for (const page of pages) {
            const candidate = page[position];
            if (!candidate) continue;
            const previous = candidates.get(candidate.id);
            if (previous) previous.matches.push(...candidate.matches.filter(query => !previous.matches.includes(query)));
            else candidates.set(candidate.id, candidate);
        }
        if (plan.limited) warnings.add("Query variants were limited to eight. Search individual terms for wider coverage.");
        if (queryResults.some(query => query.total > 10000))
            warnings.add("This search shows up to the first 10,000 matches per query. Narrow your keywords to explore further.");
        if (queryResults.some(query => query.error)) warnings.add("Some museum queries failed. These results are incomplete; retry the search.");
        const items: any[] = [];
        await parallel([...candidates.values()].slice(0, discoveryLimits.maxResults), async (candidate, index) => {
            try {
                const body = candidate.body ?? await request(objectUrl(provider, candidate.id));
                const normalized = normalizeMuseum(provider, candidate.id, body);
                if (normalized.errors.length) throw Error("Missing title");
                items[index] = { key: `${provider}:${candidate.id}`, provider, objectId: candidate.id, itemName: normalized.data.itemName, museumName: normalized.data.museumName || sources.find(source => source.id === provider)!.name, imageSourceUrl: normalized.data.imageSourceUrl, sourceUrl: normalized.source.url, retrievedAt: normalized.source.retrievedAt, matches: candidate.matches };
            } catch {
                warnings.add("Some object details could not be loaded. These results are incomplete; retry the search.");
            }
        });
        if (signal.aborted) warnings.add("Search time limit reached. Results may be incomplete; try a narrower term.");
        const totalPages = Math.min(maxPages, Math.max(1, ...queryResults.map(query => Math.ceil(query.total / perQuery))));
        return { provider, input: plan.input, queries: queryResults, items: items.filter(Boolean), page, pageSize: discoveryLimits.maxResults, totalPages, hasNext: page < totalPages, partial: warnings.size > 0, warnings: [...warnings], limits: discoveryLimits, requests };
    } finally {
        clearTimeout(timer);
        controller.abort();
    }
}

export async function withResearchDecisions(pool: Pick<Pool, "query">, userId: string, result: Awaited<ReturnType<typeof searchMuseums>>) {
    const ids = result.items.slice(0, discoveryLimits.maxResults).map(item => item.objectId);
    const saved = (await pool.query(`SELECT id,source_object_id AS "objectId",decision,revision,previous_decision AS "previousDecision"
        FROM research_discoveries WHERE user_id=$1 AND source_provider=$2 AND source_object_id=ANY($3::text[])
        LIMIT $4`, [userId, result.provider, ids, discoveryLimits.maxResults])).rows;
    const decisions = new Map(saved.map(({ objectId, ...state }) => [objectId, state]));
    return { ...result, items: result.items.slice(0, discoveryLimits.maxResults).map(item => ({ ...item, researchList: decisions.get(item.objectId) ?? null })) };
}

export function registerDiscovery(router: Router, pool: Pool) {
    router.get("/discovery/search", async (req, res) => {
        if (Object.keys(req.query).some(key => !["provider", "q", "page"].includes(key))) throw new ApiError(400, "Only provider, q and page are supported.");
        const controller = new AbortController();
        const cancel = () => { if (!res.writableEnded) controller.abort(); };
        res.on("close", cancel);
        res.setHeader("Cache-Control", "no-store");
        try {
            const result = await searchMuseums(req.query.provider, req.query.q, fetch, { signal: controller.signal, page: req.query.page });
            res.json(await withResearchDecisions(pool, res.locals.userId, result));
        }
        finally { res.off("close", cancel); }
    });
}
