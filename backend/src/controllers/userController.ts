import type { Request, Response } from "express"
import * as queries from "../db/queries"
import { getAuth } from "@clerk/express"


export async function syncUser(req: Request, res: Response) {
    try {
        const {userId} = getAuth(req);
        if(!userId) return res.status(401).json({error:"Unauthorized"});

        const {email, name, imageUrl} = req.body ?? {};

        if (typeof email !== "string" || !email.trim() ||
            (name != null && typeof name !== "string") || (imageUrl != null && typeof imageUrl !== "string")) {
            return res.status(400).json({ error: "An email address is required. Name and image URL must be text when provided." });
        }

        const user = await queries.upsertUser({
            id: userId,
            email: email.trim(),
            name: name?.trim() || "Contributor",
            imageUrl: imageUrl?.trim() || undefined
        });

        res.status(200).json(user);
    } catch (error) {
        console.error("Error syncing user:", error);
        res.status(500).json({ error: "Failed to sync user" });
    }
}
