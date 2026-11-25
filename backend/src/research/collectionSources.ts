import { year } from "./validation";

export const sources = [
    { id: "met", name: "The Metropolitan Museum of Art", description: "Museum objects and links to the original records." },
    { id: "cleveland", name: "Cleveland Museum of Art", description: "Museum objects with published inscription text where available." },
    { id: "chicago", name: "Art Institute of Chicago", description: "Artworks with dates, place of origin and published attribution." },
    { id: "edh", name: "Epigraphic Database Heidelberg", description: "Search the published inscription text. Includes links to the EpiDoc editions." },
    { id: "mia", name: "Minneapolis Institute of Art", description: "Objects with accession numbers, materials and museum inscription notes." },
    { id: "smk", name: "SMK – National Gallery of Denmark", description: "Museum objects with published titles, dates and object numbers." },
    { id: "isicily", name: "I.Sicily", description: "Sicilian inscriptions by published ID, with credited EpiDoc editions.", keywordSearch: false },
] as const;
export type Provider = typeof sources[number]["id"];
export type SearchProvider = Exclude<Provider, "isicily">;
export const isProvider = (v: unknown): v is Provider => sources.some(source => source.id === v);

export function canonicalObjectId(provider: Provider, id: unknown) {
    if (typeof id !== "string") return null;
    if (provider === "isicily") {
        const match = /^(?:ISic)?(\d{1,6})$/i.exec(id);
        return match && Number(match[1]) > 0 ? "ISic" + match[1].padStart(6, "0") : null;
    }
    if (provider === "smk") return id.length <= 100 && /^[A-Za-z0-9]+(?:[ ._\/-][A-Za-z0-9]+)*$/.test(id) ? id : null;
    if (provider === "edh") {
        const match = /^(?:HD)?(\d{1,6})$/i.exec(id);
        return match && Number(match[1]) > 0 ? "HD" + match[1].padStart(6, "0") : null;
    }
    return /^\d{1,10}$/.test(id) && Number(id) > 0 ? String(Number(id)) : null;
}

const edh = "https://edh.ub.uni-heidelberg.de";
const chic = "https://api.artic.edu/api/v1/artworks";
const met = "https://collectionapi.metmuseum.org/public/collection";
const cleveland = "https://openaccess-api.clevelandart.org/api/artworks/";
const mia = "https://search.artsmia.org";
const smk = "https://api.smk.dk/api/v1/art";
export const sicilyRepository = "https://raw.githubusercontent.com/ISicily/ISicily/master/inscriptions/";
export const apiHosts = new Set([met, cleveland, chic, edh, mia, smk].map(url => new URL(url).hostname));
export const chicagoClient = "Handheld Words research catalog";

export const isChicagoImageId = (id: unknown): id is string =>
    typeof id === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);

export function chicagoPublicPhoto(object: { is_public_domain?: unknown; image_id?: unknown }) {
    const id = object.image_id;
    if (object.is_public_domain !== true || !isChicagoImageId(id)) return null;
    return "https://www.artic.edu/iiif/2/" + id + "/full/843,/0/default.jpg";
}

export function objectUrl(provider: Provider, id: string) {
    switch (provider) {
        case "isicily": return sicilyRepository + id + ".xml";
        case "edh": return edh + "/edh/inschrift/" + id + "/json";
        case "chicago": return chic + "/" + id;
        case "met": return met + "/v1/objects/" + id;
        case "cleveland": return cleveland + id;
        case "mia": return mia + "/id/" + id;
        case "smk": return smk + "?" + new URLSearchParams({ object_number: id, lang: "en" });
    }
}

export function searchUrl(provider: SearchProvider, query: string, offset: number, limit: number) {
    if (provider === "mia") return mia + "/" + encodeURIComponent(query) + "?" + new URLSearchParams({ from: String(offset), size: String(limit) });
    if (provider === "smk") return smk + "/search/?" + new URLSearchParams({
        keys: query, lang: "en", offset: String(offset), rows: String(limit),
        fields: "object_number,titles,object_names,public_domain,rights,has_image,image_thumbnail",
    });
    const base = { met: met + "/v1.1/search", cleveland, chicago: chic + "/search", edh: edh + "/data/api/inschrift/suche" };
    const url = new URL(base[provider]);
    if (provider === "chicago") {
        // The museum's plain q search also returns unrelated works with very low scores.
        url.searchParams.set("params", JSON.stringify({
            query: { multi_match: { query, fields: ["title^3", "alt_titles", "artist_title", "medium_display", "inscriptions"], operator: "and" } },
            from: offset, size: limit, fields: ["id", "title", "image_id", "is_public_domain"],
        }));
        return url.href;
    }
    url.searchParams.set(provider === "edh" ? "atext1" : "q", query);
    url.searchParams.set(provider === "cleveland" ? "skip" : "offset", String(offset));
    url.searchParams.set("limit", String(limit));
    if (provider === "cleveland") url.searchParams.set("fields", "id,title,images,accession_number,share_license_status");
    return url.href;
}

export const field = (v: unknown) => {
    if (typeof v !== "string" || !v.trim()) return null;
    if (v.length > 16000) throw Error("Source field exceeds 16000 characters");
    return v;
};
const bound = (v: unknown) => v == null || v === "" ? null : year(v);
const dateLabel = (n: number) => n < 0 ? Math.abs(n) + " BCE" : n + " CE";

