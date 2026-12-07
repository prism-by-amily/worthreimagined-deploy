-- Storage assignment is optional at receipt; retain all other stock safeguards.
BEGIN;
ALTER TABLE inventory_containers ALTER COLUMN storage_location_id DROP NOT NULL;
ALTER TABLE inventory_batches DROP CONSTRAINT batch_safety_and_costs;
ALTER TABLE inventory_batches ADD CONSTRAINT batch_safety_and_costs CHECK (
  (manufacturer_batch_number IS NOT NULL OR nullif(btrim(missing_batch_reason),'') IS NOT NULL)
  AND (date_type NOT IN ('UNKNOWN','NOT_APPLICABLE') OR (printed_expiry_date IS NULL AND nullif(btrim(missing_date_reason),'') IS NOT NULL))
  AND (date_type NOT IN ('USE_BY','BEST_BEFORE') OR printed_expiry_date IS NOT NULL OR nullif(btrim(missing_date_reason),'') IS NOT NULL)
  AND (accepted_quantity = 0 OR (packaging_condition = 'INTACT' AND date_type <> 'UNKNOWN'
    AND (date_type = 'NOT_APPLICABLE' OR printed_expiry_date IS NOT NULL)
    AND (date_type <> 'USE_BY' OR (printed_deadline_at IS NOT NULL AND printed_deadline_at > created_at))))
  AND ((purchase_price IS NULL AND unit_purchase_cost IS NULL AND total_purchase_cost IS NULL AND cost_basis IS NULL)
    OR (purchase_price IS NOT NULL AND unit_purchase_cost IS NOT NULL AND total_purchase_cost IS NOT NULL
      AND purchase_price >= 0 AND unit_purchase_cost >= 0 AND total_purchase_cost >= 0 AND cost_basis IS NOT NULL
      AND purchase_price <> 'NaN'::numeric AND unit_purchase_cost <> 'NaN'::numeric AND total_purchase_cost <> 'NaN'::numeric))
);
COMMIT;
