import { field, sources } from "./collectionSources";

const strings = (value: unknown, key?: string) => Array.isArray(value)
    ? value.map(entry => field(key ? entry?.[key] : entry)).filter((text): text is string => !!text)
    : [];
const joined = (values: string[]) => field(values.join(", "));

function miaImage(object: any) {
    if (object.rights_type !== "Public Domain" || object.image !== "valid" || object.public_access !== 1) return null;
    const path = field(object.Cache_Location)?.replace(/\\/g, "/");
    const file = field(object.Primary_RenditionNumber);
    if (!path || !/^\d+(?:\/\d+)*$/.test(path) || !file || !/^[a-z\d][a-z\d._-]*\.jpg$/i.test(file)) return null;
    return "https://img.artsmia.org/web_objects_cache/" + path + "/" + file.slice(0, -4) + "_400.jpg";
}

function smkImage(object: any) {
    const thumbnail = field(object.image_thumbnail);
    if (object.public_domain !== true || object.has_image !== true || !thumbnail) return null;
    return /^https:\/\/api\.smk\.dk\/api\/v1\/thumbnail\/[a-f\d-]+\.jpg$/i.test(thumbnail) ? thumbnail : null;
}

function publishedYear(value: unknown) {
    const match = typeof value === "string" && /^(-?\d{4,6})-\d{2}-\d{2}T/.exec(value);
    return match ? Number(match[1]) : null;
}

export function normalizeMiaOrSmk(provider: "mia" | "smk", id: string, body: any) {
    const isMia = provider === "mia";
    const object = isMia ? body : body?.items?.[0];
    if (!object || String(isMia ? object.id : object.object_number) !== id) throw Error("Source object ID did not match requested ID");
    const museumName = sources.find(s => s.id === provider)!.name;
    const url = isMia ? "https://collections.artsmia.org/art/" + id
        : "https://open.smk.dk/artwork/image/" + id.split("/").map(encodeURIComponent).join("/");
    const retrievedAt = new Date().toISOString();
    const source: any = { provider, objectId: id, url, retrievedAt, metadataLicense: "CC0" };
    const data: any = { sourceProvider: provider, sourceObjectId: id, sourceUrl: url, sourceRetrievedAt: retrievedAt,
        museumName, inscribed: null, imagery: null, dateStart: null, dateEnd: null };
    if (isMia) {
        Object.assign(data, { itemName: field(object.title), museumCity: "Minneapolis", museumCountry: "United States",
            museumNumber: field(object.accession_number), museumDepartment: field(object.department),
            objectTypeName: field(object.object_name) || field(object.classification), museumDescription: field(object.description),
            materials: field(object.medium), dimensions: field(object.dimension), dateCulturePeriod: field(object.dated),
            // Minneapolis publishes the object's country of origin.
            productionPlace: field(object.country), imageSourceUrl: miaImage(object) });
        Object.assign(source, { credit: field(object.creditline), artist: field(object.artist), countryAsSupplied: field(object.country),
            inscriptionNote: field(object.inscription), signatureNote: field(object.signed), marksNote: field(object.markings),
            imageRights: field(object.rights_type) });
    } else {
        const dates = Array.isArray(object.production_date) ? object.production_date : [];
        const start = dates.length === 1 ? publishedYear(dates[0]?.start) : null;
        const end = dates.length === 1 ? publishedYear(dates[0]?.end) : null;
        if (start !== null && end !== null && start > end) throw Error("Source dates are reversed");
        const dimensions = Array.isArray(object.dimensions) ? object.dimensions.map((d: any) =>
            [field(d?.type), field(d?.value), field(d?.unit)].filter(Boolean).join(" ")).filter(Boolean) : [];
        Object.assign(data, { itemName: strings(object.titles, "title")[0] ?? null, museumCity: "Copenhagen", museumCountry: "Denmark",
            museumNumber: id, museumDepartment: field(object.responsible_department), objectTypeName: joined(strings(object.object_names, "name")),
            materials: joined(strings(object.materials)), technique: joined(strings(object.techniques)), dimensions: joined(dimensions),
            dateCulturePeriod: joined(strings(dates, "period")), dateStart: start, dateEnd: end, imageSourceUrl: smkImage(object) });
        const notes = Array.isArray(object.inscriptions) ? object.inscriptions.map((n: any) =>
            ({ type: field(n?.type), content: field(n?.content) })).filter((n: any) => n.content) : [];
        Object.assign(source, { artist: joined(strings(object.artist)), credit: joined(strings(object.credit_line)),
            inscriptionNotes: notes, imageRights: field(object.rights) });
    }
    source.originalObjectType = data.objectTypeName;
    source.license = source.imageRights ? "Metadata CC0. Image: " + source.imageRights : "Metadata CC0";
    data.imageCopyrightDetails = data.imageSourceUrl ? source.imageRights : null;
    return { data, source, warnings: ["Review the museum's source facts and image rights before publication."],
        errors: data.itemName ? [] : ["Source has no title"] };
}