export function normalizeResearchSource(provider: "edh" | "chicago", id: string, body: any) {
    const isEdh = provider === "edh";
    const object = isEdh ? body?.items?.[0] : body?.data;
    if (!object || String(object.id) !== id) throw Error("Source object ID did not match requested ID");
    const name = sources.find(source => source.id === provider)!.name;
    const url = isEdh ? edh + "/edh/inschrift/" + id : "https://www.artic.edu/artworks/" + id;
    const retrievedAt = new Date().toISOString();
    const source: any = { provider, objectId: id, url, retrievedAt };
    const data: any = { sourceProvider: provider, sourceObjectId: id, sourceUrl: url, sourceRetrievedAt: retrievedAt,
        imageSourceUrl: null, inscribed: null, imagery: null };
    const warnings: string[] = [];
    if (isEdh) {
        const edition = field(object.transcription), diplomatic = field(object.diplomatic_text);
        const place = field(object.findspot_ancient) || field(object.findspot_modern);
        const locations = [place, field(object.modern_region), field(object.country)].filter(Boolean);
        // EDH publishes genres in lower case ("votive inscription"); a catalog title starts with a capital.
        const published = field(object.type_of_inscription);
        const genre = published ? published[0].toUpperCase() + published.slice(1) : "Inscription";
        const first = bound(object.not_before), last = bound(object.not_after);
        // EDH's published JSON can name its endpoints in reverse (e.g. HD000001, 71–130 CE).
        // Two endpoints determine the interval. A lone value has ambiguous direction.
        const ranged = first != null && last != null;
        const start = ranged ? Math.min(first, last) : null, end = ranged ? Math.max(first, last) : null;
        Object.assign(data, { itemName: [genre, place, id].filter(Boolean).join(" · "), objectTypeName: field(object.type_of_monument),
            findspot: locations.join(", ") || null, materials: field(object.material), dateStart: start, dateEnd: end,
            dateCulturePeriod: start != null && end != null ? start === end ? dateLabel(start) : dateLabel(start) + " – " + dateLabel(end) : null,
            bibliography: field(object.literature), inscribed: true });
        if (diplomatic) {
            if (diplomatic.length > 10000) throw Error("Published diplomatic text exceeds 10000 characters");
            const languages: Record<string, string> = { L: "Latin", G: "Greek" };
            data.inscriptions = [{ content: diplomatic, language: languages[object.language] ?? null, script: null, translation: null }];
        }
        Object.assign(source, { credit: name, license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
            originalObjectType: data.objectTypeName, edition, epidocUrl: url + "/xml",
            languageCode: field(object.language), editor: field(object.responsible_individual), lastUpdate: field(object.last_update),
            workStatus: field(object.work_status), presentLocation: field(object.present_location),
            ancientFindspot: field(object.findspot_ancient), modernFindspot: field(object.findspot_modern),
            romanProvince: field(object.province_label),
            findspotCountry: field(object.country), findspotRegion: field(object.modern_region),
            dateAsSupplied: { not_before: object.not_before ?? null, not_after: object.not_after ?? null } });
        if (!ranged && (first != null || last != null)) warnings.push("Only one date endpoint was supplied. Verify its direction in the source.");
        if (!diplomatic) warnings.push("No diplomatic text was supplied. Consult the source edition before transcribing.");
    } else {
        const publicImage = chicagoPublicPhoto(object);
        Object.assign(data, { itemName: field(object.title), museumName: name, museumCity: "Chicago", museumCountry: "United States",
            museumNumber: field(object.main_reference_number), museumDepartment: field(object.department_title),
            objectTypeName: field(object.artwork_type_title), materials: field(object.medium_display), dimensions: field(object.dimensions),
            dateCulturePeriod: field(object.date_display), dateStart: bound(object.date_start), dateEnd: bound(object.date_end),
            productionPlace: field(object.place_of_origin),
            imageSourceUrl: publicImage,
            imageCopyrightDetails: publicImage ? "CC0" : null });
        if (data.dateStart != null && data.dateEnd != null && data.dateStart > data.dateEnd) throw Error("Source dates are reversed");
        Object.assign(source, { credit: field(object.credit_line), license: publicImage ? "CC0" : "Metadata CC0; image reuse not confirmed",
            metadataLicense: "CC0", originalObjectType: data.objectTypeName, placeOfOrigin: field(object.place_of_origin),
            attribution: { display: field(object.artist_display), primaryName: field(object.artist_title),
                primaryId: Number.isSafeInteger(object.artist_id) && object.artist_id > 0 ? object.artist_id : null,
                names: Array.isArray(object.artist_titles) ? object.artist_titles.map(field).filter(Boolean) : [],
                ids: Array.isArray(object.artist_ids) ? object.artist_ids.filter(Number.isSafeInteger) : [] },
            inscriptionNote: field(object.inscriptions) });
        if (source.inscriptionNote) warnings.push("A museum inscription note is in Original source facts. Check it for translations or editorial description.");
    }
    if (!data.dateCulturePeriod && data.dateStart == null && data.dateEnd == null) warnings.push("Dating was not supplied.");
    if (!data.productionPlace && !data.findspot) warnings.push("No production place or findspot was supplied.");
    return { data, source, warnings, errors: data.itemName ? [] : ["Source has no title"] };
}
