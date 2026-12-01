import type { Router } from "express";
import type { Pool } from "pg";
import { catalogAccess } from "./access";
import { transaction } from "./database";
import { ApiError, integer, text, uuid } from "./validation";

export function registerMaterialCorrections(router: Router, pool: Pool) {
    router.post("/records/:id/material-corrections", async (req, res) => {
        const actor = catalogAccess().userId;
        const recordId = uuid(req.params.id);
        const body = req.body ?? {};
        const id = uuid(body.id);
        const materials = text(body.materials, 1000);
        const citation = text(body.citation, 1000);
        if (!materials || !citation) throw new ApiError(400, "Enter the proposed materials and a source.");
        const created = await transaction(pool, actor, async c => {
            const record = (await c.query(
                "SELECT user_id, item_name, materials FROM records WHERE id=$1 AND moderation_status='approved' FOR UPDATE",
                [recordId]
            )).rows[0];
            const previous = (await c.query(
                "SELECT * FROM research_material_corrections WHERE id=$1 AND proposer_id=$2", [id, actor]
            )).rows[0];
            if (previous) {
                if (previous.record_id === recordId && previous.proposed_materials === materials &&
                    previous.original_materials === body.originalMaterials && previous.citation === citation) return false;
                throw new ApiError(409, "This suggestion was already sent. Check My Records.");
            }
            if (!record) throw new ApiError(404, "Approved record unavailable.");
            if (record.user_id === actor) throw new ApiError(403, "Use Edit to change your own record.");
            if (record.materials !== body.originalMaterials) throw new ApiError(409, "The materials changed. Reload the record and compare again.");
            if (materials === record.materials?.trim()) throw new ApiError(400, "The proposed materials already match the record.");
            const inserted = await c.query(`INSERT INTO research_material_corrections
                (id,record_id,proposer_id,record_title,original_materials,proposed_materials,citation)
                VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
                [id, recordId, actor, record.item_name, record.materials, materials, citation]);
            if (!inserted.rowCount) throw new ApiError(409, "You already have a pending suggestion. Check My Records.");
            return true;
        });
        res.status(created ? 201 : 200).json({ id });
    });

    router.get("/material-corrections", async (req, res) => {
        const page = integer(req.query.page, 1, 1, 100000);
        const size = 10;
        const actor = catalogAccess().userId;
        // The sender retains the original proposal and outcome while a record is back in review.
        // Only its owner receives the current materials for comparison.
        const { rows } = await pool.query(`SELECT s.id,s.record_title AS title,
            CASE WHEN r.user_id=$1 OR r.moderation_status='approved' THEN r.id END AS "recordId",
            s.original_materials AS original,s.proposed_materials AS proposed,s.citation,s.status,
            s.created_at AS "createdAt",s.decided_at AS "decidedAt",u.name AS proposer,
            r.user_id=$1 AS incoming,CASE WHEN r.user_id=$1 THEN r.materials END AS current
            FROM research_material_corrections s JOIN records r ON r.id=s.record_id
            JOIN users u ON u.id=s.proposer_id WHERE r.user_id=$1 OR s.proposer_id=$1
            ORDER BY (r.user_id=$1 AND s.status='pending') DESC,coalesce(s.decided_at,s.created_at) DESC,s.id
            LIMIT $2 OFFSET $3`, [actor, size + 1, (page - 1) * size]);
        res.json({ items: rows.slice(0, size), hasMore: rows.length > size });
    });

    router.post("/material-corrections/:id/decision", async (req, res) => {
        const actor = catalogAccess().userId;
        const id = uuid(req.params.id);
        const status = req.body?.status;
        if (status !== "accepted" && status !== "declined") throw new ApiError(400, "Choose Accept or Decline.");
        await transaction(pool, actor, async c => {
            const suggestion = (await c.query(`SELECT s.*,r.materials,u.name AS proposer FROM research_material_corrections s
                JOIN records r ON r.id=s.record_id JOIN users u ON u.id=s.proposer_id
                WHERE s.id=$1 AND r.user_id=$2 FOR UPDATE OF r,s`, [id, actor])).rows[0];
            if (!suggestion) throw new ApiError(404, "Suggestion unavailable.");
            if (suggestion.status === status) return;
            if (suggestion.status !== "pending") throw new ApiError(409, "This suggestion already has a decision.");
            if (status === "accepted") {
                if (suggestion.original_materials !== suggestion.materials)
                    throw new ApiError(409, "The materials changed. Review the current value before making a decision.");
                // The catalog's update triggers write the restorable snapshot and reopen editorial review.
                await c.query("UPDATE records SET materials=$1 WHERE id=$2", [suggestion.proposed_materials, suggestion.record_id]);
                await c.query(`INSERT INTO research_history(record_id,owner_id,actor_id,action,summary)
                    VALUES ($1,$2,$3,'correction',$4)`, [suggestion.record_id, actor, suggestion.proposer_id,
                    `Materials correction suggested by ${suggestion.proposer} and accepted by the record owner. Source: ${suggestion.citation}`]);
            }
            await c.query("UPDATE research_material_corrections SET status=$2,decided_at=now() WHERE id=$1", [id, status]);
        });
        res.json({ id, status });
    });
}
