-- CreateEnum
CREATE TYPE "StockTransactionType" AS ENUM ('PURCHASE_RECEIPT', 'CONSUMPTION', 'WASTAGE', 'DONATION', 'SALE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'EXPIRY', 'STOCK_RECONCILIATION');

-- CreateEnum
CREATE TYPE "ReconciliationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ConsumptionQuality" AS ENUM ('BASELINE', 'ESTIMATED', 'NEEDS_REVIEW');

-- AlterTable
ALTER TABLE "inventory_batches" ADD COLUMN     "stock_revision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "compensates_movement_id" UUID,
ADD COLUMN     "payload_hash" CHAR(64),
ADD COLUMN     "previous_stock_quantity" DECIMAL(20,6),
ADD COLUMN     "reference_id" VARCHAR(150),
ADD COLUMN     "request_key" VARCHAR(100),
ADD COLUMN     "transaction_type" "StockTransactionType" NOT NULL DEFAULT 'PURCHASE_RECEIPT',
ADD COLUMN     "updated_stock_quantity" DECIMAL(20,6);

-- CreateTable
CREATE TABLE "stock_reconciliations" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "status" "ReconciliationStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "request_key" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "product_ids" UUID[],
    "notes" VARCHAR(1000) NOT NULL DEFAULT '',
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "submitted_by" TEXT,
    "submitted_at" TIMESTAMPTZ(3),
    "approved_by" TEXT,
    "approved_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_reconciliation_items" (
    "id" UUID NOT NULL,
    "reconciliation_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "container_id" UUID,
    "bucket" "StockBucket" NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,
    "expected_quantity" DECIMAL(20,6) NOT NULL,
    "actual_quantity" DECIMAL(20,6),
    "stock_revision" INTEGER NOT NULL,
    "effective_deadline_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_reconciliation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consumption_observations" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "reconciliation_id" UUID NOT NULL,
    "opening_reconciliation_id" UUID,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "opening_quantity" DECIMAL(20,6),
    "closing_quantity" DECIMAL(20,6) NOT NULL,
    "incoming_quantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "non_consumption_quantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "wastage_quantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "directly_recorded_quantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "estimated_consumption_quantity" DECIMAL(20,6),
    "total_consumption_quantity" DECIMAL(20,6),
    "unit" "MeasurementUnit" NOT NULL,
    "duration_seconds" INTEGER NOT NULL,
    "average_daily_consumption" DECIMAL(20,6),
    "day_of_week" INTEGER,
    "calculation_method" TEXT NOT NULL DEFAULT 'PHYSICAL_BALANCE_V1',
    "data_quality" "ConsumptionQuality" NOT NULL,
    "quality_flags" TEXT[],
    "stockout" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "consumption_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingredient_check_policies" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "frequency_hours" INTEGER NOT NULL DEFAULT 24,
    "updated_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ingredient_check_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_reconciliation_events" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "reconciliation_id" UUID NOT NULL,
    "request_key" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "revision" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "recorded_by" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "detail" JSONB NOT NULL,

    CONSTRAINT "stock_reconciliation_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_reconciliations_organisation_id_restaurant_location_i_idx" ON "stock_reconciliations"("organisation_id", "restaurant_location_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_reconciliations_id_organisation_id_restaurant_locatio_key" ON "stock_reconciliations"("id", "organisation_id", "restaurant_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_reconciliations_organisation_id_restaurant_location_i_key" ON "stock_reconciliations"("organisation_id", "restaurant_location_id", "request_key");

-- CreateIndex
CREATE INDEX "stock_reconciliation_items_reconciliation_id_batch_id_idx" ON "stock_reconciliation_items"("reconciliation_id", "batch_id");

-- CreateIndex
CREATE INDEX "consumption_observations_organisation_id_restaurant_locatio_idx" ON "consumption_observations"("organisation_id", "restaurant_location_id", "product_id", "end_at");

-- CreateIndex
CREATE UNIQUE INDEX "consumption_observations_reconciliation_id_product_id_unit_key" ON "consumption_observations"("reconciliation_id", "product_id", "unit");

-- CreateIndex
CREATE UNIQUE INDEX "ingredient_check_policies_organisation_id_restaurant_locati_key" ON "ingredient_check_policies"("organisation_id", "restaurant_location_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_reconciliation_events_organisation_id_restaurant_loca_key" ON "stock_reconciliation_events"("organisation_id", "restaurant_location_id", "request_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_reconciliation_events_reconciliation_id_revision_key" ON "stock_reconciliation_events"("reconciliation_id", "revision");

-- CreateIndex
CREATE INDEX "stock_movements_organisation_id_restaurant_location_id_tran_idx" ON "stock_movements"("organisation_id", "restaurant_location_id", "transaction_type", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "movement_request_key" ON "stock_movements"("organisation_id", "restaurant_location_id", "request_key");

-- AddForeignKey
ALTER TABLE "stock_reconciliations" ADD CONSTRAINT "stock_reconciliations_restaurant_location_id_organisation__fkey" FOREIGN KEY ("restaurant_location_id", "organisation_id") REFERENCES "restaurant_locations"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_reconciliation_items" ADD CONSTRAINT "stock_reconciliation_items_reconciliation_id_organisation__fkey" FOREIGN KEY ("reconciliation_id", "organisation_id", "restaurant_location_id") REFERENCES "stock_reconciliations"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_reconciliation_items" ADD CONSTRAINT "stock_reconciliation_items_batch_id_organisation_id_restau_fkey" FOREIGN KEY ("batch_id", "organisation_id", "restaurant_location_id", "unit") REFERENCES "inventory_batches"("id", "organisation_id", "restaurant_location_id", "unit") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consumption_observations" ADD CONSTRAINT "consumption_observations_product_id_organisation_id_fkey" FOREIGN KEY ("product_id", "organisation_id") REFERENCES "products"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consumption_observations" ADD CONSTRAINT "consumption_observations_reconciliation_id_organisation_id_fkey" FOREIGN KEY ("reconciliation_id", "organisation_id", "restaurant_location_id") REFERENCES "stock_reconciliations"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient_check_policies" ADD CONSTRAINT "ingredient_check_policies_restaurant_location_id_organisat_fkey" FOREIGN KEY ("restaurant_location_id", "organisation_id") REFERENCES "restaurant_locations"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient_check_policies" ADD CONSTRAINT "ingredient_check_policies_product_id_organisation_id_fkey" FOREIGN KEY ("product_id", "organisation_id") REFERENCES "products"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_reconciliation_events" ADD CONSTRAINT "stock_reconciliation_events_reconciliation_id_organisation_fkey" FOREIGN KEY ("reconciliation_id", "organisation_id", "restaurant_location_id") REFERENCES "stock_reconciliations"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Legacy receipt rows remain untouched and keep NULL balance snapshots. Their
-- ingredient is resolved through the existing scoped batch FK. No invented counts.
ALTER TABLE stock_movements ADD CONSTRAINT movement_balance_snapshots CHECK (
  (previous_stock_quantity IS NULL AND updated_stock_quantity IS NULL) OR
  (previous_stock_quantity >= 0 AND updated_stock_quantity >= 0
    AND previous_stock_quantity <> 'NaN'::numeric AND updated_stock_quantity <> 'NaN'::numeric
    AND updated_stock_quantity = previous_stock_quantity
      + CASE WHEN to_bucket IN ('AVAILABLE','QUARANTINED') THEN quantity ELSE 0 END
      - CASE WHEN from_bucket IN ('AVAILABLE','QUARANTINED') THEN quantity ELSE 0 END)
);
ALTER TABLE stock_reconciliation_items ADD CONSTRAINT count_quantities CHECK (
  bucket IN ('AVAILABLE','QUARANTINED') AND stock_revision >= 0
  AND expected_quantity >= 0 AND expected_quantity <> 'NaN'::numeric
  AND (actual_quantity IS NULL OR (actual_quantity >= 0 AND actual_quantity <> 'NaN'::numeric))
  AND (unit <> 'EACH' OR (expected_quantity = trunc(expected_quantity) AND (actual_quantity IS NULL OR actual_quantity = trunc(actual_quantity))))
);
CREATE UNIQUE INDEX reconciliation_bulk_item_key ON stock_reconciliation_items(reconciliation_id,batch_id,bucket) WHERE container_id IS NULL;
CREATE UNIQUE INDEX reconciliation_container_item_key ON stock_reconciliation_items(reconciliation_id,container_id) WHERE container_id IS NOT NULL;
ALTER TABLE stock_reconciliation_items ADD CONSTRAINT count_container_scope_fk FOREIGN KEY
  (container_id,batch_id,organisation_id,restaurant_location_id,unit)
  REFERENCES inventory_containers(id,batch_id,organisation_id,restaurant_location_id,unit) ON DELETE RESTRICT;
CREATE UNIQUE INDEX movement_compensation_scope_key ON stock_movements(id,batch_id,organisation_id,restaurant_location_id,unit);
CREATE UNIQUE INDEX movement_compensation_once_key ON stock_movements(compensates_movement_id) WHERE compensates_movement_id IS NOT NULL;
ALTER TABLE stock_movements ADD CONSTRAINT movement_compensation_scope_fk FOREIGN KEY
  (compensates_movement_id,batch_id,organisation_id,restaurant_location_id,unit)
  REFERENCES stock_movements(id,batch_id,organisation_id,restaurant_location_id,unit) ON DELETE RESTRICT;
ALTER TABLE ingredient_check_policies ADD CONSTRAINT check_frequency_range CHECK (frequency_hours BETWEEN 1 AND 8760);
ALTER TABLE consumption_observations ADD CONSTRAINT observation_period CHECK (
  end_at >= start_at AND duration_seconds >= 0
  AND (day_of_week IS NULL OR day_of_week BETWEEN 1 AND 7)
  AND closing_quantity >= 0 AND closing_quantity <> 'NaN'::numeric
  AND (data_quality <> 'BASELINE' OR (total_consumption_quantity IS NULL AND estimated_consumption_quantity IS NULL AND duration_seconds = 0))
);
ALTER TABLE consumption_observations ADD CONSTRAINT opening_reconciliation_scope_fk FOREIGN KEY
  (opening_reconciliation_id,organisation_id,restaurant_location_id)
  REFERENCES stock_reconciliations(id,organisation_id,restaurant_location_id) ON DELETE RESTRICT;
CREATE TRIGGER reconciliation_events_append_only BEFORE UPDATE OR DELETE ON stock_reconciliation_events
FOR EACH ROW EXECUTE FUNCTION worth_immutable_movements();

CREATE FUNCTION worth_guard_stock_counts() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_status "ReconciliationStatus";
BEGIN
  SELECT status INTO current_status FROM stock_reconciliations WHERE id = OLD.reconciliation_id;
  IF current_status <> 'DRAFT' OR TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Submitted stock counts are immutable' USING ERRCODE = '23514';
  END IF;
  IF (to_jsonb(NEW) - 'actual_quantity') IS DISTINCT FROM (to_jsonb(OLD) - 'actual_quantity') THEN
    RAISE EXCEPTION 'Stock count identity and snapshot are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stock_counts_guard BEFORE UPDATE OR DELETE ON stock_reconciliation_items
FOR EACH ROW EXECUTE FUNCTION worth_guard_stock_counts();
CREATE FUNCTION worth_guard_approved_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status IN ('APPROVED','CANCELLED') THEN
    RAISE EXCEPTION 'Closed stock checks are immutable; create a new stock check' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER approved_check_guard BEFORE UPDATE OR DELETE ON stock_reconciliations
FOR EACH ROW EXECUTE FUNCTION worth_guard_approved_check();
CREATE FUNCTION worth_guard_observation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.data_quality <> 'NEEDS_REVIEW' OR
    (to_jsonb(NEW) - ARRAY['data_quality','quality_flags','updated_at']) IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY['data_quality','quality_flags','updated_at']) THEN
    RAISE EXCEPTION 'Consumption calculations are immutable; flag for review instead' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER observation_guard BEFORE UPDATE OR DELETE ON consumption_observations
FOR EACH ROW EXECUTE FUNCTION worth_guard_observation();
CREATE FUNCTION worth_stock_movement_recorded() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.previous_stock_quantity IS NULL OR NEW.updated_stock_quantity IS NULL OR NEW.reference_id IS NULL THEN
    RAISE EXCEPTION 'New movements require balance snapshots and a reference' USING ERRCODE = '23514';
  END IF;
  UPDATE inventory_batches SET stock_revision = stock_revision + 1 WHERE id = NEW.batch_id;
  IF NEW.transaction_type <> 'STOCK_RECONCILIATION' THEN
    UPDATE consumption_observations o SET data_quality = 'NEEDS_REVIEW',
      quality_flags = CASE WHEN 'LATE_MOVEMENT' = ANY(o.quality_flags) THEN o.quality_flags ELSE array_append(o.quality_flags,'LATE_MOVEMENT') END,
      updated_at = CURRENT_TIMESTAMP
    FROM inventory_batches b
    WHERE b.id = NEW.batch_id AND o.product_id = b.product_id AND o.organisation_id = NEW.organisation_id
      AND o.restaurant_location_id = NEW.restaurant_location_id
      AND o.start_at < NEW.occurred_at AND o.end_at >= NEW.occurred_at;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER movement_recorded AFTER INSERT ON stock_movements
FOR EACH ROW EXECUTE FUNCTION worth_stock_movement_recorded();
