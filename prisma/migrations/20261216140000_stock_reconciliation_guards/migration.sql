-- Enforce closed count snapshots at the database boundary, including inserts.
CREATE OR REPLACE FUNCTION worth_guard_stock_counts() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_status "ReconciliationStatus";
BEGIN
  SELECT status INTO current_status FROM stock_reconciliations
    WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW.reconciliation_id ELSE OLD.reconciliation_id END;
  IF current_status <> 'DRAFT' OR TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Submitted stock counts are immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND
    (to_jsonb(NEW) - 'actual_quantity') IS DISTINCT FROM (to_jsonb(OLD) - 'actual_quantity') THEN
    RAISE EXCEPTION 'Stock count identity and snapshot are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER stock_counts_guard ON stock_reconciliation_items;
CREATE TRIGGER stock_counts_guard BEFORE INSERT OR UPDATE OR DELETE ON stock_reconciliation_items
FOR EACH ROW EXECUTE FUNCTION worth_guard_stock_counts();

CREATE OR REPLACE FUNCTION worth_guard_approved_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status IN ('APPROVED','CANCELLED') THEN
    RAISE EXCEPTION 'Closed stock checks are immutable; create a new stock check' USING ERRCODE = '23514';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status','revision','notes','updated_at','submitted_by','submitted_at','approved_by','approved_at'])
     IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['status','revision','notes','updated_at','submitted_by','submitted_at','approved_by','approved_at'])
     OR NEW.revision <> OLD.revision + 1
     OR (OLD.status = 'DRAFT' AND NEW.status NOT IN ('DRAFT','SUBMITTED','CANCELLED'))
     OR (OLD.status = 'SUBMITTED' AND NEW.status NOT IN ('APPROVED','CANCELLED'))
     OR (OLD.status = 'SUBMITTED' AND (NEW.submitted_at IS DISTINCT FROM OLD.submitted_at OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by)) THEN
    RAISE EXCEPTION 'Invalid stock check revision, identity or transition' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
ALTER TABLE stock_reconciliations ADD CONSTRAINT check_workflow_metadata CHECK (
  revision > 0 AND cardinality(product_ids) BETWEEN 1 AND 50
  AND (status NOT IN ('SUBMITTED','APPROVED') OR (submitted_at IS NOT NULL AND submitted_by IS NOT NULL))
  AND (status <> 'APPROVED' OR (approved_at IS NOT NULL AND approved_by IS NOT NULL AND approved_at >= submitted_at))
);
