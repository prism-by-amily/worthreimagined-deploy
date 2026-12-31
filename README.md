# Worth Reimagined

See potential. Create opportunity.

Food lifecycle management, predictive waste prevention and community redistribution.
This application includes Neon Auth sign-in and organisation workspaces backed by
Neon Postgres. Stock registration supports packaged containers and bulk quantities, delivery dispositions, historical snapshots and an append-only receipt ledger.

## Releases

| Version | Name | Live since |
| --- | --- | --- |
| 1.0.0 | Genesis v1.0 | 25 December 2026 |

## Expiry Management — printed dates

Open **Expiry Management** in the authenticated sidebar for the selected restaurant's
registered stock. The page reads real remaining stock, including held stock and past
use-by batches. Rejected, consumed, discarded and zero-quantity stock is excluded.
Use-by safety dates, best-before quality reviews, missing dates and dates confirmed
not applicable stay distinct. Filters cover today, the next three or seven calendar
days and the next calendar month (all including today), past use-by, past best-before and missing dates.

Search and date-type filters apply to both summary counts and paginated results;
counts are batches, never mixed units or individual containers. Quantities are
recorded amounts, not a fresh physical count. Container storage comes from current
container records. The page refreshes at the restaurant's next local midnight and
when returning to a stale tab, with a manual refresh available.

The page shares its tiles, search panel, grouped rows and side drawer with Stock
outlook. Filters and search apply as they change and stay in the URL. Selecting a
batch opens its details and action plan; a surplus forecast link opens it directly.

This first step monitors printed dates. It does not infer opening times, change
stock or disposition, record morning checks/disposal, or send expiry notifications.
Opened stock needs its separate opening-label check. No database migration is needed.

## Manager expiry action plans

Owners/admins can select a batch in Expiry Management and choose **Save plan**.
Plans cover use first, redistribution, transfer, preparation, freezing, review and
disposal, with a quantity, local deadline, notes and planned/in-progress/completed/
cancelled status. Assigned members can read plans and their latest 20 history entries.
Every save checks current permissions, restaurant, stock quantity and printed dates.
Revision checks prevent overwrites; request keys make retries idempotent. History
records the acting user and time and is append-only at the database level.

The latest batch plan appears beside its product in Inventory, Expiry Management,
real-stock redistribution, scanned container details and the label screen header.
Product opening-rule pages list plans separately by batch for the selected restaurant.
The compact summary shows action, status, planned quantity and local deadline;
closed plans remain visible with their last update time. Paper QR labels keep their
stable identity/date information; scanning shows the current plan. Plan reads are
batched per page and never attached to other batches just because names match.

Rescue plans use accepted bulk stock or accepted sealed containers. Held/opened
packaged stock needs separate review; unknown and past-best-before dates only allow
review/disposal plans, and past-use-by stock only allows disposal planning. Rescue
deadlines must precede the printed-date cutoff. Cooking/freezing plans never extend
shelf life. Closing an existing plan retains its original action, amount and deadline.

**Redistribution** shows planned stock and saved real offers in one list.
Saving or completing a plan records manager follow-through; it does not
reserve/deplete stock, publish an offer, approve food safety, contact recipients or
record a physical handover. Confirm quantities, suitability and collection separately.

The additive `20261211190000_expiry_action_plans` migration creates the plan/event
tables, scoped foreign keys, value constraints and append-only history trigger.
Unmigrated environments retain the printed-date monitor with actions unavailable.
The migration and persistence/concurrency/permission tests were verified on isolated
branch `dev-expiry-actions-20261211` (`br-morning-hill-bjwktts6`), expiring
**18 December 2026 at 18:00 UTC**. `node scripts/expiry-actions-dev.mjs test` runs the
guarded integration checks there; `node scripts/expiry-actions-dev.mjs dev` previews
it on localhost:3210. These commands keep existing env files and production pointers
unchanged. The test creates action history and a read-only test membership only on
that disposable branch. After reviewing the SQL and passing checks, this migration
was also applied to the configured existing database on 11 December 2026. Other
environments need their own migration-status check and activation.

## Redistribution offers

`/redistribution` uses the selected restaurant's real stock; there are no demo
fixtures. One list combines active redistribution plans with saved offers, grouped by
status with whatever needs a person first. Number tiles filter it and follow the search.
Unallocated plan balances appear as Planned rows; choosing one opens **Create offer** in
a side drawer with that batch selected. Search appears there when plans span several pages. Managers can save a donation or priced offer with audience, quantity, local
collection window and notes. Assigned members can view offers.

The server rechecks current membership, plan revision, accepted unopened/bulk
stock, whole-container increments and plan/printed deadlines. Active offers share
the plan's allocation using decimal arithmetic in serializable transactions.
Retry keys prevent duplicate offers. Cancelled or expired offers release their
allocation. Offers needing a cancelled/changed plan or more stock are shown as
Needs review, and so are offers whose allergens are no longer confirmed
(see "Allergen checks"). The page refreshes at visible deadlines, local midnight and on
returning to a stale tab. Search, status/type filters and pagination run in the
database. Creation/cancellation does not alter stock quantities or close the
action plan; recipient claiming, payment and physical handover are separate flows.

Managers can cancel, delete or restore an offer from its details drawer. Deleting asks for
confirmation, moves the offer to the Deleted filter and releases its allocation. Undo or Restore
recovers the saved terms; live offers must pass current stock, plan and deadline checks
again. Cancelled/expired historical offers remain historical when restored. Deletion
keeps the original retry key so a late creation retry cannot recreate a deleted offer.
The additive `20261211201500_offer_deletion` migration stores the deleting actor/time
without changing stock, plans or existing offers.

The additive `20261211194500_redistribution_offers` migration adds scoped offer
records, actor metadata, retry keys and constraints. Test it with
`node scripts/redistribution-dev.mjs migrate`, then `node scripts/redistribution-dev.mjs test`.
Both commands use the existing disposable expiry-actions branch; env files and
production pointers are unchanged. `node scripts/redistribution-dev.mjs dev`
previews it at localhost:3210. Integration checks cover persistence, allocation
races, retries, cancellation, changed-plan review, expiry and location/role isolation.
After branch verification, the offers migration was also applied to the configured
existing database on 11 December 2026. No stock or manager plans were changed by it.

## Rescue Rush (game on Available food)

Individuals and charities often open Available food when nothing is on offer. Rescue Rush, below the offers, gives them something to do and teaches what the dates on food mean. It is hidden while someone is searching or filtering.

Each card shows a food, its date and when you want to eat it. Choose Eat, Freeze or Bin, for 60 seconds or for 10 foods with no timer.

