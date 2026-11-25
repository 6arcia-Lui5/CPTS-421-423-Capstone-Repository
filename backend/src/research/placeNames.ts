// Natural Earth v5.1.2 country names plus explicitly qualified city and unambiguous regional labels;
// values match the map's ADM0_A3 keys.
import placeRegions from "./explorePlaces.json";

const regions: Record<string, string> = placeRegions;
export const placeKey = (value: string) => value.trim().normalize("NFC").toLowerCase();
export const placeRegion = (value: string) => regions[placeKey(value)] ?? null;

/** The first segment of a source statement such as "Egypt, Late period", when it names a recognized place. */
export function leadingPlace(statement: unknown) {
    if (typeof statement !== "string") return null;
    const first = statement.split(/[,;]/)[0].trim();
    return first && placeRegion(first) ? first : null;
}
