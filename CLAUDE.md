# CLAUDE.md

@AGENTS.md

Worth Reimagined is a restaurant stock app: stock registration, expiry management, physical counts with consumption estimates, and surplus redistribution. Stack: Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Prisma 7, and Neon Postgres with Neon Auth.

Deeper references:
- `README.md`: behaviour and rollout history per feature. It grew by appending, so later sections override earlier ones (for example, email verification is now mandatory).
- `docs/stock-engine.md`: stock ledger, counts, consumption maths, and the `/api/stock` contract. Read it before changing `src/lib/stock`.

## Commands

Use **Node 24** (`nvm use`). Node 26 satisfies `engines`, but it rejects `--experimental-transform-types`, so every test script except `test:neon` fails with `bad option` (exit 9).

```sh
npm run dev            # builds public/sw.js, then next dev on :3000
npm run build          # prisma generate + service worker + next build
npm run lint
npm run typecheck      # prisma generate + tsc
npm run test:auth      # these four suites need no database
npm run test:inventory
npm run test:stock
npm run test:css-hmr
```

Run one test file (add `--conditions=react-server` if it imports `server-only` modules):

```sh
node --experimental-transform-types --import ./tests/inventory/register.mjs --test tests/stock/domain.test.ts
```

- Tests use `node:test`. `tests/inventory/register.mjs` resolves the `@/` alias and extensionless imports.
- Test files are listed explicitly in `package.json`. Add new ones there or they won't run.
- Dev and build deliberately pass `--webpack`. `next.config.ts` has a webpack-only CSS HMR patch, covered by `test:css-hmr`.

## Database safety

- **The documented Neon link (`.neon`) is the production branch.** Check which database the env files target before running `npm run dev`, `db:migrate`, `db:deploy`, `db:studio` or `test:neon`. Don't run migrations against production without explicit approval.
- **Staging is the Neon branch `staging`** (`br-sweet-lake-bjsu2150`, host `ep-fragrant-tooth-bj7q3gvr`). It started schema-only, with no production data. `.github/workflows/migrate-staging.yml` applies migrations to it when they land on `develop`. Production migrations are never run from CI; they stay a manual, approved release step.
- `scripts/*-dev.mjs` run against isolated Neon branches by overriding the connection in a child process; env files are untouched. Each has a hard-coded expiry and refuses to run after it:

| Runner | Port | Branch expires (UTC) |
| --- | --- | --- |
| `inventory-dev.mjs` (`dev:inventory`, `test:inventory:integration`) | 3200 | 2026-12-11 18:00 |
| `expiry-actions-dev.mjs`, `redistribution-dev.mjs` | 3210 | 2026-12-18 18:00 |
| `stock-engine-dev.mjs` (`test:stock:integration`) | 3220 | 2027-01-06 18:00 |
| `account-types-dev.mjs` (`test:team:integration`, `test:allergens:integration`, `test:suppliers:integration`; same branch as stock-engine, so run these one at a time) | 3230 | 2027-01-06 18:00 |

  Once expired, provision a new branch and update the host, branch ID and date in the script. Don't just remove the guard.
- Runtime uses the pooled `DATABASE_URL`; Prisma migrations use `DATABASE_URL_UNPOOLED`. Migrations are a separate release step, never part of build or startup.
- Some rules exist only in migration SQL, not in `schema.prisma`: check constraints, append-only triggers (`stock_movements`, `expiry_action_events`, `stock_reconciliation_events`, `supplier_change_reports`, `supplier_change_report_products`), guards on submitted/approved counts, receipt reconciliation, the account-type guards on `account_profiles` and `memberships`, the append-only `team_events` trigger, the check that only organisation accounts get `password_change_required`, and the allergen check rules (known allergens only, named cereals and nuts, append-only history, no match to an out-of-date check). Read the SQL before changing those tables.
- The Prisma client is generated into `src/generated/prisma` (gitignored). Use `@/generated/prisma/client` on the server, and `@/generated/prisma/browser` in code shared with the client.

## Branches

