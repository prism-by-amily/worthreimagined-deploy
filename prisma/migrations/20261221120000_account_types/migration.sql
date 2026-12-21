-- Account types: organisations run restaurants; recipients (individuals and
-- charities) only browse live redistribution offers. Additive except for the
-- audience value rename, which keeps every stored offer's meaning.

CREATE TYPE "AccountKind" AS ENUM ('ORGANISATION', 'RECIPIENT');
CREATE TYPE "RecipientType" AS ENUM ('INDIVIDUAL', 'CHARITY');

CREATE TABLE "account_profiles" (
  "user_id" TEXT NOT NULL,
  "kind" "AccountKind" NOT NULL,
  "recipient_type" "RecipientType",
  "charity_name" VARCHAR(150),
  "charity_number" VARCHAR(20),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_profiles_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "account_profile_shape" CHECK (
    (kind = 'ORGANISATION' AND recipient_type IS NULL AND charity_name IS NULL AND charity_number IS NULL)
    OR (kind = 'RECIPIENT' AND recipient_type = 'INDIVIDUAL' AND charity_name IS NULL AND charity_number IS NULL)
    OR (kind = 'RECIPIENT' AND recipient_type = 'CHARITY' AND charity_name IS NOT NULL AND length(btrim(charity_name)) >= 2)
  )
);

-- An account's kind is chosen once. Recipients never hold organisation
-- memberships, whichever of the two rows is written first.
CREATE FUNCTION "account_profile_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.kind IS DISTINCT FROM OLD.kind THEN
    RAISE EXCEPTION 'account kind cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.kind = 'RECIPIENT' AND EXISTS (SELECT 1 FROM memberships WHERE user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'organisation members cannot become recipient accounts' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "account_profile_guard" BEFORE INSERT OR UPDATE ON "account_profiles"
  FOR EACH ROW EXECUTE FUNCTION "account_profile_guard"();

CREATE FUNCTION "membership_requires_organisation_account"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM account_profiles WHERE user_id = NEW.user_id AND kind = 'RECIPIENT') THEN
    RAISE EXCEPTION 'recipient accounts cannot join organisations' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "membership_requires_organisation_account" BEFORE INSERT OR UPDATE OF user_id ON "memberships"
  FOR EACH ROW EXECUTE FUNCTION "membership_requires_organisation_account"();

-- Everyone who already belongs to an organisation keeps working as before.
INSERT INTO "account_profiles" ("user_id", "kind")
SELECT DISTINCT "user_id", 'ORGANISATION'::"AccountKind" FROM "memberships"
ON CONFLICT ("user_id") DO NOTHING;

ALTER TABLE "restaurant_locations"
  ADD COLUMN "address_line1" VARCHAR(120),
  ADD COLUMN "address_line2" VARCHAR(120),
  ADD COLUMN "town" VARCHAR(80),
  ADD COLUMN "postcode" VARCHAR(8),
  ADD COLUMN "collection_phone" VARCHAR(20),
  -- An address is complete or absent; a partial one can't be collected from.
  ADD CONSTRAINT "restaurant_location_address_complete" CHECK (
    (address_line1 IS NULL AND address_line2 IS NULL AND town IS NULL AND postcode IS NULL)
    OR (address_line1 IS NOT NULL AND town IS NOT NULL AND postcode IS NOT NULL)
  );

-- "Organisations only" meant receiving organisations. Recipients are now
-- individuals or charities, so the same offers become "Charities only".
ALTER TYPE "RedistributionOfferAudience" RENAME VALUE 'ORGANISATIONS' TO 'CHARITIES';
