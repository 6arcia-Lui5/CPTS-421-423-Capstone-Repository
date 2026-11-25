-- Preserve existing identities while allowing explicitly supported source formats.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM research_migrations WHERE version = 'collection_sources_004') THEN
    ALTER TABLE research_discoveries
      DROP CONSTRAINT research_discoveries_source_provider_check,
      DROP CONSTRAINT research_discoveries_source_object_id_check,
      ADD CONSTRAINT research_discoveries_source_provider_check
        CHECK (source_provider IN ('met', 'cleveland', 'chicago', 'edh')),
      ADD CONSTRAINT research_discoveries_source_object_id_check
        CHECK (CASE WHEN source_provider = 'edh'
          THEN source_object_id ~ '^HD[0-9]{6}$' AND source_object_id <> 'HD000000'
          ELSE source_object_id ~ '^[1-9][0-9]{0,9}$' END);
    INSERT INTO research_migrations(version) VALUES ('collection_sources_004');
  END IF;
END $$;
