import { Router, type Request, type Response } from "express";
import * as queries from "../db/queries";
import { ENV } from "../config/env";

// Bridge to the Python ML service in /ml (FastAPI, default port 8001).
// The ML service predicts an inscription's date and region from its text
// and flags records whose listed values disagree.

const router = Router();
const ML_URL = ENV.ML_SERVICE_URL || "http://localhost:8001";

// Turn free-text dating ("2nd century CE", "100-200 CE", "1st c. BCE")
// into a year range. Returns nulls when nothing can be read.
export function parseDating(text?: string | null): { notBefore: number | null; notAfter: number | null } {
    const unknown = { notBefore: null, notAfter: null };
    if (!text) return unknown;
    const normalized = text.trim().toLowerCase().replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ");
    // Require an explicit era and a whole supported format. Avoid silently
    // treating museum numbers, mixed BCE/CE spans or prose as dates.
    const century = normalized.match(/^(\d{1,2})(?:st|nd|rd|th)?(?:\s*(?:-|to)\s*(\d{1,2})(?:st|nd|rd|th)?)?\s*(?:century|centuries|c\.?)\s*(bce|bc|ce|ad)$/);
    if (century) {
        const lo = Math.min(Number(century[1]), Number(century[2] || century[1]));
        const hi = Math.max(Number(century[1]), Number(century[2] || century[1]));
        if (lo === 0) return unknown;
        return century[3].startsWith("b")
            ? { notBefore: -hi * 100, notAfter: -(lo - 1) * 100 - 1 }
            : { notBefore: (lo - 1) * 100 + 1, notAfter: hi * 100 };
    }
    const years = normalized.match(/^(\d{1,4})(?:\s*(?:-|to)\s*(\d{1,4}))?\s*(bce|bc|ce|ad)$/);
    if (!years || Number(years[1]) === 0 || Number(years[2] || years[1]) === 0) return unknown;
    const sign = years[3].startsWith("b") ? -1 : 1;
    const first = Number(years[1]) * sign, last = Number(years[2] || years[1]) * sign;
    return { notBefore: Math.min(first, last), notAfter: Math.max(first, last) };
}

class MlInputError extends Error {}

// Mainland districts/provinces with an attested, single broad model area.
// The fallback is deliberately bounded to these names in the EDH catalog.
const iberianDistricts: Record<string, ReadonlySet<string>> = {
    Portugal: new Set(["Beja", "Braga", "Bragança", "Castelo Branco", "Évora",
        "Faro", "Guarda", "Leiria", "Lisboa", "Portalegre", "Porto", "Santarém", "Setúbal",
        "Viana do Castelo", "Vila Real", "Viseu"]),
    Spain: new Set(["Córdoba", "Badajoz", "Cáceres", "Sevilla", "Tarragona"]),
};

function catalogRegion(record: { findspot?: string | null; sourceProvider?: string | null;
    sourceObjectId?: string | null; sourceProvenance?: unknown }) {
    const place = record.findspot?.trim() || null;
    const current = { label: place, basis: null };
    if (!place || record.sourceProvider !== "edh" || !record.sourceProvenance || typeof record.sourceProvenance !== "object") return current;
    const s = record.sourceProvenance as Record<string, unknown>;
    const imported = [s.ancientFindspot || s.modernFindspot, s.findspotRegion, s.findspotCountry].filter(Boolean).join(", ").trim();
    if (!record.sourceObjectId || s.objectId !== record.sourceObjectId || imported !== place) return current;
    if (typeof s.romanProvince === "string" && s.romanProvince.trim()) {
        return { label: s.romanProvince.trim(), basis: `Heidelberg records ${s.romanProvince.trim()} as the Roman province of this findspot.` };
    }
    if (typeof s.findspotCountry === "string" && typeof s.findspotRegion === "string" &&
        Object.hasOwn(iberianDistricts, s.findspotCountry) && iberianDistricts[s.findspotCountry].has(s.findspotRegion)) {
        return { label: "Hispania", basis: `Heidelberg lists ${s.findspotRegion}, ${s.findspotCountry}. The comparison maps this modern location to the broad model region Hispania.` };
    }
    // A composite findspot or a modern country alone can span several modeled regions.
    return place.includes(",") || place === s.findspotCountry ? { label: null, basis: null } : current;
}

