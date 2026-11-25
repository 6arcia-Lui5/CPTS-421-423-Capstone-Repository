import { DOMParser, XMLSerializer, type Element } from "@xmldom/xmldom";
import { field, objectUrl } from "./collectionSources";

const tei = "http://www.tei-c.org/ns/1.0";
function elements(parent: Element | undefined, name: string) {
    return parent ? [...parent.getElementsByTagNameNS(tei, name)] : [];
}
const value = (node?: Element) => field(node?.textContent?.replace(/\s+/g, " ").trim());

export function normalizeSicily(id: string, xml: string) {
    if (typeof xml !== "string" || Buffer.byteLength(xml) > 262144 || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml))
        throw Error("Unsupported I.Sicily XML document");
    const dom = new DOMParser({ locator: false, onError: () => { throw Error("Invalid I.Sicily XML"); } })
        .parseFromString(xml, "application/xml");
    const root = dom.documentElement;
    if (!root || root.namespaceURI !== tei || root.localName !== "TEI") throw Error("Expected an EpiDoc TEI edition");
    const header = elements(root, "teiHeader")[0];
    const publication = elements(header, "publicationStmt")[0];
    const identifiers = elements(publication, "idno").filter(n => n.parentNode === publication);
    const identity = identifiers.filter(n => n.getAttribute("type") === "filename");
    if (identity.length !== 1 || value(identity[0]) !== id) throw Error("Source object ID did not match requested ID");
    const licence = elements(elements(publication, "availability")[0], "licence")[0]?.getAttribute("target");
    if (!/^https?:\/\/creativecommons\.org\/licenses\/by\/4\.0\/?$/.test(licence || "")) throw Error("The source record does not declare the expected CC BY 4.0 licence");

    const titles = elements(header, "titleStmt")[0];
    const editors = [...elements(titles, "editor"), ...elements(titles, "author")].map(value).filter(Boolean);
    const body = elements(elements(root, "text")[0], "body")[0];
    const editions = elements(body, "div").filter(n => n.parentNode === body && n.getAttribute("type") === "edition");
    const marked = editions.filter(n => n.getAttribute("subtype") === "primary");
    const primary = marked.length ? marked : editions.filter(n => !n.getAttribute("subtype"));
    const serializer = new XMLSerializer();
    const fragments = primary.map(n => serializer.serializeToString(n));
    const editionXml = fragments.length > 1 ? `<body xmlns="${tei}">${fragments.join("\n")}</body>` : fragments[0] || null;
    const languages = [...new Set(primary.map(n => n.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang") || null))];
    if (editionXml && Buffer.byteLength(editionXml) > 49152) throw Error("The primary EpiDoc edition exceeds the 48 KiB source field limit");
    const physical = elements(header, "msDesc")[0];
    const manuscript = elements(physical, "msIdentifier")[0];
    const objectTypeName = value(elements(physical, "objectType")[0]);
    const museum = elements(manuscript, "repository").find(n => n.getAttribute("role") === "museum");
    const date = elements(physical, "origDate")[0];
    const dateYear = (attribute: string) => {
        const raw = date?.getAttribute(attribute);
        return raw && /^-?\d{1,6}$/.test(raw) ? Number(raw) : null;
    };
    const dateStart = dateYear("notBefore-custom"), dateEnd = dateYear("notAfter-custom");
    if (dateStart !== null && dateEnd !== null && dateStart > dateEnd) throw Error("Source dates are reversed");
    // EpiDoc origPlace: the place of origin with ancient/modern names, linked gazetteer entries and coordinates.
    const origin = elements(physical, "origPlace")[0];
    const placeName = (type: string) => elements(origin, "placeName").find(n => n.getAttribute("type") === type);
    const ancient = value(placeName("ancient")), modern = value(placeName("modern"));
    const originRegion = value(elements(origin, "region")[0]);
    const geo = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(elements(origin, "geo")[0]?.textContent ?? "");
    const named = ancient && modern && ancient !== modern ? `${ancient} (${modern})` : ancient || modern;
    const productionPlace = field([named, originRegion].filter(Boolean).join(", "));
    const origPlace = origin ? { ancient, ancientRef: placeName("ancient")?.getAttribute("ref") || null, modern,
        modernRef: placeName("modern")?.getAttribute("ref") || null, region: originRegion,
        coordinates: geo ? [Number(geo[1]), Number(geo[2])] : null } : null;
    const retrievedAt = new Date().toISOString();
    const url = "https://sicily.classics.ox.ac.uk/inscription/" + id;
    const title = value(elements(titles, "title")[0]) || id;
    const source = { provider: "isicily", objectId: id, url, retrievedAt, epidocUrl: objectUrl("isicily", id),
        credit: ["I.Sicily", ...new Set(editors)].join(", "), license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
        editionDois: identifiers.filter(n => n.getAttribute("type") === "DOI").map(value).filter(Boolean),
        originalObjectType: objectTypeName, editionXml, languageCode: languages.length === 1 ? languages[0] : null, origPlace };
    const data = { sourceProvider: "isicily", sourceObjectId: id, sourceUrl: url, sourceRetrievedAt: retrievedAt,
        itemName: title, museumName: value(museum), museumNumber: value(elements(manuscript, "idno").find(n => n.getAttribute("type") === "inventory")),
        objectTypeName, materials: value(elements(physical, "material")[0]), dateCulturePeriod: value(date), dateStart, dateEnd, productionPlace,
        imageSourceUrl: null, inscribed: true, imagery: null };
    const warnings = [editionXml ? "The primary scholarly edition is preserved as EpiDoc markup in Original source facts."
        : "No primary edition was identified. Consult the source XML."];
    return { data, source, warnings, errors: [] as string[] };
}
