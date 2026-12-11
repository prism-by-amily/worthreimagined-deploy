-- CreateEnum
CREATE TYPE "ExpiryActionKind" AS ENUM ('USE_FIRST', 'REDISTRIBUTE', 'TRANSFER', 'PREPARE', 'FREEZE', 'REVIEW', 'DISPOSE');

-- CreateEnum
CREATE TYPE "ExpiryActionStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "expiry_action_plans" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,
    "kind" "ExpiryActionKind" NOT NULL,
    "status" "ExpiryActionStatus" NOT NULL DEFAULT 'PLANNED',
    "quantity" DECIMAL(20,6) NOT NULL,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "notes" VARCHAR(1000) NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "expiry_action_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expiry_action_events" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "request_key" VARCHAR(100) NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "revision" INTEGER NOT NULL,
    "kind" "ExpiryActionKind" NOT NULL,
    "status" "ExpiryActionStatus" NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "notes" VARCHAR(1000) NOT NULL,
    "recorded_by" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expiry_action_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "expiry_action_plans_batch_id_key" ON "expiry_action_plans"("batch_id");

-- CreateIndex
CREATE INDEX "expiry_action_plans_organisation_id_restaurant_location_id__idx" ON "expiry_action_plans"("organisation_id", "restaurant_location_id", "kind", "status", "due_at");

-- CreateIndex
CREATE UNIQUE INDEX "expiry_action_plans_id_organisation_id_restaurant_location__key" ON "expiry_action_plans"("id", "organisation_id", "restaurant_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "expiry_action_plans_batch_id_organisation_id_restaurant_loc_key" ON "expiry_action_plans"("batch_id", "organisation_id", "restaurant_location_id", "unit");

-- CreateIndex
CREATE UNIQUE INDEX "expiry_action_events_plan_id_revision_key" ON "expiry_action_events"("plan_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "expiry_action_events_organisation_id_restaurant_location_id_key" ON "expiry_action_events"("organisation_id", "restaurant_location_id", "request_key");

-- AddForeignKey
ALTER TABLE "expiry_action_plans" ADD CONSTRAINT "expiry_action_plans_batch_id_organisation_id_restaurant_lo_fkey" FOREIGN KEY ("batch_id", "organisation_id", "restaurant_location_id", "unit") REFERENCES "inventory_batches"("id", "organisation_id", "restaurant_location_id", "unit") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expiry_action_events" ADD CONSTRAINT "expiry_action_events_plan_id_organisation_id_restaurant_lo_fkey" FOREIGN KEY ("plan_id", "organisation_id", "restaurant_location_id") REFERENCES "expiry_action_plans"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expiry_action_plans" ADD CONSTRAINT "expiry_action_plan_values"
  CHECK (quantity > 0 AND quantity < 'Infinity'::numeric AND revision > 0 AND length(trim(notes)) BETWEEN 3 AND 1000);
ALTER TABLE "expiry_action_events" ADD CONSTRAINT "expiry_action_event_values"
  CHECK (quantity > 0 AND quantity < 'Infinity'::numeric AND revision > 0 AND length(trim(notes)) BETWEEN 3 AND 1000);

CREATE FUNCTION reject_expiry_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Expiry action history is append-only';
END;
$$;
CREATE TRIGGER expiry_action_events_append_only
  BEFORE UPDATE OR DELETE ON "expiry_action_events"
  FOR EACH ROW EXECUTE FUNCTION reject_expiry_event_change();