Feature branches target `develop`, which deploys to staging. `main` is production and only takes pull requests from `develop` or `hotfix/*` (enforced by CI's `release-source` job). After a hotfix, merge `main` back into `develop`. See "Branches and environments" in `README.md`.

## Layout

```text
src/proxy.ts          Neon Auth middleware (Next's renamed middleware.ts)
src/app/(public)      Landing and /auth/*
src/app/(app)         Organisation pages inside the app shell
src/app/(recipient)   Individual/charity pages (/offers)
src/app/start         Sends a signed-in user to their home; /welcome finishes set-up
src/app/(scan)        Container page opened from printed QR labels
src/app/api           Thin JSON route handlers
src/lib/<domain>      Business logic: inventory, suppliers, stock, expiry, allergens, redistribution, dashboard, auth, accounts
src/components/<domain>  UI, styled with CSS modules and tokens from globals.css
src/pwa               Service worker source; public/sw.js is generated
workers/              README only, no worker exists yet
```

## Request flow

```ts
export async function POST(request: Request) { return handle(async () => {
  const context = await activeContext();                    // session, verified email, location
  const body = parseMovement(await input(request, 8000));   // same-origin, JSON, size limit, strict parse
  const result = await recordMovement(context, body);       // transaction rechecks access
  revalidateStock();
  return json(result);                                      // private, no-store
}); }
```

- `handle`, `input` and `json` are in `src/lib/inventory/http.ts`. Throw `InventoryError(status, message, fields)` for expected failures; clients receive `{ error, fields }`.
- Pages call the `src/lib` services directly. Client components call the API through `inventoryRequest` (`src/components/inventory/client-api.ts`), which also tells open tabs to refresh after stock changes, and the bell after any saved change. A new stock-changing endpoint must be added to its path check.

### Adding an API route

1. If it has a new top-level prefix, add it to `publicRoutes` in `src/proxy.ts`. Otherwise signed-out clients get a login redirect instead of a JSON 401. "Public" there only means the handler does its own auth.
2. Add it to `endpoints` in `tests/auth/verification.test.mjs`, which checks that unverified users get a 403 before any database access.

New pages go in `src/app/(app)`, with navigation entries in `src/lib/app-navigation.ts`. Give each entry an `area`, and call `guardPage(area)` at the top of the page. Add a `loading.tsx` with a skeleton built from the page's own layout classes (`src/components/skeleton`), and list it in `src/components/app-shell/app-shell-skeleton.tsx` so full page loads show it too. Lists fetched on the client show the same rows until data arrives, then fade in with `data-handoff`.

## Rules to preserve

**Access**
- Get the user from `verifiedUser()` or `requireInventoryUser()`. `currentUser()` does not check email verification.
- Session checks bypass the cookie cache on purpose. On the client, use `getFreshSession()` after auth changes.
- Never trust a user, organisation, role or calculated total sent by the client. The `worth_location` cookie is only a candidate, revalidated by `locationContext`.
- Accounts are either organisations or recipients (individuals and charities), and the type never changes. Only organisation accounts may enter `(app)` or hold memberships; recipients see only public offer data (`src/lib/redistribution/public.ts`), never internal IDs or codes.
- Owners and admins manage every location in their organisation. Members need a `LocationMembership` with a role there: MANAGER (everything at that restaurant) or STAFF (counts, deliveries and waste only). `src/lib/accounts/permissions.ts` is the one place that decides this; `canManage` means manager at that restaurant.
- Areas are deny by default. API routes call `activeContext(area)`; pages call `guardPage(area)` (`src/lib/inventory/page-guard.ts`). Staff never receive balances, costs, other people's entries or expected count amounts (counts are blind), so redact on the server, not only in the UI.
- Raw SQL only as `` $queryRaw`…` `` or `` Prisma.sql`…` ``, so values are sent as parameters. Never `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw`, or `$queryRaw(...)` with a plain string; lint enforces this (`sqlSafety` in `eslint.config.mjs`).
- Scope every query by `organisationId` **and** `restaurantLocationId` (catalogue tables by organisation only). Inaccessible records return 404, not 403.

**Writes**
- Stock changes use Serializable transactions with bounded retries, and recheck access inside the transaction. Use `stockTransaction` in `src/lib/stock/transaction.ts` for ledger and count work.
- Retryable writes take a client request key plus payload hash: the same input replays the saved result, different input returns 409. Revision fields reject stale edits.
- Never edit or delete ledger rows. Correct them with a compensating movement or a new count.
- A movement dated at or before the latest approved count is stored with `affectsStock=false`, because that count already includes it.

**Quantities, money and dates**
- Use `Decimal` from `src/lib/inventory/quantities.ts`, never floats. Quantities are stored in G, ML or EACH (max six decimals) and sent as JSON strings. Never add different units together.
- Bulk balances live on `InventoryBatch`; packaged balances live on each `InventoryContainer`.
- Use Temporal with the restaurant's time zone. A printed date expires at the *next* local midnight (`deadlines.ts`).

**Food safety and honesty**
- Unknown costs, allergens, dates and opening rules stay explicitly unknown. Don't infer or default them.
- A batch's allergens are known only when a manager's latest check of the product is `VERIFIED` **and** that batch was matched to it (`batchAllergens` or `allergensConfirmed` in `src/lib/allergens/batches.ts`). Nothing else decides this: not `products.allergens`, `allergen_verification`, or a delivery snapshot. Food without it can't be offered, and its live offers are hidden.
- A changed label or a hold un-confirms every batch, at every restaurant. Never match batches or deliveries automatically: someone must have read that batch's label. "May contain" is never merged into "contains".
- Use-by (safety) and best-before (quality) are different; keep them separate.
- A CSV never picks or creates a supplier: someone chooses it from the list, and a different name in the file is only a warning.
- A supplier change report only puts products on allergen hold. It never changes recorded allergens or confirms a batch.
- Quarantined and rejected stock is never usable.
- Expiry plans, redistribution offers and expected deliveries do not change stock. Registering a delivery closes the expected one it was chosen for. Only movements, receipts and approved counts do.
- Batches keep a product snapshot from delivery; later catalogue edits must not alter it.
- The bell (`src/lib/notifications`) is worked out live and stores nothing: a line goes when its job is done, never when it is read. Staff only get counts. A list that fails to load is reported, never shown as "nothing to do".
- Consumption derived from counts is an estimate and must be labelled as one.

## Not built yet

Container opening workflow, invite links (managers create staff logins with a temporary password instead), dropping the unused `location_memberships.can_register_stock` column, recipes, offer claiming/payment/handover, email or push notifications (the bell only shows live jobs), background jobs, and the pages marked `available: false` in `app-navigation.ts`.
