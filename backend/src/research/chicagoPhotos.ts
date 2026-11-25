import type { Router } from "express";
import sharp from "sharp";
import { setTimeout as delay } from "node:timers/promises";
import { canonicalObjectId, chicagoClient, chicagoPublicPhoto, isChicagoImageId, objectUrl } from "./collectionSources";
import { boundedJson, boundedSourceBytes } from "./sources";
import { ApiError } from "./validation";

const byteLimit = 2 * 1024 * 1024;
const photoLifetime = 15 * 60 * 1000;
type Photo = { imageId: string; bytes: Buffer };

async function fetchPhoto(id: string, fetcher: typeof fetch): Promise<Photo> {
    const signal = AbortSignal.timeout(12000);
    let response: Response | undefined;
    try {
        const metadata = await boundedJson(objectUrl("chicago", id) + "?fields=id,image_id,is_public_domain", fetcher, signal);
        const object = metadata?.data;
        if (String(object?.id) !== id) throw Error("Unexpected artwork");
        const url = chicagoPublicPhoto(object);
        if (!url) throw new ApiError(404, "The museum supplies no public-domain photograph for this artwork.");
        response = await fetcher(url, { redirect: "error", signal, headers: { Accept: "image/jpeg", "AIC-User-Agent": chicagoClient } });
        if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "image/jpeg") throw Error("Unexpected media type");
        const bytes = await boundedSourceBytes(response, byteLimit);
        const decoder = sharp(bytes, { limitInputPixels: 8_000_000, failOn: "warning" });
        const info = await decoder.metadata();
        if (info.format !== "jpeg" || (info.pages ?? 1) !== 1 || !info.width || !info.height) throw Error("Invalid photograph");
        await decoder.stats();
        return { imageId: object.image_id.toLowerCase(), bytes };
    } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(502, "The Art Institute photograph could not be loaded.");
    } finally {
        await response?.body?.cancel().catch(() => {});
    }
}

export function registerChicagoPhotos(router: Router, fetcher: typeof fetch = fetch) {
    // Cache only verified public JPEGs. At most 16 entries of 2 MiB each reside in memory.
    const cache = new Map<string, { photo: Photo; expires: number }>();
    const pending = new Map<string, Promise<Photo>>();
    let queue: Promise<void> = Promise.resolve();
    let nextStart = 0;

    async function load(id: string) {
        const cached = cache.get(id);
        if (cached && cached.expires > Date.now()) return cached.photo;
        cache.delete(id);
        const existing = pending.get(id);
        if (existing) return existing;
        if (pending.size >= 32) throw new ApiError(503, "Museum photographs are busy. Try again shortly.");
        // The museum requests one image download at a time with a second between them.
        const task = queue.then(async () => {
            const wait = nextStart - Date.now();
            if (wait > 0) await delay(wait);
            try {
                const photo = await fetchPhoto(id, fetcher);
                if (cache.size >= 16) cache.delete(cache.keys().next().value!);
                cache.set(id, { photo, expires: Date.now() + photoLifetime });
                return photo;
            } finally {
                pending.delete(id);
                nextStart = Date.now() + 1000;
            }
        });
        queue = task.then(() => {}, () => {});
        pending.set(id, task);
        return task;
    }

    router.get("/source-images/chicago/:objectId", async (req, res) => {
        const id = canonicalObjectId("chicago", req.params.objectId);
        if (!id) throw new ApiError(400, "Choose a valid Chicago artwork ID.");
        const expected = req.query.imageId;
        if (expected !== undefined && !isChicagoImageId(expected)) {
            throw new ApiError(400, "Choose a valid Chicago image ID.");
        }
        const photo = await load(id);
        if (expected !== undefined && photo.imageId !== expected.toLowerCase()) {
            throw new ApiError(404, "The requested photograph differs from the museum's current image for this artwork.");
        }
        res.set({ "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" }).type("image/jpeg").send(photo.bytes);
    });
}
