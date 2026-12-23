-- Restaurant roles. Owners and admins keep managing every restaurant. A
-- member gets one role per restaurant: MANAGER (everything there) or STAFF
-- (counts, deliveries and waste only). Replaces the can_register_stock switch.
--
-- can_register_stock stays for now: the deployment that is live while this
-- runs (and the rollback target) still reads it. The new code ignores it, and
-- new rows take its default. Drop it in a later release.

CREATE TYPE "LocationRole" AS ENUM ('MANAGER', 'STAFF');
CREATE TYPE "TeamAction" AS ENUM ('ADDED', 'ROLE_CHANGED', 'REMOVED');

-- Existing assignments become staff: the closest match to a member who could
-- register stock but not manage. Production had no assignments at this point.
ALTER TABLE "location_memberships"
  ADD COLUMN "role" "LocationRole" NOT NULL DEFAULT 'STAFF',
  ADD COLUMN "created_by" TEXT,
  ADD COLUMN "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "account_profiles"
  ADD COLUMN "password_change_required" BOOLEAN NOT NULL DEFAULT false;

-- A temporary password only makes sense for an organisation login.
ALTER TABLE "account_profiles" ADD CONSTRAINT "account_profile_password_change"
  CHECK (NOT password_change_required OR kind = 'ORGANISATION');

CREATE TABLE "team_events" (
  "id" UUID NOT NULL,
  "organisation_id" UUID NOT NULL,
  "restaurant_location_id" UUID,
  "actor_user_id" TEXT NOT NULL,
  "target_user_id" TEXT NOT NULL,
  "action" "TeamAction" NOT NULL,
  "role" "LocationRole",
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "team_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "team_events_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE,
  CONSTRAINT "team_event_role" CHECK (action = 'REMOVED' OR role IS NOT NULL)
);
CREATE INDEX "team_events_organisation_id_created_at_idx" ON "team_events"("organisation_id", "created_at");

CREATE FUNCTION reject_team_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Deleting the organisation cascades; anything else is a history rewrite.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM organisations WHERE id = OLD.organisation_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Team history is append-only';
END;
$$;
CREATE TRIGGER team_events_append_only
  BEFORE UPDATE OR DELETE ON "team_events"
  FOR EACH ROW EXECUTE FUNCTION reject_team_event_change();
