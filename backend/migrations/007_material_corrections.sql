CREATE TABLE IF NOT EXISTS research_material_corrections (
    id uuid PRIMARY KEY,
    record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    proposer_id text NOT NULL REFERENCES users(id),
    record_title text NOT NULL,
    original_materials text,
    proposed_materials text NOT NULL CHECK (length(trim(proposed_materials)) BETWEEN 1 AND 1000),
    citation text NOT NULL CHECK (length(trim(citation)) BETWEEN 1 AND 1000),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
    created_at timestamptz NOT NULL DEFAULT now(),
    decided_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS research_material_corrections_pending
    ON research_material_corrections (record_id, proposer_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS research_material_corrections_sent ON research_material_corrections (proposer_id);
INSERT INTO research_migrations(version) VALUES ('material_corrections_007') ON CONFLICT DO NOTHING;
