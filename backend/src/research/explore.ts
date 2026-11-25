import type { Router } from "express";
import type { Pool } from "pg";
import { appendVisibility, catalogAccess } from "./access";
import { ApiError, parseSearch, text } from "./validation";
// Natural Earth v5.1.2 country names plus qualified city and unambiguous regional labels; values match the map's ADM0_A3 keys.
import placeRegions from "./explorePlaces.json";

const regionCodes = new Set(Object.values(placeRegions));
const pageSize = 12;

export function exploreQuery(input: Record<string, unknown>, userId: string) {
    const { role = "production", region = "", place = "", dateFrom, dateTo, page, chicagoArtist } = input;
    if (role !== "production" && role !== "findspot") throw new ApiError(400, "Choose a valid place role");
    if (typeof region !== "string" || (region !== "" && region !== "unmapped" && !regionCodes.has(region)))
        throw new ApiError(400, "Unknown map region");
    const term = text(place, 200) ?? "";
    const filters = Object.fromEntries(Object.entries({ dateFrom, dateTo, page, chicagoArtist }).filter(([, value]) => value !== undefined));
    const s = appendVisibility(parseSearch(filters, userId), catalogAccess(userId));
    const placeColumn = role === "production" ? "r.production_place" : "r.findspot";
    // Use a source's explicit country only while the catalog still carries the imported place label.
    const metKey = role === "production" ? "productionPlaceAsImported" : "findspotAsImported";
    const edhMatch = role === "findspot" ? `WHEN r.source_provider='edh'
        AND r.findspot=concat_ws(', ',coalesce(r.source_provenance->>'ancientFindspot',r.source_provenance->>'modernFindspot'),
            r.source_provenance->>'findspotRegion',r.source_provenance->>'findspotCountry')
        THEN coalesce(r.source_provenance->>'findspotCountry',r.findspot)` : "";
    const matchPlace = `CASE WHEN r.source_provider='met' AND ${placeColumn}=r.source_provenance->'geography'->>'${metKey}'
        THEN coalesce(r.source_provenance->'geography'->>'country',${placeColumn}) ${edhMatch} ELSE ${placeColumn} END`;
    const bind = (value: unknown) => "$" + s.values.push(value);
    if (term) s.where += ` AND strpos(lower(${placeColumn}), lower(${bind(term)})) > 0`;
    const aliases = bind(JSON.stringify(placeRegions));
    // A whole-label match wins. Otherwise the comma/semicolon segments that name places must agree on one region,
    // so "Tarragona, Spain" maps while "Italy; Egypt" stays unmapped.
    const regionMatch = `LEFT JOIN LATERAL (
            SELECT coalesce(
                (SELECT w.value FROM jsonb_each_text(${aliases}::jsonb) w WHERE w.key = p.label),
                (SELECT CASE WHEN count(DISTINCT s.value)=1 THEN min(s.value) END
                 FROM regexp_split_to_table(p.label, '[,;]') part JOIN jsonb_each_text(${aliases}::jsonb) s ON s.key = btrim(part))
            ) AS value
            FROM (SELECT lower(normalize(btrim(${matchPlace}), NFC)) AS label) p
        ) a ON true`;
    const selected = bind(region);
    const offset = bind((s.page - 1) * pageSize);
    // Both geography and rows come from the same visibility-scoped statement and snapshot.
    const sql = `WITH candidates AS (
        SELECT r.id, r.item_name AS title, ${placeColumn} AS place, r.museum_name AS museum,
               r.date_culture_period AS "dateLabel", r.date_start AS "dateStart", r.date_end AS "dateEnd",
               a.value AS region,
               CASE WHEN r.source_provider='chicago' THEN r.source_provenance->'attribution' END AS credits
        FROM records r ${regionMatch}
        ${s.where}
    ), filtered AS (
        SELECT * FROM candidates WHERE ${selected}::text='' OR coalesce(region,'unmapped')=${selected}
    ), region_counts AS (
        SELECT coalesce(region,'unmapped') AS code, count(*)::int AS n FROM candidates GROUP BY 1
    ), attribution_ids AS (
        SELECT DISTINCT f.id, artist.value #>> '{}' AS authority_id,
            CASE WHEN f.credits->>'primaryId'=artist.value #>> '{}'
                   OR (f.credits->>'primaryId' IS NULL AND jsonb_array_length(f.credits->'ids')=1)
                 THEN nullif(btrim(f.credits->>'primaryName'),'') END AS label
        FROM filtered f CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(f.credits->'ids')='array' THEN f.credits->'ids' ELSE '[]'::jsonb END
        ) artist(value)
        WHERE jsonb_typeof(artist.value)='number' AND artist.value #>> '{}' ~ '^[1-9][0-9]{0,9}$'
    ), attributions AS (
        SELECT authority_id AS id, CASE WHEN count(DISTINCT label)=1 THEN min(label) END AS name, count(*)::int AS count
        FROM attribution_ids GROUP BY authority_id ORDER BY count(*) DESC, authority_id LIMIT 8
    ), page_rows AS (
        SELECT id,title,place,museum,"dateLabel","dateStart","dateEnd",region FROM filtered ORDER BY title, id LIMIT ${pageSize} OFFSET ${offset}
    )
    SELECT (SELECT count(*)::int FROM filtered) AS total,
           (SELECT count(*)::int FROM candidates) AS coverage,
           coalesce((SELECT jsonb_object_agg(code,n) FROM region_counts),'{}'::jsonb) AS counts,
           (SELECT count(DISTINCT id)::int FROM attribution_ids) AS "attributedCount",
           coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY count DESC,id) FROM attributions a),'[]'::jsonb) AS attributions,
           coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY title,id) FROM page_rows p),'[]'::jsonb) AS items`;
    return { sql, values: s.values, page: s.page };
}

export function registerExplore(router: Router, pool: Pool) {
    router.get("/explore", async (req, res) => {
        const { sql, values, page } = exploreQuery(req.query, res.locals.userId);
        const result = (await pool.query(sql, values)).rows[0];
        res.json({ ...result, page, pageSize, totalPages: Math.ceil(result.total / pageSize) });
    });
}