| Date on the food | You want to eat it | Right answer |
| --- | --- | --- |
| Use by, passed | any time | Bin |
| Use by, tomorrow or in 2 days | today | Eat |
| Use by, tomorrow or in 2 days | next week | Freeze |
| Best before, passed | today | Eat, once it looks and smells fine |

- Each right answer scores one. Eating food past its use-by date also costs 5 seconds, because that mistake can make someone ill.
- The answers follow the Food Standards Agency: [best before and use-by dates](https://www.gov.uk/understanding-food-labelling/best-before-and-use-by-dates), [home food fact checker](https://www.gov.uk/government/publications/home-food-fact-checker/home-food-fact-checker) and [chilling and freezing](https://www.gov.uk/government/publications/how-to-chill-freeze-and-defrost-food-safely/how-to-chill-freeze-and-defrost-food-safely). Read them before adding a food or a rule. Every card must have one right answer, so leave out anything arguable, such as eggs or freezing on the use-by date itself.
- The rules are in `src/lib/play/rescue-rush.ts`, with tests in `tests/play`. The screen is `src/components/offers/rescue-rush.tsx`. The 3D look is CSS only, with no extra library.
- The best score stays in the browser on that device. Nothing is sent to the server, so there is no record of who plays or how often.
- The game never uses real offers, products or restaurants. With reduced motion on, nothing tilts, flips or flies.

## Stack

Next.js App Router, TypeScript, React, Tailwind CSS, shadcn-compatible UI components,
Prisma 7 and Neon PostgreSQL. Use Node.js 24 LTS and npm. The lockfile pins dependencies.
Application code, future forecasting and background jobs use TypeScript throughout.
The local scripts use Webpack for compatibility with restricted development environments.
Regenerate the PWA icons with `npm run icons:generate` (TypeScript, using Node.js built-ins).
The Prisma config dependency on Effect is overridden to patched version 3.22.1;
review/remove this override when upgrading Prisma (GHSA-7589-6fvf-x4pw).

## Run locally

```sh
nvm use
npm ci
npm run dev
```

Open http://localhost:3000. Sign-in and workspace routes require the Neon environment below.

## Connect Neon

The local `.neon` link selects project `solitary-mountain-13405859`, branch
`production`, as requested for the initial setup. The initial application migration
was validated on a separate branch before being applied to production.

1. Install the CLI with `npm i -g neon@latest`, then sign in with `neon login`.
2. For a new checkout, link the intended project and branch with `neon init`.
   Use a development branch for subsequent schema work.
3. Run `neon deploy`. `neon.ts` enables Auth; Postgres is included in the project.
   Deploy pulls `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and `NEON_AUTH_BASE_URL`
   into `.env.local` (or `.env` if it exists).
4. Add `NEON_AUTH_COOKIE_SECRET` to that same file, generated with
   `openssl rand -base64 32`. Keep it server-only and stable across app instances.
   Use separate secrets for separate environments. Never commit the env file.
5. Apply committed migrations with `npm run db:deploy`. Create future migrations
   on a development branch with `npm run db:migrate -- --name <change>`.
6. Run `npm run db:generate` after schema changes. Commit migration files,
   not the generated Prisma client.

`getDb()` is server-only and retains the existing Prisma Neon adapter, with a
pooled runtime connection. Prisma migrations use `DATABASE_URL_UNPOOLED`
(`DIRECT_URL` is accepted as a legacy fallback).
Production migrations use `npm run db:deploy` as a separate release step, never during web startup or build.

Neon hosts identity, credentials and sessions in its managed `neon_auth` schema;
Prisma manages only the application's public schema. `/api/auth/[...path]`
proxies the SDK. Sign-up, sign-in and sign-out are available under `/auth/*` and
`/dashboard`. The current branch allows email/password sign-up without mandatory
email verification. The reset form uses Neon's emailed OTP flow; email delivery
and reset-code completion require testing with an inbox you control.

The organisation API reads only the signed-in user's memberships. Creating
an organisation atomically creates an OWNER membership. Read/write handlers
validate the session; writes also check the request origin. Clients cannot supply
another user ID or assign themselves a role. Member invitations and role changes
are not implemented yet. Do not expose inventory until its own resource-level
membership checks and tenant isolation tests are in place.

Repeated creation of the same name (ignoring case and surrounding whitespace)
returns the existing organisation owned by that user. A serializable transaction
with conflict retries prevents concurrent requests from creating duplicates.
Existing duplicate records are preserved for reviewed cleanup. Organisation
creation remains available through the API; the dashboard does not display
organisation-management controls.

Localhost Auth connections are enabled on the selected branch. Add your deployed
web origin to Neon's trusted domains before testing a hosted app. This setup
provisions backend services; it does not publish the Next.js frontend.

## Checks

```sh
npm run lint
npm run typecheck
npm run db:validate
npm run build
npm start
```

`/api/health` checks application liveness only; it does not probe database readiness.

To test real services after `npm run build`, start `npm start -- --port 3100`, then:

```sh
WORTH_E2E_ALLOW_WRITES=1 npm run test:neon
```

The test requires an authenticated Neon CLI, the linked project, and matching
local env. It creates two temporary Auth users and one organisation, verifies
sign-up/sign-in/sign-out, session restoration, protected pages and APIs, persisted
Postgres records, input/origin validation and cross-user isolation, then removes
its fixtures. It does not verify email delivery. `WORTH_TEST_URL` can select a
different localhost port. Never point it at an unrelated database or project.

## Branches and environments

```text
feature/*  ── PR ──▶  develop  ── auto deploy ──▶  staging
                         │
                         └── PR "Release" ──▶  main  ── auto deploy ──▶  production
hotfix/*   ── PR ──▶  main, then merge main back into develop
```

| | Staging | Production |
| --- | --- | --- |
| Git branch | `develop` | `main` |
| Address | `https://worthreimagined-fhft-git-develop-harisankar12s-projects.vercel.app` (behind Vercel login) | `https://www.worthreimagined.com` |
| Neon branch | `staging` (`br-sweet-lake-bjsu2150`, host `ep-fragrant-tooth-bj7q3gvr`) | `production` (`br-billowing-dream-bjsdrjgh`) |
| Sign-in | its own Neon Auth, with its own users | production Neon Auth |
| Migrations | `.github/workflows/migrate-staging.yml`, on every push to `develop` that changes `prisma/migrations` | manual, approved release step |

**Staging starts empty.** The `staging` branch was created schema-only from
production: same tables, triggers and checks, with no rows and no users. Sign up
there with a test address you can open, and create test restaurants. No
production customer data or logins are ever copied to it. Its Neon Auth
settings match production: email verification is required, and sessions are
revoked on password reset. Google sign-in isn't configured there.

**Day to day.** Branch from `develop` and open pull requests into `develop`.
CI runs on each pull request. Merging deploys to staging, and new migrations are
applied to the staging database by the workflow above. Vercel builds as soon as
the push lands, so the app may run for a minute before its migration finishes.

**Releasing.** Open a pull request from `develop` into `main`, titled
"Release …". Then:

1. Take a Neon snapshot of production.
2. Apply any new migrations to production (`npm run db:deploy` against the
   production URL, with approval).
3. Merge, and check the live site.

Write migrations that the code already live in production can survive, for
example by adding a column before using it and dropping old columns in a later
release.

**Rules enforced on GitHub.**
- `main` and `develop` only change through pull requests that pass CI (`check`).
- They can't be force-pushed or deleted. Repository admins can bypass these
  rules in an emergency.
- CI's `release-source` job fails any pull request into `main` that doesn't
  come from `develop` or `hotfix/*`.
- Dependabot opens its pull requests against `develop`.

**Hotfixes.** Branch `hotfix/…` from `main`, open the pull request into `main`,
release it as above, then merge `main` back into `develop`.

**Secrets.**
- Vercel holds the staging variables as Preview variables scoped to branch
  `develop`: `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` and
  `WORTH_APP_URL`. Other preview branches have no database and don't run.
- GitHub holds `STAGING_DATABASE_URL_UNPOOLED` for the migration workflow, which
  refuses any URL that isn't the staging host.
- The staging database password differs from production.

## PWA

The manifest supplies standalone installation metadata and PNG icons. The service worker registers only in production.
Test with `npm run build && npm start` on localhost, or over HTTPS on another device.
Installation controls vary by browser; on iOS use Safari’s Share → Add to Home Screen.
After visiting online and waiting for worker activation, offline navigation displays a generic reconnect page.
Only that public offline page is cached. Application data, API responses and mutations are not cached or queued.
Live stock changes, reservations and approvals will require connectivity.
The worker source is TypeScript (`src/pwa/service-worker.ts`); dev/build scripts generate the browser's JavaScript asset.

## Dashboard shell

`src/app/(public)` retains the landing and authentication pages with the animated
brand background. `src/app/(app)` owns the authenticated application layout;
route groups do not change public URLs. The shell verifies the session on the
server and passes only the user's display name and email to client controls.
Organisation APIs still use the existing membership-checked services. The
dashboard shows its page heading and the next two weeks of dates without an
organisation-management card.

The landing page shows small fireworks from midnight on 1 January to the end of
7 January, by the visitor's own clock, and again each New Year. A page left open starts
them at midnight. A sparkler writes the new year above the logo, worked out from the
date. Change the dates in `fireworksSeason` (`src/lib/play/fireworks.ts`). They have a
pause button and stay off when a device asks for reduced motion.

Shell components live in `src/components/app-shell`. Navigation is defined once
in `src/lib/app-navigation.ts`, in groups that follow the kitchen's workflow: stock in,
count and track, reduce waste. A floating header spans the application above an 84px icon
rail and an independently scrollable content area. From 1280px wide the rail expands to
240px with names and group headings, and the `worth_sidebar` cookie remembers the choice.
On narrower screens the same button opens the navigation drawer. Panels, pop-ups and page content
share the motion styles in `globals.css`, which switch off when a device asks for
reduced motion. `vercel.json` runs the server in London, next to the Neon database;
keep the two in the same region, because each page makes several queries in a row. The header adapts to two rows on tablets; mobile uses a compact floating
header, accessible stock actions and a native navigation drawer. Rail tooltips
support pointer hover, keyboard focus and Escape, and render outside the scroll
container to avoid clipping. Search and navigation dialogs use native focus
management; profile and notification disclosures support Escape and outside dismissal.
Colours reuse the existing emerald primary and semantic CSS variables. No new
dependencies are required.

Interface text uses the bundled Manrope variable font through `next/font/local`,
including dashboard headings. The logo is
`public/icons/logo.svg`, with its Inter letters drawn as shapes so no extra font is
needed. `node scripts/generate-icons.ts` redraws the matching app icons. Font
files and the SIL Open Font License are in `src/app/fonts`; font loading does not
require Google requests at runtime or during builds.

Restaurant selection and Add Stock use authenticated inventory services. Scan QR,
and global search retain explicit unavailable states. A missing
inventory migration produces an activation notice rather than fabricated data.

## Stock registration and inventory

The Add Stock drawer preserves the floating shell, Manrope and emerald tokens.
Choose an authorised restaurant, select/create a product and supplier, enter one
or more lot/date combinations, record delivery checks and accepted/rejected/
quarantined quantities, then optionally record purchase costs. Unknown costs,
allergens and opening rules stay unknown. New catalogue drafts, receipt, batches,
retained containers, movement events and idempotency result commit atomically.

Open Inventory in the sidebar, the dashboard's stock figures, or the View
inventory link after registration. The `/inventory` page shows batches for the
selected restaurant, with search by product, brand, barcode, batch, supplier or
invoice and filters for accepted, quarantined or rejected stock. Expand a batch
for its product snapshot, allergens/opening instructions, delivery checks,
quantities, supplier and purchase information. Missing information remains
explicitly unknown. Results use 25-batch pages; container balances are aggregated
in the database. Both page queries and restaurant assignments are revalidated on
the server. Read access does not require stock-registration permission.

Owners/admins can create restaurants/storage and register stock throughout their
organisation. Members need explicit location assignments and registration
permission. `PUT /api/restaurant-locations/[id]/members` manages assignments for
existing organisation members; it does not implement invitations or new identity.
Active-location cookies are candidate IDs only and are revalidated on every
request. The server derives the actor and organisation; it recalculates quantities
and values. JSON write endpoints check origin, validate bounded input and reject
client staff identifiers, organisation overrides and calculated totals.

A registration requires `Idempotency-Key`. Repeated/concurrent equivalent requests
return one receipt; a changed payload with the same key is rejected. Database
transactions use Serializable isolation and bounded conflict retries. Packaged
accepted/quarantined stock has individual container serials; bulk uses decimal
balances. Rejections remain traceable but never add usable stock. Quarantine is
also excluded. Receipt movements are recorded once, not again at batch level.

The catalogue and physical stock remain distinct:

- Organisation catalogue: product categories, products, suppliers.
- Restaurant scope: restaurant locations, location memberships, storage locations.
- Delivery history: stock receipts and immutable product/safety/cost snapshots in batches.
- Inventory: batches and independently trackable retained containers.
- Audit/retries: append-only stock movements and scoped stock registration requests.

Quantities and money use PostgreSQL Decimal(20,6) and Prisma Decimal arithmetic.
Only explicit compatible unit conversions are supported: kg/g, litres/ml and whole
pieces. Printed dates use DATE; lifecycle events use TIMESTAMPTZ. The Temporal
polyfill handles local-midnight cutoffs and London DST without fixed UTC offsets.
Use-by expiry prevents usable acceptance; uncertain dates, compromised packaging
or unmet applicable delivery-temperature checks require rejection/quarantine.
Past best-before acceptance needs owner/admin quality review. Manufacturer lots
remain separate from internal IDs. Verified opening/allergen rules need evidence;
missing rules never produce invented shelf life or inferred allergen absence.
Opening workflows and predictive demand forecasting are not implemented.
Stock movements, physical-count consumption estimates and compact, recency-weighted
daily/weekly/monthly quantity predictions are described in [docs/stock-engine.md](docs/stock-engine.md).

## Product opening rules — Step 1

When registering a new product, use the After opening section to record its exact
use-within duration in hours or days, required storage after opening, manufacturer
instructions and opening-rule evidence. One day is exactly 24 elapsed hours.
Unknown rules remain unknown; a verified rule requires all four parts. Sealed
stock storage and its delivery checks remain separate from storage after opening.

For an existing product, open Inventory, expand a batch, and choose the Manage
opening rule button beside Product details. Owners/admins can save or verify the rule;
assigned members can read it. The server records the verifier and verification
time. Changing a verified rule in the form resets its status to awaiting
verification. Opening-rule evidence is separate from allergen/temperature evidence.

The additive migration `20261204150000_product_opening_rules` adds the rule fields
and a database constraint. Existing catalogue rules previously marked verified
need review because their after-opening storage was not recorded. Existing rule
instructions/evidence are retained; historical delivery snapshots and physical
stock counts are not changed. Current-rule edits apply to future product snapshots.

This step configures product rules. Physical opening, consumption
and disposal actions remain the next steps. They must use an explicit opening time
and preserve the rule used to calculate each container's deadline.

## Container QR labels — Step 2

In Inventory, choose **QR labels** directly below a packaged batch. The sheet uses
every existing `InventoryContainer` ID/serial: twenty
retained cartons give twenty labels, including quarantined containers with a clear
quarantine marker. Reprints use the same QR and serial. Rejected deliveries and
bulk stock have no individual containers and produce no labels. No migration or
stock mutation is needed.

Each label shows the product name from the historical batch snapshot, internal
batch reference, full readable container serial and printed use-by/best-before
date. Unknown and non-applicable dates remain explicit. Print on A4 at 100% scale,
with browser headers/footers off, and cut along the borders. The black-and-white
vector QRs include their own quiet zone and print without background graphics.

Set server-only `WORTH_APP_URL` to the **HTTPS origin of this deployment**, using
a stable URL for permanent labels. Phone sign-in uses Secure cookies and requires
HTTPS. There is no fallback to request headers or localhost.
Missing, malformed, placeholder and loopback origins block QR generation and
printing. Confirm the origin opens this same app on a phone before attaching
labels. Add the deployed origin to Neon Auth's trusted domains when deploying.

For temporary phone testing on the same Wi-Fi, create gitignored
`.env.inventory.local` (loaded only by the isolated inventory runner):

```dotenv
WORTH_APP_URL="https://YOUR_MAC_LAN_IP:3200"
WORTH_INVENTORY_HOST="0.0.0.0"
WORTH_INVENTORY_TLS_KEY=".cache/inventory-lan-key.pem"
WORTH_INVENTORY_TLS_CERT=".cache/inventory-lan-cert.pem"
```

Create a development certificate/key at those paths with SAN entries for the
actual LAN IP, `127.0.0.1` and `localhost`; keep the key private and gitignored.
Register only the HTTPS LAN origin on the isolated development Auth branch:

```bash
neon neon-auth domain add https://YOUR_MAC_LAN_IP:3200 --project-id solitary-mountain-13405859 --branch br-weathered-tree-bj1nbvt4
```

Restart `npm run dev:inventory`, then open that HTTPS LAN URL on the phone and
accept/trust its development certificate for testing. macOS must
allow the incoming connection; disable Wi-Fi client isolation if applicable.
Use the actual current LAN IP, not `YOUR_MAC_LAN_IP`; these temporary labels stop
working when the IP changes, the certificate expires or the preview stops. The
local preview also uses HTTPS when these TLS variables are set.
`WORTH_INVENTORY_PORT` can
override the preview port; include the same port in `WORTH_APP_URL`. This local
file never configures production. Do not retain development labels for live stock.

QRs open `/inventory/containers/[id]`. The detail page and JSON endpoint require
a server-verified session, organisation membership and access to the container's
non-archived restaurant (owner/admin or assigned member). Read-only assignments
can view labels/details. Scans do not depend on an active-location cookie and do
not change it. Sign-in preserves only a validated container path; outsiders,
unassigned members and archived locations receive not-found responses. Scanning
and printing do not open containers or calculate deadlines/countdowns. Opening
and disposal actions remain for later steps.

## Dashboard

The dashboard opens with the next 14 days. Each day shows the usable batches whose date
falls in it, with use-by and best-before kept apart, and choosing a day lists the first
few with links to Expiry Management. An after-opening limit counts as a use-by. Rejected,
quarantined, consumed and past use-by stock is left out of the chart.

“What to do next” links to past use-by stock, today's counts, likely surplus, past
best-before stock and missing dates, in that order. Its expiry counts use the same rules
as the Expiry Management filters, so those include held stock. If part of it fails to
load, the page says so instead of saying nothing is due.

Three cards show purchase value, batches in stock and predicted surplus. Value
covers usable stock and states how many batches have no recorded cost. Predicted surplus
stays “Not available” until a forecast is possible, and stock at risk is not shown
because nothing calculates it yet. No restaurant is silently selected.

The date, headline and to-do rules are in `src/lib/dashboard/horizon.ts`, tested by
`tests/dashboard/horizon.test.ts`. `kitchenToday` reads the forecast once for both the
surplus and the counts. Components are in `src/components/dashboard`. Examples stay in
`tests/fixtures` and are never imported by application code.

## Inventory migrations and isolated verification

Five inventory migrations follow the existing organisation migration:

1. `20261204120000_inventory_locations_catalogue`: restaurants, assignments, storage and catalogue.
2. `20261204120100_stock_registration`: receipts, batches, containers, ledger and idempotency.
3. `20261204120200_inventory_integrity`: finite/balanced quantity checks, scoped foreign keys,
   append-only ledger enforcement and deferred receipt/container reconciliation.
4. `20261204150000_product_opening_rules`: verified opening duration, after-opening storage and evidence.
5. `20261207120000_optional_stock_storage`: optional batch/container storage assignment, preserving existing assignments, scoped foreign keys and all quantity/safety constraints.

These migrations were validated on development branch
`dev-stock-registration-20261204` (`br-weathered-tree-bj1nbvt4`). It expires
**11 December 2026 at 18:00 UTC**. Opening-rule changes were also tested on the
separate `dev-opening-rules-20261204` branch, which expires at the same time.
Deployment status is specific to each database; check it with `npx prisma migrate status`.
`scripts/inventory-dev.mjs` injects branch-specific database/Auth connections into
child processes using existing credentials; it never changes `.env` or `.neon`.
The runner refuses use after expiry. All deployment migrations require the direct
connection. Review the SQL and validation results before explicitly deploying to
production. Do not run `db:deploy` against production merely to preview this work.

`npm run dev:inventory` runs a live development preview on localhost:3200, using
its own `.next-inventory` output so other dev servers and production builds do not
interfere with it. Code changes update the preview automatically. To verify a
production build instead, run `node scripts/inventory-dev.mjs start` after building.

```sh
npm run test:inventory
npm run build
node scripts/inventory-dev.mjs migrate
npm run dev:inventory
# In another terminal, while the isolated app is running on localhost:3200:
WORTH_INVENTORY_TEST_ALLOW_WRITES=1 npm run test:inventory:integration
```

The unit suite checks quantity/cost arithmetic, validation, safety information and
London DST. The integration suite refuses production connections. It creates
isolated accounts and inventory fixtures to verify bottles, bulk, split lots,
partial/rejected/quarantined receipts, expiry rules, unknown costs, same-key
concurrency, rollback, ledger immutability and cross-tenant/location permissions.
Temporary Auth accounts are removed; append-only inventory fixtures remain only
on the expiring development branch. Browser visual testing still requires an
available browser automation host.

## Structure and next phase

```text
src/app/              Pages, metadata and HTTP route handlers
src/components/       Shared components and PWA registration
src/components/ui/    shadcn-compatible UI primitives
src/lib/              Shared utilities and server-only database access
prisma/               Schema and future reviewed migrations
public/               PWA assets and offline fallback
workers/              Background-processing design boundary
```

Next: implement reviewed opening/consumption and confirmed disposal workflows,
then member invitations and fuller access-management interfaces.
Keep business rules in server-side services shared by route handlers and the future worker.
Forecasts, expiry alerts and exports will run in a separate TypeScript worker rather than in web requests.
No worker runtime or predictive forecasting algorithm is included yet.

References: [Next.js PWA guidance](https://nextjs.org/docs/app/guides/progressive-web-apps),
[Neon and Prisma](https://neon.com/docs/guides/prisma).

## Supplier CSV stock import

**Add stock** opens with **Upload CSV** selected. Staff can switch to **Enter manually**;
unsaved drafts are preserved in both methods until the restaurant changes. Upload a
UTF-8 `.csv` file for one supplier delivery (up to 20 stock rows, 100 KB), check the
automatically matched columns, choose the supplier, supply any shared delivery
details, and preview the stock. Confirm the actual delivery checks, then choose **Import stock**. All rows
must be valid before anything is saved. The existing registration transaction creates
the receipt, catalogue records as needed, batches, containers and movements together.
The importer adds no tables. Migration `20261207120000_optional_stock_storage` enables optional storage assignment.

Download `/stock-import-template.csv` from the upload screen for an example with
packaged and bulk stock. Common column aliases and comma, semicolon or tab delimiters
are detected. Quoted fields, escaped quotes, embedded newlines, UTF-8 BOM and CRLF
are supported. The mapping can be corrected before previewing; supplier-specific
mappings are not yet saved between uploads.

New products need a product name, tracking mode (`PACKAGED` or `BULK`), measurement
unit (`G`, `KG`, `ML`, `L`, `EACH`) and storage type (`AMBIENT`, `CHILLED`, `FROZEN`).
Packaged products also need quantity per container. Existing products are matched
by exact barcode, or an unambiguous exact name/brand if no barcode is supplied; the
catalogue supplies missing product defaults. Ambiguous matches require correction.

**The supplier is chosen from a list**, by name and account number. A file never
picks one silently and never creates one:
- If the file's supplier matches exactly one in the list, it is selected for you
  and the form says so. Upload another file and the choice starts again.
- If the file names someone else, or another account number, the preview warns you
  and you can still go ahead. A file that names two suppliers is refused.
- Managers can add a missing supplier without leaving the form. Staff are told to
  ask a manager.

Each row describes one batch and includes its received quantity and manufacturer
batch number (or missing-batch explanation). `quantity` means container count for
packaged stock and the declared measurement unit for bulk stock. Optional
`units_per_case` multiplies packaged received/accepted/rejected/quarantined counts;
prices marked `PER_CONTAINER` are always per individual container. Provide a
`best_before` or `use_by` column, or both `expiry_date` and `date_type`. Dates use
`YYYY-MM-DD`, with an explicit `DD/MM/YYYY` option for supplier files. Receipt times
in the CSV require an ISO timestamp with timezone; the shared delivery-time field
uses the restaurant timezone. All rows must share supplier, invoice, receipt time
and delivery notes. A supplied price needs `PER_CONTAINER`, `PER_UNIT` or
`TOTAL_BATCH` as its price basis. Missing costs remain unknown.

Storage assignment is optional for both CSV imports and manual entry. Leave it blank
to save stock as **Not assigned**. Provided storage names and shared storage defaults
are still checked against the selected restaurant, storage type and disposition. Packaging and delivery-temperature checks, permissions,
expiry rules and quantity limits are identical to manual entry. New supplier product
safety/allergen/opening information remains unverified. Chilled/frozen stock requires
an existing catalogue product with verified delivery-temperature limits before it can
be accepted; otherwise quarantine it or complete catalogue setup using manual entry.

`POST /api/stock-imports` supports read-only `preview` and confirmed `import` actions.
The server reparses the CSV and rechecks permissions, catalogue matches and the
review token at import. Parsed-file fingerprints reuse the existing stock-registration
idempotency records: repeating the same file in the same restaurant, including after
a timeout or concurrent upload, returns the original receipt, even if another supplier
is chosen the second time. Managers are told which supplier it was added under. This does not identify
a changed/re-exported file as the same delivery; check invoice references before
importing a revised supplier export. CSV files and preview data are not persisted.

`npm run test:inventory` includes CSV parser and conversion tests. The isolated
integration suite covers preview without writes, existing/new products, atomic
packaged/bulk imports, duplicate/concurrent uploads, stale previews, delivery
confirmation, permissions and restaurant isolation.

### Required email verification

The app requires an authenticated user with `emailVerified === true` before
returning restaurant or organisation data. Existing unverified sessions are also
blocked. Protected pages redirect to `/auth/verify-email`; API operations return
403 with `fields.email: "EMAIL_NOT_VERIFIED"`. Session checks bypass Neon's
cookie cache so a newly verified email takes effect immediately.

The verification screen uses Neon's managed email OTP endpoints, supports resend
with a 60-second UI cooldown (provider limits still apply), preserves the allowed
container QR destination, and leaves verification and sign-out accessible before
workspace access. It does not store passwords or codes in browser storage.

Before production rollout, deploy the verification screen, test real email
delivery and successful verification on a Preview branch, then enable the
following configuration on the **matching production auth branch**:

```sh
neon neon-auth config email-password update \
  --project-id YOUR_PROJECT_ID --branch YOUR_PRODUCTION_BRANCH_ID \
  --require-email-verification true \
  --email-verification-method otp \
  --send-verification-email-on-sign-up true \
  --send-verification-email-on-sign-in true \
  --auto-sign-in-after-verification true
```

Do not mark existing users verified administratively to bypass this requirement.
Existing unverified users must verify their own email. Neon's shared provider can deliver verification codes; custom SMTP is
recommended for production delivery and higher sending limits. Keep
Preview auth/database URLs together and separate from production. The isolated
`dev-expiry-actions-20261211` branch has these verification settings enabled;
production also has required verification, OTP delivery on sign-up/sign-in,
and session revocation on password reset enabled. Deploy this verification
screen before directing unverified users to the production workspace.

Run `npm run test:auth` for direct API authorization regression tests, alongside
`npm run lint`, `npm run typecheck`, `npm run test:inventory`, and `npm run build`.

## Stock movements, physical checks and consumption

The authenticated navigation now includes **Stock Movements**, **Stock
Reconciliation** and **Consumption Analytics**. The existing batch/container
inventory and append-only receipt ledger are extended with explicit movement
types, decimal balance snapshots, retry protection, saved physical counts,
manager approval and consumption observations. Recorded consumption is counted
once; unexplained differences remain estimates and inconsistent results are
flagged. Multi-day observations keep their actual periods.

Apply the three additive migrations beginning with
`20261216120000_stock_reconciliation` before releasing this code; the complete
migration list is in the technical documentation.
They were tested on an isolated schema-only Neon branch with synthetic data.
Production was migrated on 18 December 2026 after validation on a temporary
production copy and a successful synthetic integration run. Run `npm run test:stock` and
`npm run test:stock:integration` for the new suites. Full architecture, permissions,
API bodies, migration/preview instructions and limitations are documented in
[docs/stock-engine.md](docs/stock-engine.md).

## Security headers and CI

Every response now sends HSTS (two years, including subdomains), a baseline
Content-Security-Policy (`frame-ancestors 'none'`, `object-src 'none'`,
`base-uri 'self'`, `form-action 'self'`), `Permissions-Policy` denying camera,
microphone, geolocation and payment, and `Cross-Origin-Opener-Policy:
same-origin`, alongside the existing nosniff, frame and referrer headers. The
list lives in `securityHeaders` in `next.config.ts` and is checked by
`tests/auth/security-headers.test.mjs` (part of `npm run test:auth`).
`script-src` is deliberately not restricted yet: a nonce-based policy needs
every page rendered dynamically and the Neon Auth proxy wrapped, which is a
separate change. If a feature later needs the camera (for example in-browser QR
scanning), change `camera=()` to `camera=(self)`.

Pull requests run `.github/workflows/ci.yml`: typecheck, lint, the three
database-free test suites and `npm audit --omit=dev --audit-level=high`.
Dependabot (`.github/dependabot.yml`) opens weekly npm and monthly Actions
update PRs.

**SQL injection.** Sign-in, sign-up and password resets never run our SQL:
`/api/auth/[...path]` passes them to Neon Auth, which checks credentials on its
own servers. Our queries go through Prisma, and hand-written SQL must use the
tagged forms (`` $queryRaw`…` `` or `` Prisma.sql`…` ``), which send every
`${value}` as a bound parameter. The `sqlSafety` block in `eslint.config.mjs`
makes `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw` and `$queryRaw(...)`
with a plain string lint errors, so CI refuses them.
`tests/auth/sql-safety.test.mjs` (part of `npm run test:auth`) checks that the
rule still catches each of these.

## Organisation and individual/charity accounts

There are now two kinds of account. **Organisations** (restaurants and food
businesses) get the existing app: dashboard, stock, expiry and redistribution.
**Individuals and charities** only see `/offers`, a list of food that
restaurants are currently offering.

**Sign-up and sign-in.** `/auth/sign-up` first asks who is signing up, then
offers email and password or **Continue with Google**. `/auth/sign-in` has
*Organisations* and *Individuals & charities* tabs, but they only change the
wording: the account type always comes from the server. After email
verification, `/start` sends each user to their home: `/dashboard`, `/offers`,
or `/welcome` if set-up isn't finished.

**Set-up (`/welcome`).** Organisations enter the organisation name, their first
restaurant and its collection address (two address lines, town, a UK postcode
and an optional phone). One serializable transaction creates the account
profile, the organisation, the owner membership and the restaurant, and retries
are harmless. Individuals just confirm. Charities give their name and,
optionally, their registered charity number.

**The account type is permanent.** A recipient can't create or join an
organisation, and an organisation member can't become a recipient. The API
enforces this (`src/lib/accounts/guard.ts`), and so do database triggers on
`account_profiles` and `memberships`. Everyone who already had a membership was
backfilled as an organisation. Users with neither a membership nor a profile
see `/welcome`. The `(app)` layout admits organisation accounts only.

**Available food (`/offers`).** Recipients see offers that are available and
whose collection window hasn't ended, from restaurants with a collection
address, for the audience *Everyone* plus their own group. The *Organisations*
audience is renamed *Charities only*. Each card shows:

- the delivery-time product name
- the amount
- the price per kg, litre or piece (free for donations)
- the collection window in the restaurant's time zone
- the address, with a Maps link, and the phone number
- the use-by or best-before date, kept separate
- the allergens on that batch's label; food without a confirmed label is never listed
  (see "Allergen checks")
- storage and notes

Internal codes, batch IDs and the organisation are never sent. Search covers
the food, brand, restaurant name, town and postcode. Nothing can be reserved
yet: the page says so, and claiming, payment and handover remain separate
future flows.

**Collection address.** A restaurant's offers stay hidden from recipients until
it has a collection address. Redistribution shows a warning with **Add
address**. Owners and admins can set the address there, when they create a
restaurant, or with `PUT /api/restaurant-locations/[id]/address`. An address is
either complete or absent; a database check enforces this.

**Google sign-in** uses Neon Auth's shared development keys, so Google's consent
screen shows Neon until we configure our own OAuth client. Our redirect URI is
`{NEON_AUTH_BASE_URL}/callback/google`.

**Migration.** `20261221120000_account_types` adds `account_profiles`, the
triggers, the backfill and the restaurant address columns, and renames the
audience value `ORGANISATIONS` to `CHARITIES`. Apply it to production **before**
deploying this code, because the app layout reads `account_profiles`. It was
tested on the synthetic branch with `node scripts/account-types-dev.mjs migrate`,
`… test` (the integration checks) and `… dev` (preview on localhost:3230). Unit
tests are in `tests/accounts/accounts.test.ts`, which is part of
`npm run test:inventory`.

## Restaurant roles: managers and staff

Each person in an organisation now has a role **at each restaurant**. This
replaces the old `canRegisterStock` switch.

| Who | Where | Can do |
| --- | --- | --- |
| Owner or admin (organisation role) | every restaurant | everything, including adding managers and creating restaurants |
| Manager | the restaurants they're assigned to | everything there: dashboard, stock levels, costs, expiry, offers, the collection address, approving counts, product rules, adding and removing staff |
| Staff | the restaurants they're assigned to | count stock, register deliveries (including CSV import and labels) and record waste |

**One permission source.** `src/lib/accounts/permissions.ts` maps the
organisation role and the restaurant role to `MANAGER` or `STAFF`, and lists
the areas each can use. Access is denied unless allowed: API routes call
`activeContext(area)` and pages call `guardPage(area)`. Staff get 404 for
manager-only APIs and are redirected from manager-only pages to
`/stock-reconciliation`, their home. `canManage` now means "manager at this
restaurant", so every existing manager check (approving counts, compensations,
expiry plans, offers, the collection address) also covers restaurant managers.

**What staff see.** The menu shows only *Count stock*, *Deliveries* and
*Waste*.
- *Deliveries* (`/inventory`) is the delivery form and CSV import, with no
  batch list or quantities.
- *Waste* (`/stock-movements`) is the waste form plus the entries they
  recorded today.
- Scanning a container label shows the product and dates, but not the
  remaining amount.

The server leaves balances, costs and other people's entries out of every
response to staff. Hiding them in the browser isn't enough.

**Blind counts.** Staff never see the recorded amount. The server sends
`expectedQuantity: null` and `recordedWastage: null`, and the count screen
drops the *Recorded* reading and *Same as recorded*. A staff member can submit
a count that is higher than recorded without giving a reason. The rule moves to
approval instead:
- The manager sees the difference and chooses *The recorded amount was wrong*
  or *Found more of this batch* for each higher row.
- Approval can carry those reasons but can't change a counted amount. To fix a
  count, cancel the check and start a new one.

**Team page (`/team`).** Managers see everyone with access to the current
restaurant.
- **Who can change what.** Managers add, change and remove staff there. Owners
  and admins can also add managers. Nobody changes their own role, and owners
  and admins aren't changed from this page.
- **Adding someone.** Enter their name, email, role and a temporary password
  (10–128 characters). The server checks `neon_auth."user"`, read-only:
  - **New email:** it creates the login with Neon Auth's sign-up endpoint and
    immediately signs that new session out. We never store the password.
  - **Existing login:** that person keeps their own password. Recipient
    accounts are refused.
- **What gets saved.** One serializable transaction creates:
  - the organisation account profile
  - a `MEMBER` organisation membership
  - the restaurant role
  - an entry in `team_events`

  Adding the same person with the same role again changes nothing.
- **Removing someone** deletes their restaurant role, and their organisation
  membership once they have no restaurants left. Access ends on their next
  request.

The API is `GET`/`POST /api/team` and `PATCH`/`DELETE /api/team/[id]`.

**First sign-in.** A new staff member verifies their email with the code Neon
sends, so everyone still needs an inbox they can open once. After that, the app
sends them to `/change-password`. Until they change their password, every stock
API returns 403 with `{ password: "CHANGE_REQUIRED" }`. The change goes through
Neon Auth, which also signs out their other sessions.

**History.** `team_events` records every add, role change and removal. A
trigger makes it append-only, except when the organisation itself is deleted.

**Known limits.**
- Staff can tell which rows were recorded as empty, so they don't have to
  count nothing.
- A waste entry bigger than the batch is refused, which shows staff that the
  balance is smaller.
- Approved past checks show the counted amounts.
- Adding an email that already has a login attaches that account without its
  owner accepting first. A one-time invite link would fix this later.

**Migration.** `20261222120000_location_roles` is additive:
- the `LocationRole` and `TeamAction` enums
- `location_memberships.role` (default `STAFF`), `created_by` and `created_at`
- `account_profiles.password_change_required`, with a check that only
  organisation accounts can have it
- the `team_events` table and its trigger

It **keeps** `can_register_stock`, because the deployment that is live while
the migration runs, and the rollback target, still read it. Drop it in a
later release. Apply the migration before deploying this code.

**Tests.**
- **Unit:** `tests/accounts/permissions.test.ts` and
  `tests/accounts/team-input.test.ts`, both in `npm run test:inventory`.
- **Integration:** `npm run test:team:integration` runs
  `scripts/test-team-roles.ts` on the synthetic branch (expires 2027-01-06
  18:00 UTC). It creates real `example.com` logins on that branch's Neon Auth.

## Notifications (the bell)

The bell lists the jobs waiting at the selected restaurant, one line per type
of job, and each line opens the page where it is done. Nothing is stored: a
line goes when its job is done, not when it is read, so unsafe food can't be
dismissed.

| Managers, in order | Staff |
| --- | --- |
| Past use-by date | Ingredients to count |
| Use-by date today or tomorrow | |
| Allergens to check on food planned for redistribution | |
| Stock checks waiting for approval | |
| Overdue expiry plans | |
| Ingredients to count | |
| Past best-before, then missing dates | |

- Counts match the lists they open: dates use the printed date, like the
  Expiry Management filters.
- Overdue plans leave out empty batches and food past its use-by date, which
  has to come out of use instead.
- If a list can't be loaded, the bell says so and never claims all is clear.
- It refreshes on page changes (at most every 30 seconds), when the tab is
  looked at again, after any saved change, when opened, and at midnight in the
  restaurant's time zone. It doesn't poll, so another person's change shows at
  the next of these.
- `GET /api/notifications` works everything out in `src/lib/notifications`.
  There is no migration, email or push.
- Tests: `tests/dashboard/notifications.test.ts` in `npm run test:inventory`,
  and who sees what in `npm run test:team:integration`.

## Allergen checks

A manager records what a product's label says and which batches in stock carry
that label. Food can't be offered until both are done.

**Pages.** `/allergens` lists every product, with labels to check first.
`/inventory/products/[id]/allergens` holds one product's check, its batches, a
hold button and past checks. Both are for managers; staff see warnings only.

**What a check records**
- The 14 allergens UK law names, each marked "contains" or "may contain", never
  both.
- The cereal or nut by name, when the label has gluten or tree nuts.
- What the manager looked at, and that they read the whole label. A label with
  none of the 14 has to be confirmed too, so blank never means "none".

**When a batch counts as checked**

| Product's latest check | Batch | Result |
| --- | --- | --- |
| None | any | Not checked: can't be offered |
| Verified | matched to it, or to an earlier label | Confirmed, with that label's allergens |
| Verified | not matched | Its label needs checking: can't be offered |
| On hold | any | On hold: can't be offered |

- Saving different allergens, or a hold, un-confirms every batch at every
  restaurant. Saving the same allergens again leaves matched batches alone.
- Older stock can be matched to an earlier label, so it keeps its own allergens
  after a recipe changes.
- The delivery form shows the recorded allergens and asks whether this batch's
  label says the same. Leaving it blank is fine: the batch waits for a manager.
  CSV imports never confirm a label.

**What it changes elsewhere**
- **Redistribution:** creating or restoring an offer needs a confirmed batch.
  Live offers that lose it move to Needs review and are hidden from recipients.
- **Kitchen:** Inventory, Expiry Management, Surplus Intelligence and the scanned
  container page show a warning. The food isn't blocked from use; quarantine it
  if it shouldn't be used.
- **Bell:** managers are told when a missing check holds up food planned for
  redistribution.

**Data.** `20261223120000_allergen_checks` adds `product_allergen_checks` and
`batch_allergen_checks`. Both are append-only, and triggers refuse a match to an
out-of-date check. The migration also sets products marked `VERIFIED` to
`UNVERIFIED`, because that flag covered free text and no batches; the text stays
as a note on the first check. After it runs, **every existing offer is hidden
until its label is checked**. Apply the migration before deploying this code.

**Tests**
- **Unit:** `tests/inventory/allergens.test.ts`, in `npm run test:inventory`.
- **Integration:** `npm run test:allergens:integration` runs
  `scripts/test-allergens.ts` on the synthetic branch (expires 2027-01-06
  18:00 UTC).

## Suppliers

Managers see who supplies the restaurant, correct contact details, and put every
product a supplier has changed on allergen hold in one go. Staff keep the
supplier search in the delivery form and can't open these pages.

**Pages.** `/suppliers` lists expected deliveries, then suppliers with their last delivery and recent
problems, with search and an Active / Archived filter. `/suppliers/[id]` has the
contact details, the last 90 days, deliveries, products delivered here and past
change reports.

**What belongs where.** Contact details are shared by the whole organisation.
Deliveries, value and problems are for the selected restaurant only.

**What the figures mean**
- **Recorded value of deliveries** isn't what was paid: it includes rejected
  food, and the app doesn't record credits. Each currency has its own total, and
  items with no price are counted rather than treated as zero.
- **Problems** are counted per delivered item: rejected, quarantined on arrival,
  no manufacturer batch number, or a missing or unreadable date. An item marked
  as not needing a date isn't a problem. There is no score or ranking.

**Expected deliveries.** A manager adds the supplier, date and time by hand, for
the selected restaurant.
- The delivery form and CSV import ask which expected delivery is being received.
  If that supplier has exactly one due on the day it was received, it is
  selected, and the choice can be changed.
- Saving the delivery marks it as arrived in the same transaction. The supplier's
  page then shows when it was expected next to when it arrived.
- "Late, or not added yet" only means nobody has registered it: the food may
  already be here.
- A manager can also mark one as arrived, or remove it. Neither changes stock.
- Staff see what is due in the delivery form, but can't plan or change it.

**Duplicates and archiving**
- Names are compared ignoring case, spacing, punctuation and endings such as Ltd
  or PLC. A similar name is pointed out, never blocked, because two real
  suppliers can share one. Suppliers can't be merged.
- Archiving hides a supplier from the delivery form and keeps its history.
- A delivery that names an archived supplier is refused, so a second copy isn't
  created. A manager can restore the original. Archived suppliers aren't in the
  CSV import's list.

**Reporting a change.** The manager writes what the supplier said and ticks the
affected products, up to 50. Each one goes on hold through the same history as
[Allergen checks](#allergen-checks), and either all are held or none.
- A hold covers the product at **every** restaurant and from **every** supplier:
  all its batches need their labels checking again, and live offers are hidden.
- A hold doesn't stop the kitchen using the food. Quarantine does that.
- A report never changes recorded allergens and never confirms a batch. Someone
  still has to read the new label.

**API**

| Request | Does |
| --- | --- |
| `GET /api/suppliers?similar=NAME` | Suppliers with a similar name |
| `GET /api/suppliers?list=all` | Every supplier in use, for a dropdown |
| `POST /api/suppliers` | Adds one; 409 names a similar supplier unless `confirmSimilar` is true |
| `PATCH /api/suppliers/[id]` | Edits, archives or restores; `expectedRevision` rejects stale edits |
| `POST /api/suppliers/[id]/changes` | Reports a change, with a request key so a retry adds nothing |
| `GET /api/expected-deliveries` | What is still due at this restaurant (staff too) |
| `POST /api/expected-deliveries` | Plans one, with a request key |
| `PATCH /api/expected-deliveries/[id]` | `EDIT`, `ARRIVED` or `CANCEL`, with `expectedRevision` |

**Data.** `20261224090000_suppliers_page` adds `suppliers.revision`,
`supplier_change_reports` and `supplier_change_report_products`. Triggers make
both report tables append-only. `20261224120000_expected_deliveries` adds
`expected_deliveries`; its checks allow a receipt only on an arrived row, and one
receipt closes at most one. **Apply both migrations before deploying this code**:
every supplier read selects `revision`, so deliveries fail without it, and the
suppliers page reads both new tables.

**Tests**
- **Unit:** `tests/inventory/suppliers.test.ts` and
  `tests/inventory/expected-deliveries.test.ts`, in `npm run test:inventory`.
- **Integration:** `npm run test:suppliers:integration` runs
  `scripts/test-suppliers.ts` on the synthetic branch (expires 2027-01-06
  18:00 UTC). Run the suites that share this branch one at a time: together they
  can fail with write conflicts.
