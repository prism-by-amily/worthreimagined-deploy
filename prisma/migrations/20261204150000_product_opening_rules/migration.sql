ALTER TABLE products
  ADD COLUMN after_opening_storage_type "StorageType",
  ADD COLUMN after_opening_storage_instructions TEXT,
  ADD COLUMN opening_rule_evidence TEXT,
  ADD COLUMN opening_rule_verified_by TEXT,
  ADD COLUMN opening_rule_verified_at TIMESTAMPTZ(3);

-- Preserve existing recorded evidence, but do not infer storage after opening.
-- Old verified catalogue rules need review against the now-complete rule.
-- Immutable product snapshots on existing delivery batches remain unchanged.
UPDATE products SET opening_rule_evidence = safety_evidence
  WHERE manufacturer_opening_instructions IS NOT NULL OR opening_life_hours IS NOT NULL;
UPDATE products SET opening_rule_verification = 'UNVERIFIED'
  WHERE opening_rule_verification = 'VERIFIED';

ALTER TABLE products ADD CONSTRAINT product_verified_opening_rule CHECK (
  opening_rule_verification <> 'VERIFIED' OR (
    nullif(btrim(manufacturer_opening_instructions), '') IS NOT NULL
    AND opening_life_hours IS NOT NULL AND opening_life_hours > 0 AND opening_life_hours < 1000000000
    AND after_opening_storage_type IS NOT NULL
    AND nullif(btrim(opening_rule_evidence), '') IS NOT NULL
    AND opening_rule_verified_at IS NOT NULL
    AND nullif(btrim(opening_rule_verified_by), '') IS NOT NULL
  )
);
