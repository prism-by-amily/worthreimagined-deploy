-- CreateTable
CREATE TABLE "stock_receipts" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by" TEXT NOT NULL,
    "invoice_reference" VARCHAR(150),
    "notes" TEXT,
    "acceptance_summary" TEXT NOT NULL,

    CONSTRAINT "stock_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_batches" (
    "id" UUID NOT NULL,
    "internal_code" TEXT NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "receipt_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "manufacturer_batch_number" VARCHAR(150),
    "missing_batch_reason" TEXT,
    "tracking_mode" "TrackingMode" NOT NULL,
    "quantity_quality" "QuantityQuality" NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,
    "quantity_per_container" DECIMAL(20,6),
    "received_container_count" INTEGER,
    "accepted_container_count" INTEGER,
    "rejected_container_count" INTEGER,
    "quarantined_container_count" INTEGER,
    "received_quantity" DECIMAL(20,6) NOT NULL,
    "accepted_quantity" DECIMAL(20,6) NOT NULL,
    "rejected_quantity" DECIMAL(20,6) NOT NULL,
    "quarantined_quantity" DECIMAL(20,6) NOT NULL,
    "bulk_available_quantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "bulk_quarantined_quantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "date_type" "DateType" NOT NULL,
    "printed_expiry_date" DATE,
    "missing_date_reason" TEXT,
    "printed_deadline_at" TIMESTAMPTZ(3),
    "storage_location_id" UUID,
    "quarantine_storage_location_id" UUID,
    "packaging_condition" TEXT NOT NULL,
    "delivery_temperature" DECIMAL(6,2),
    "disposition_reason" TEXT,
    "quality_review_note" TEXT,
    "verification_flags" JSONB NOT NULL,
    "product_snapshot" JSONB NOT NULL,
    "cost_basis" "CostBasis",
    "purchase_price" DECIMAL(20,6),
    "unit_purchase_cost" DECIMAL(20,6),
    "total_purchase_cost" DECIMAL(20,6),
    "currency" CHAR(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_containers" (
    "id" UUID NOT NULL,
    "serial" TEXT NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "storage_location_id" UUID NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,
    "initial_quantity" DECIMAL(20,6) NOT NULL,
    "remaining_quantity" DECIMAL(20,6) NOT NULL,
    "disposition" "Disposition" NOT NULL,
    "state" "ContainerState" NOT NULL DEFAULT 'SEALED',
    "opened_at" TIMESTAMPTZ(3),
    "consumed_at" TIMESTAMPTZ(3),
    "discarded_at" TIMESTAMPTZ(3),
    "after_opening_deadline_at" TIMESTAMPTZ(3),
    "effective_deadline_at" TIMESTAMPTZ(3),

    CONSTRAINT "inventory_containers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "container_id" UUID,
    "quantity" DECIMAL(20,6) NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,
    "from_bucket" "StockBucket" NOT NULL,
    "to_bucket" "StockBucket" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by" TEXT NOT NULL,
    "reason" TEXT,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_registration_requests" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "recorded_by" TEXT NOT NULL,
    "receipt_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_registration_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_receipts_organisation_id_restaurant_location_id_recei_idx" ON "stock_receipts"("organisation_id", "restaurant_location_id", "received_at");

-- CreateIndex
CREATE INDEX "stock_receipts_organisation_id_supplier_id_invoice_referenc_idx" ON "stock_receipts"("organisation_id", "supplier_id", "invoice_reference");

-- CreateIndex
CREATE UNIQUE INDEX "stock_receipts_id_organisation_id_restaurant_location_id_key" ON "stock_receipts"("id", "organisation_id", "restaurant_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_batches_internal_code_key" ON "inventory_batches"("internal_code");

-- CreateIndex
CREATE INDEX "batch_location_product_idx" ON "inventory_batches"("organisation_id", "restaurant_location_id", "product_id");

-- CreateIndex
CREATE INDEX "batch_location_deadline_idx" ON "inventory_batches"("organisation_id", "restaurant_location_id", "printed_deadline_at");

-- CreateIndex
CREATE UNIQUE INDEX "batch_scope_key" ON "inventory_batches"("id", "organisation_id", "restaurant_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "batch_scope_unit_key" ON "inventory_batches"("id", "organisation_id", "restaurant_location_id", "unit");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_containers_serial_key" ON "inventory_containers"("serial");

-- CreateIndex
CREATE INDEX "inventory_containers_organisation_id_restaurant_location_id_idx" ON "inventory_containers"("organisation_id", "restaurant_location_id", "disposition", "effective_deadline_at");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_containers_id_batch_id_organisation_id_restaurant_key" ON "inventory_containers"("id", "batch_id", "organisation_id", "restaurant_location_id", "unit");

-- CreateIndex
CREATE INDEX "stock_movements_organisation_id_restaurant_location_id_batc_idx" ON "stock_movements"("organisation_id", "restaurant_location_id", "batch_id", "occurred_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_registration_requests_receipt_id_key" ON "stock_registration_requests"("receipt_id");

-- CreateIndex
CREATE UNIQUE INDEX "registration_receipt_scope_key" ON "stock_registration_requests"("receipt_id", "organisation_id", "restaurant_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_registration_requests_organisation_id_restaurant_loca_key" ON "stock_registration_requests"("organisation_id", "restaurant_location_id", "key");

-- AddForeignKey
ALTER TABLE "stock_receipts" ADD CONSTRAINT "stock_receipts_restaurant_location_id_organisation_id_fkey" FOREIGN KEY ("restaurant_location_id", "organisation_id") REFERENCES "restaurant_locations"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_receipts" ADD CONSTRAINT "stock_receipts_supplier_id_organisation_id_fkey" FOREIGN KEY ("supplier_id", "organisation_id") REFERENCES "suppliers"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_receipt_id_organisation_id_restaurant_lo_fkey" FOREIGN KEY ("receipt_id", "organisation_id", "restaurant_location_id") REFERENCES "stock_receipts"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_product_id_organisation_id_fkey" FOREIGN KEY ("product_id", "organisation_id") REFERENCES "products"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_storage_location_id_organisation_id_rest_fkey" FOREIGN KEY ("storage_location_id", "organisation_id", "restaurant_location_id") REFERENCES "storage_locations"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_quarantine_storage_location_id_organisat_fkey" FOREIGN KEY ("quarantine_storage_location_id", "organisation_id", "restaurant_location_id") REFERENCES "storage_locations"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_containers" ADD CONSTRAINT "inventory_containers_batch_id_organisation_id_restaurant_l_fkey" FOREIGN KEY ("batch_id", "organisation_id", "restaurant_location_id", "unit") REFERENCES "inventory_batches"("id", "organisation_id", "restaurant_location_id", "unit") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_containers" ADD CONSTRAINT "inventory_containers_storage_location_id_organisation_id_r_fkey" FOREIGN KEY ("storage_location_id", "organisation_id", "restaurant_location_id") REFERENCES "storage_locations"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_batch_id_organisation_id_restaurant_locati_fkey" FOREIGN KEY ("batch_id", "organisation_id", "restaurant_location_id", "unit") REFERENCES "inventory_batches"("id", "organisation_id", "restaurant_location_id", "unit") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_container_id_batch_id_organisation_id_rest_fkey" FOREIGN KEY ("container_id", "batch_id", "organisation_id", "restaurant_location_id", "unit") REFERENCES "inventory_containers"("id", "batch_id", "organisation_id", "restaurant_location_id", "unit") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_registration_requests" ADD CONSTRAINT "stock_registration_requests_receipt_id_organisation_id_res_fkey" FOREIGN KEY ("receipt_id", "organisation_id", "restaurant_location_id") REFERENCES "stock_receipts"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;