function catalogDating(record: { dateCulturePeriod?: string | null; dateStart?: number | null; dateEnd?: number | null }) {
    const structured = record.dateStart != null || record.dateEnd != null;
    const { notBefore, notAfter } = structured
        ? { notBefore: record.dateStart, notAfter: record.dateEnd }
        : parseDating(record.dateCulturePeriod);
    const valid = notBefore != null && notAfter != null && notBefore <= notAfter;
    const yearLabel = (year: number) => year < 0 ? `${-year} BCE` : year > 0 ? `${year} CE` : "BCE/CE boundary";
    const listed = structured && valid ? `${yearLabel(notBefore)} to ${yearLabel(notAfter)}` : record.dateCulturePeriod;
    if (valid && notBefore >= -800 && notAfter <= 1000) {
        return { notBefore, notAfter, listed, reason: null, note: null };
    }
    const reason = valid ? "outside_range" : structured ? "invalid_range" : record.dateCulturePeriod?.trim() ? "unrecognized" : "missing";
    const notes = {
        outside_range: "The catalog date is outside the model's supported range, so date metadata was not checked.",
        invalid_range: "The numeric date range needs an ordered start and end before it can be checked.",
        unrecognized: "The catalog date was not parsed, so date metadata was not checked.",
        missing: "The catalog has no recorded date.",
    };
    return { notBefore: null, notAfter: null, listed, reason, note: notes[reason] };
}

async function callMl(path: string, body: unknown) {
    const r = await fetch(`${ML_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
    });
    if (r.status === 422) {
        const validation = await r.json().catch(() => null);
        if (Array.isArray(validation?.detail) && validation.detail.some((entry: { loc?: unknown[] }) => entry.loc?.at(-1) === "text")) {
            throw new MlInputError("Provide at least 5 inscription characters, excluding gaps and whitespace, before running an ML check.");
        }
    }
    if (!r.ok) throw new Error(`ML service returned ${r.status}`);
    return r.json();
}

// POST /api/ml/check  { text, not_before?, not_after?, region? }
router.post("/check", async (req: Request, res: Response) => {
    try {
        res.json(await callMl("/check", req.body));
    } catch (e) {
        if (e instanceof MlInputError) return res.status(400).json({ error: e.message });
        res.status(502).json({ error: "ML service unavailable", detail: String(e) });
    }
});

// GET /api/ml/records/:id/check  - check a stored record's inscriptions
router.get("/records/:id/check", async (req: Request, res: Response) => {
    try {
        const record = await queries.getRecordById(String(req.params.id));
        if (!record) return res.status(404).json({ error: "Record not found" });
        const texts = (record.inscriptions || []).map(i => i.content).filter(Boolean);
        if (!texts.length) return res.status(400).json({ error: "Record has no inscription text" });

        const dating = catalogDating(record);
        const region = catalogRegion(record);
        const listedRegion = region.label;
        const result = await callMl("/check", {
            id: record.id,
            text: texts.join(" "),
            not_before: dating.notBefore,
            not_after: dating.notAfter,
            region: listedRegion,
            include_parallels: true,
            ...(record.sourceProvider === "edh" && /^HD\d{6}$/.test(record.sourceObjectId ?? "")
                ? { exclude_edh_id: record.sourceObjectId } : {}),
        });
        res.json({
            recordId: record.id, listedDating: dating.listed, listedRegion, dateNote: dating.note,
            ...(region.basis ? { regionBasis: region.basis } : {}),
            ...result,
            comparison: {
                date: { compared: dating.reason === null, reason: dating.reason },
                region: { compared: Boolean(listedRegion) && !result.region_note,
                    reason: !record.findspot?.trim() ? 'missing' : !listedRegion || result.region_note ? 'unrecognized' : null },
            },
        });
    } catch (e) {
        if (e instanceof MlInputError) return res.status(400).json({ error: e.message });
        res.status(502).json({ error: "ML check failed", detail: String(e) });
    }
});

export default router;
