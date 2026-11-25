DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM research_migrations WHERE version = 'isicily_source_006') THEN
    ALTER TABLE research_discoveries
      DROP CONSTRAINT research_discoveries_source_provider_check,
      DROP CONSTRAINT research_discoveries_source_object_id_check,
      ADD CONSTRAINT research_discoveries_source_provider_check
        CHECK (source_provider IN ('met', 'cleveland', 'chicago', 'edh', 'mia', 'smk', 'isicily')),
      ADD CONSTRAINT research_discoveries_source_object_id_check
        CHECK (CASE source_provider
          WHEN 'isicily' THEN source_object_id ~ '^ISic[0-9]{6}$' AND source_object_id <> 'ISic000000'
          WHEN 'smk' THEN length(source_object_id) <= 100
            AND source_object_id ~ '^[A-Za-z0-9]+([ ._/-][A-Za-z0-9]+)*$'
          WHEN 'edh' THEN source_object_id ~ '^HD[0-9]{6}$' AND source_object_id <> 'HD000000'
          ELSE source_object_id ~ '^[1-9][0-9]{0,9}$' END);
    INSERT INTO research_migrations(version) VALUES ('isicily_source_006');
  END IF;
END $$;
