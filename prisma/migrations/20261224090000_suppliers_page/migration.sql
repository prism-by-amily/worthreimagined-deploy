-- Suppliers page. Managers can now edit and archive suppliers, and record what
-- a supplier says has changed. Existing suppliers and deliveries are unchanged.

-- Rejects an edit made from a page that is out of date.
ALTER TABLE "suppliers"
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1,
  ADD CONSTRAINT "supplier_revision" CHECK (revision > 0);

-- What a supplier reported. Each product named goes on allergen hold, and the
-- report keeps a link to the hold it caused.
CREATE TABLE "supplier_change_reports" (
  "id" UUID NOT NULL,
  "organisation_id" UUID NOT NULL,
  "restaurant_location_id" UUID NOT NULL,
  "supplier_id" UUID NOT NULL,
  "details" VARCHAR(800) NOT NULL,
  "request_key" UUID NOT NULL,
  "payload_hash" CHAR(64) NOT NULL,
  "recorded_by" TEXT NOT NULL,
  "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "supplier_change_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplier_change_reports_supplier_id_organisation_id_fkey" FOREIGN KEY ("supplier_id", "organisation_id") REFERENCES "suppliers"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplier_change_reports_location_fkey" FOREIGN KEY ("restaurant_location_id", "organisation_id") REFERENCES "restaurant_locations"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplier_change_report_details" CHECK (length(btrim(details)) >= 3)
);
CREATE UNIQUE INDEX "supplier_change_reports_id_organisation_id_key" ON "supplier_change_reports"("id", "organisation_id");
CREATE UNIQUE INDEX "supplier_change_reports_organisation_id_request_key_key" ON "supplier_change_reports"("organisation_id", "request_key");
CREATE INDEX "supplier_change_reports_supplier_idx" ON "supplier_change_reports"("organisation_id", "supplier_id", "recorded_at" DESC);

CREATE TABLE "supplier_change_report_products" (
  "report_id" UUID NOT NULL,
  "organisation_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "check_id" UUID NOT NULL,
  CONSTRAINT "supplier_change_report_products_pkey" PRIMARY KEY ("report_id", "product_id"),
  CONSTRAINT "supplier_change_report_products_report_fkey" FOREIGN KEY ("report_id", "organisation_id") REFERENCES "supplier_change_reports"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplier_change_report_products_check_fkey" FOREIGN KEY ("check_id", "product_id", "organisation_id") REFERENCES "product_allergen_checks"("id", "product_id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE FUNCTION reject_supplier_report_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Supplier change reports are append-only';
END;
$$;
CREATE TRIGGER supplier_change_reports_append_only
  BEFORE UPDATE OR DELETE ON "supplier_change_reports"
  FOR EACH ROW EXECUTE FUNCTION reject_supplier_report_change();
CREATE TRIGGER supplier_change_report_products_append_only
  BEFORE UPDATE OR DELETE ON "supplier_change_report_products"
  FOR EACH ROW EXECUTE FUNCTION reject_supplier_report_change();
