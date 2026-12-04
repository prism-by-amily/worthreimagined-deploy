-- Application checks are repeated at the database boundary.
ALTER TABLE products ADD CONSTRAINT product_quantities CHECK (
  (quantity_per_container IS NULL OR (quantity_per_container > 0 AND quantity_per_container <> 'NaN'::numeric))
  AND (minimum_stock_level IS NULL OR (minimum_stock_level >= 0 AND minimum_stock_level <> 'NaN'::numeric))
  AND (opening_life_hours IS NULL OR (opening_life_hours > 0 AND opening_life_hours <> 'NaN'::numeric))
  AND (minimum_delivery_temperature IS NULL OR minimum_delivery_temperature <> 'NaN'::numeric)
  AND (maximum_delivery_temperature IS NULL OR maximum_delivery_temperature <> 'NaN'::numeric)
  AND (minimum_delivery_temperature IS NULL OR maximum_delivery_temperature IS NULL OR minimum_delivery_temperature <= maximum_delivery_temperature)
  AND (tracking_mode <> 'PACKAGED' OR quantity_per_container IS NOT NULL)
  AND (tracking_mode <> 'BULK' OR quantity_per_container IS NULL)
);
ALTER TABLE inventory_batches ADD CONSTRAINT batch_quantity_balance CHECK (
  received_quantity > 0 AND received_quantity <> 'NaN'::numeric
  AND accepted_quantity >= 0 AND rejected_quantity >= 0 AND quarantined_quantity >= 0
  AND accepted_quantity <> 'NaN'::numeric AND rejected_quantity <> 'NaN'::numeric AND quarantined_quantity <> 'NaN'::numeric
  AND received_quantity = accepted_quantity + rejected_quantity + quarantined_quantity
  AND bulk_available_quantity >= 0 AND bulk_available_quantity <> 'NaN'::numeric
  AND bulk_quarantined_quantity >= 0 AND bulk_quarantined_quantity <> 'NaN'::numeric
  AND unit IN ('G','ML','EACH')
  AND (unit <> 'EACH' OR received_quantity = trunc(received_quantity))
  AND ((tracking_mode = 'PACKAGED' AND quantity_per_container > 0 AND quantity_per_container <> 'NaN'::numeric
    AND received_container_count IS NOT NULL AND accepted_container_count IS NOT NULL AND rejected_container_count IS NOT NULL AND quarantined_container_count IS NOT NULL
    AND received_container_count > 0 AND accepted_container_count >= 0 AND rejected_container_count >= 0 AND quarantined_container_count >= 0
    AND received_container_count = accepted_container_count + rejected_container_count + quarantined_container_count
    AND received_quantity = received_container_count * quantity_per_container
    AND accepted_quantity = accepted_container_count * quantity_per_container
    AND rejected_quantity = rejected_container_count * quantity_per_container
    AND quarantined_quantity = quarantined_container_count * quantity_per_container
    AND bulk_available_quantity = 0 AND bulk_quarantined_quantity = 0)
  OR (tracking_mode = 'BULK' AND quantity_per_container IS NULL AND received_container_count IS NULL
    AND accepted_container_count IS NULL AND rejected_container_count IS NULL AND quarantined_container_count IS NULL))
);
ALTER TABLE inventory_batches ADD CONSTRAINT batch_safety_and_costs CHECK (
  (manufacturer_batch_number IS NOT NULL OR nullif(btrim(missing_batch_reason),'') IS NOT NULL)
  AND (date_type NOT IN ('UNKNOWN','NOT_APPLICABLE') OR (printed_expiry_date IS NULL AND nullif(btrim(missing_date_reason),'') IS NOT NULL))
  AND (date_type NOT IN ('USE_BY','BEST_BEFORE') OR printed_expiry_date IS NOT NULL OR nullif(btrim(missing_date_reason),'') IS NOT NULL)
  AND (accepted_quantity = 0 OR (packaging_condition = 'INTACT' AND date_type <> 'UNKNOWN'
    AND (date_type = 'NOT_APPLICABLE' OR printed_expiry_date IS NOT NULL)
    AND (date_type <> 'USE_BY' OR (printed_deadline_at IS NOT NULL AND printed_deadline_at > created_at))))
  AND (accepted_quantity = 0 OR storage_location_id IS NOT NULL)
  AND (quarantined_quantity = 0 OR quarantine_storage_location_id IS NOT NULL)
  AND ((purchase_price IS NULL AND unit_purchase_cost IS NULL AND total_purchase_cost IS NULL AND cost_basis IS NULL)
    OR (purchase_price IS NOT NULL AND unit_purchase_cost IS NOT NULL AND total_purchase_cost IS NOT NULL
      AND purchase_price >= 0 AND unit_purchase_cost >= 0 AND total_purchase_cost >= 0 AND cost_basis IS NOT NULL
      AND purchase_price <> 'NaN'::numeric AND unit_purchase_cost <> 'NaN'::numeric AND total_purchase_cost <> 'NaN'::numeric))
);
ALTER TABLE inventory_containers ADD CONSTRAINT container_quantities CHECK (
  initial_quantity > 0 AND initial_quantity <> 'NaN'::numeric
  AND remaining_quantity >= 0 AND remaining_quantity <= initial_quantity AND remaining_quantity <> 'NaN'::numeric
  AND disposition <> 'REJECTED'
  AND (unit <> 'EACH' OR (initial_quantity = trunc(initial_quantity) AND remaining_quantity = trunc(remaining_quantity)))
);
ALTER TABLE stock_movements ADD CONSTRAINT movement_quantity CHECK (
  quantity > 0 AND quantity <> 'NaN'::numeric AND from_bucket <> to_bucket
  AND (unit <> 'EACH' OR quantity = trunc(quantity))
);
CREATE FUNCTION worth_immutable_movements() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Stock movements are append-only; record a compensating event' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER stock_movements_append_only BEFORE UPDATE OR DELETE ON stock_movements
FOR EACH ROW EXECUTE FUNCTION worth_immutable_movements();

