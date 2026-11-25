DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM research_migrations WHERE version = 'mia_smk_sources_005') THEN
    ALTER TABLE research_discoveries
      DROP CONSTRAINT research_discoveries_source_provider_check,
      DROP CONSTRAINT research_discoveries_source_object_id_check,
      ADD CONSTRAINT research_discoveries_source_provider_check
        CHECK (source_provider IN ('met', 'cleveland', 'chicago', 'edh', 'mia', 'smk')),
      ADD CONSTRAINT research_discoveries_source_object_id_check
        CHECK (CASE source_provider
          WHEN 'smk' THEN length(source_object_id) <= 100
            AND source_object_id ~ '^[A-Za-z0-9]+([ ._/-][A-Za-z0-9]+)*$'
          WHEN 'edh' THEN source_object_id ~ '^HD[0-9]{6}$' AND source_object_id <> 'HD000000'
          ELSE source_object_id ~ '^[1-9][0-9]{0,9}$' END);
    INSERT INTO research_migrations(version) VALUES ('mia_smk_sources_005');
  END IF;
END $$;
