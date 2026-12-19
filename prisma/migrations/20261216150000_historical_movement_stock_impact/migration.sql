-- A late record of an event already covered by a verified physical count must
-- not deplete/restore today's stock a second time. Its audit amounts stay intact.
ALTER TABLE stock_movements ADD COLUMN affects_stock BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE stock_movements DROP CONSTRAINT movement_balance_snapshots;
ALTER TABLE stock_movements ADD CONSTRAINT movement_balance_snapshots CHECK (
  (previous_stock_quantity IS NULL AND updated_stock_quantity IS NULL) OR
  (previous_stock_quantity >= 0 AND updated_stock_quantity >= 0
    AND previous_stock_quantity <> 'NaN'::numeric AND updated_stock_quantity <> 'NaN'::numeric
    AND updated_stock_quantity = previous_stock_quantity
      + CASE WHEN affects_stock AND to_bucket IN ('AVAILABLE','QUARANTINED') THEN quantity ELSE 0 END
      - CASE WHEN affects_stock AND from_bucket IN ('AVAILABLE','QUARANTINED') THEN quantity ELSE 0 END)
);