-- Deferred validation runs after all registration rows have been inserted.
CREATE FUNCTION worth_validate_registered_batch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  accepted_containers integer;
  quarantined_containers integer;
  accepted_movements numeric;
  quarantined_movements numeric;
  rejected_movements numeric;
BEGIN
  IF NEW.tracking_mode = 'PACKAGED' THEN
    SELECT count(*) FILTER (WHERE disposition = 'ACCEPTED'), count(*) FILTER (WHERE disposition = 'QUARANTINED')
      INTO accepted_containers, quarantined_containers FROM inventory_containers WHERE batch_id = NEW.id;
    IF accepted_containers <> NEW.accepted_container_count OR quarantined_containers <> NEW.quarantined_container_count THEN
      RAISE EXCEPTION 'Container counts do not reconcile with receipt' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM inventory_containers WHERE batch_id = NEW.id AND initial_quantity <> NEW.quantity_per_container) THEN
      RAISE EXCEPTION 'Container capacity does not match batch' USING ERRCODE = '23514';
    END IF;
  END IF;
  SELECT coalesce(sum(quantity) FILTER (WHERE to_bucket = 'AVAILABLE'),0),
    coalesce(sum(quantity) FILTER (WHERE to_bucket = 'QUARANTINED'),0),
    coalesce(sum(quantity) FILTER (WHERE to_bucket = 'REJECTED'),0)
    INTO accepted_movements, quarantined_movements, rejected_movements
    FROM stock_movements WHERE batch_id = NEW.id AND from_bucket = 'EXTERNAL';
  IF accepted_movements <> NEW.accepted_quantity OR quarantined_movements <> NEW.quarantined_quantity OR rejected_movements <> NEW.rejected_quantity THEN
    RAISE EXCEPTION 'Receipt movements do not reconcile with batch' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE CONSTRAINT TRIGGER registered_batch_integrity AFTER INSERT ON inventory_batches
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION worth_validate_registered_batch();
