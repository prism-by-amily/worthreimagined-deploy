# Stock reconciliation and consumption tracking

## Architecture and audit findings

The existing application uses Next.js App Router 16.5, React 19, Prisma 7 and
Neon Postgres. `Product` is the ingredient catalogue; `InventoryBatch` retains the
receipt, immutable product snapshot, canonical unit, lot and printed deadline.
Bulk balances live on batches; packaged balances live on `InventoryContainer`.
Inventory already had an append-only `StockMovement` receipt ledger, serializable
registration with retry keys, and restaurant-scoped membership checks. Expiry
plans and redistribution offers do not deplete stock. Those behaviours remain.

The extension reuses those identities, permissions, HTTP helpers, transactions,
brand tokens and navigation. No parallel ingredient catalogue, second stock
balance, POS, AI, forecast or external analytics dependency was introduced.

Implementation sequence: schema/ledger metadata → movement service → draft and
approval workflow → consumption calculation/history → APIs and responsive screens
→ synthetic integration checks, existing regression suites and release build.

Main files:

- `prisma/schema.prisma`, migrations `20261216120000_stock_reconciliation` and
  `20261216140000_stock_reconciliation_guards`, plus
  `20261216150000_historical_movement_stock_impact`.
- `src/lib/stock/domain.ts`: validation, decimal calculations, calendar aggregation.
- `src/lib/stock/{transaction,balances,movements,reconciliations,queries}.ts`:
  scoped reads and serializable mutations.
- `src/lib/inventory/register-stock.ts`: enrich existing receipt ledger entries.
- `src/app/api/stock/*`: authenticated JSON APIs; the existing proxy lets their
  handlers return JSON authentication failures rather than page redirects.
- `src/components/stock/*`, authenticated `/stock-movements`,
  `/stock-reconciliation`, `/analytics`, and shared navigation.
- `tests/stock/*`, expanded authentication route tests,
  `scripts/stock-engine-dev.mjs`.

## Database changes and rollout

The migrations are additive. Existing quantities, containers, lots, expiry dates,
receipts and immutable ledger rows are not rewritten or deleted.

- `InventoryBatch.stockRevision` detects movement changes after count snapshots.
- `StockMovement`: all eleven transaction types, retained batch balance before
  and after, reference, request key/hash, stock-impact marker and optional compensating movement ID.
  Ingredient identity remains the scoped batch's `productId`.
- `StockReconciliation`: selected ingredient IDs, draft/submitted/approved/cancelled
  workflow, revision, creator/submitter/approver and timestamps.
- `StockReconciliationItem`: individual bulk bucket or container, original balance,
  actual count, batch revision, unit and effective expiry snapshot.
- `StockReconciliationEvent`: append-only revision and actor history, including
  saved count payloads. Retries use unique keys and payload hashes.
- `ConsumptionObservation`: verified count references and real period boundaries,
  opening/closing/incoming/non-consumption amounts, total and additional estimated
  consumption, directly recorded quantity, wastage/expiry, duration, average/day,
  optional weekday, method, quality flags, stockout and timestamps.
- `IngredientCheckPolicy`: per-ingredient, per-restaurant frequency in hours.
  Only a manager's override is stored; without one the app decides (see Count today).

Decimals use the existing `numeric(20,6)` convention. Physical batches and ledger
entries use canonical G, ML or EACH. Compatible movement input units KG/L convert
on the server; incompatible units, fractional pieces and excessive precision fail.

Scoped foreign keys prevent tenant/location/unit mismatches, including individual
containers, opening count references and compensations. Indexes support location,
ingredient, movement type, timestamp, workflow status and retry-key access. SQL
constraints protect non-negative balances and matching before/after deltas.
Database triggers retain append-only movements/events, immutable submitted count
identities and immutable closed checks. Observation amounts cannot be edited;
quality may be changed to NEEDS_REVIEW following a late transaction. A movement
increments its batch revision and invalidates affected historical observations.

Legacy receipt movements are classified PURCHASE_RECEIPT, with their existing
actor, quantity and timestamps. Their balance/reference metadata stays NULL when
it was not originally recorded; the UI explicitly identifies unavailable legacy
snapshots. New receipts record all metadata within the original transaction.
Rejected receipts are audited but never enter retained stock.

Before releasing this code in an environment, review and apply all three migrations
with `npm run db:deploy`, generate the client, then deploy the application. There is
no automatic migration during application startup or build. New screens display
an activation message when their tables do not exist. Do not use the branch test
runner to deploy production.

**Production stock tracking was activated on 18 December 2026.** All three stock
migrations were applied using the configured direct connection after successful
migration testing on a temporary copy of production and 18 passing synthetic
integration tests. Existing inventory and legacy ledger fingerprints were checked
for preservation. The temporary validation branch `fix-stock-activation-20261218`
(`br-frosty-lake-bj2lq85f`) expires on 20 December 2026 at 18:00 UTC.
Production configuration and environment files were left unchanged. Nothing was
committed or pushed.

## Permissions and transaction semantics

All requests derive the user from the existing verified Neon session and the
restaurant from its revalidated selection cookie. Every service transaction
rechecks current organisation membership and restaurant assignment. Client
organisation IDs and acting-user overrides are rejected.

| Operation | Required access |
| --- | --- |
| Read ledger, counts and observations | Owner/admin, or assigned member |
| Create/save/submit/cancel counts | Stock registration permission |
| Record consumption/wastage/expiry | Stock registration permission |
| Approve counts | Owner/admin |
| Record transfers, donations, sales or adjustments | Owner/admin |
| Configure ingredient check frequency | Owner/admin |

Writes enforce the existing same-origin JSON boundary. Restaurant IDs and
expected revisions prevent stale-tab writes. Serializable transactions retry
serialization/deadlock/unique-key races; exhausted conflicts return 409. Unique
request keys are scoped to the organisation/restaurant and bound to actor and
payload. Retrying the same request returns the saved result; changed input with
that key returns 409.

Historical movements dated at or before the latest verified count for their
batch record `affectsStock=false`: that physical count already incorporated the
event. Their before/after current balances are equal, and current quantities are
not reduced/restored twice. The historical quantity, type and timestamp remain
available for investigation, and affected immutable observations are flagged.

Corrections use a new adjustment or a new physical check. Optional
`compensatesMovementId` links an exact opposite quantity for the same batch and
container, at the original event timestamp; the original stays immutable and can
be compensated once. Exact compensation pairs cancel in consumption calculations.
If an intervening physical count already covers them, neither compensation nor
historical recording changes current stock. Physical
reconciliation corrections require a new check rather than reversal of an
approved check. Unpaired stock adjustments retain review flags; exact compensation pairs remain
visible in the ledger and carry a COMPENSATED_MOVEMENT calculation flag.

## Physical count workflow

1. Choose 1–50 ingredients. Snapshot every batch and its available/quarantined
   bulk buckets or individual retained containers, including zero balances.
2. Enter actual quantities in the displayed canonical unit. Filter visible rows
   by ingredient, category, storage or effective expiry; filtering never removes
   hidden rows from the required count set. Wastage/expiry since the previous
   approved count is displayed and has already reduced expected stock.
3. Save incomplete drafts as needed. Submit only when every row has a valid count.
   Submitted physical counts and their server timestamp are frozen.
4. An owner/admin approves. The same serializable transaction records discrepancy
   movements, updates the exact bulk buckets/containers, and creates observations.
   Zero discrepancy does not generate a fake movement.

If any movement, new receipt, batch/container set or expected balance changed
since the snapshot, save/submission/approval rejects it. Cancel and start a fresh
check. Approval never overwrites a newer stock balance. Counts use the submit time
as the physical check instant; approval has its own later timestamp. API clients
cannot invent historical count times. Drafts are online only and not queued by
the PWA. Unsaved count edits receive a browser unload warning.

Container IDs, capacities, disposition and effective deadlines are preserved.
A count above the recorded amount must give a reason (`increaseReason`: `RECORD_WRONG` or
`FOUND`) before it can be submitted, because stock only rises through a delivery, which is
registered separately with its own dates. Quick amounts never exceed the recorded amount.
The reason is kept in the check's audit event and the correction's ledger entry, so it needs
no column. An ingredient can be in only one draft or submitted check at a time; otherwise the
second would start from an out-of-date balance.

Counts cannot exceed original container capacity. Recovered depleted containers
return as OPENED, preserving their existing effective deadline; a count does not
reset shelf life or declare food safe. New physical containers need Add stock.
Quarantined stock is counted separately and cannot be consumed or redistributed.

The Stock outlook screen lists one line per counted ingredient, most urgent first:
out of stock, estimated to run out within 7 days, enough stock but some likely to
expire first, needing review, needing a fresh count, still learning, then enough for
7 days or more. Each line shows the estimated stock now, the run-out day and any
stock past its use-by or likely to pass it unused. Status counts act as filters and
follow the search and category. “May expire unused” counts every line with expired or
expiring stock, whatever its status. Ingredients in stock but never counted are
reported as a number. Opening a line shows that ingredient's illustrated card in a
side panel.

`/api/stock/outlook` reads each ingredient's latest check, the 28-day forecast window
and current batch balances, then filters, sorts and pages (25 per page) on the
server. It does not use the 5,000-observation aggregation of `/consumption`.

The ingredient card leads with the estimated stock now, next to the last count and
its date. Batches past their use-by or likely to expire unused are listed with a link
to Expiry Management, where an action can be planned. No usable stock shows a
prominent “No stock left” alert. Consumption since the previous check is visible on
every card; reductions are estimated consumption after accounting for incoming and
recorded non-consumption movements. The full calculations remain in expandable details.

The graph plots the remaining quantity at each approved check, including baseline,
review and zero counts, using the actual check date and time instead of a weekly
bucket's Monday label. It initially shows the latest 12 checks with an option to
show earlier checks. Date filters on the ingredient timeline use the check's end
timestamp; other API consumers keep whole-observation date semantics. The original
observation intervals are preserved in either view. Approval, receipt and movement
notifications refresh open outlook screens across tabs; returning focus also
refreshes the applied selection. No stock/account data is stored by notifications.

`/consumption?groupBy=ingredient` pages ingredients as complete groups (12 per page), so one ingredient's checks stay in
one place. Totals retain their measurement units and uncertain usage stays flagged.

## Consumption interpretation

For two approved physical checks of the same ingredient/unit:

```
total usage estimate = opening + retained incoming - physical closing
                       - verified non-consumption outgoing
additional estimate = total usage estimate - directly recorded consumption
```

Wastage, expiry, donations, sales, outgoing transfers and adjustment-out are
non-consumption deductions. Purchases, incoming transfers and adjustment-in are
incoming. Rejected receipts, internal retained-bucket changes and physical-check
correction movements are excluded. Movements use the opening-exclusive,
closing-inclusive interval `(opening, closing]`.

Example: 30 kg opening + 10 kg delivered - 32 kg physical closing - 1 kg wastage
= 7 kg total estimate. If 5 kg was directly recorded as consumption, 2 kg remains
an additional estimate. The total stays 7 kg; direct consumption is not subtracted
a second time from total usage or added again by analytics.

The first approved check produces a BASELINE with unknown consumption, not zero
consumption. Subsequent observations use PHYSICAL_BALANCE_V1 and ESTIMATED quality.
Positive unexplained differences are labelled estimates. Negative totals or
additional estimates, stock adjustments and inconsistent movement timelines are
NEEDS_REVIEW and excluded from aggregate usage. Stockout and multi-day flags
remain explicit. Late-recorded movements inside an already observed period flag
that immutable calculation for investigation. Late movements predating the
opening count also flag the next calculation; no silent historical rewrite occurs.

Duration is elapsed time between real count instants. Average/day is a rate over
that whole period. Weekday is populated only if the interval fits one local
calendar day. Calendar aggregation uses the restaurant time zone and Monday-based
weeks. Observations that span daily/weekly bucket boundaries remain in the
separate unallocated list; they are never spread into invented daily amounts.
Custom ranges include only fully contained observations. Baselines/review periods
remain queryable and are never silently included in valid usage sums. Units and
ingredients are always kept separate.

## API reference

All paths start with `/api/stock`. Successful responses have
`Cache-Control: private, no-store`. Decimal values are JSON strings, timestamps ISO
UTC strings. Errors use the existing `{error, fields}` envelope: 401 signed out,
403 unverified/forbidden/origin, 404 inaccessible resource, 409 stale/conflicting
submission, 422 invalid input and 503 unavailable inventory schema.

| Path | Method | Purpose / query parameters |
| --- | --- | --- |
| `/options` | GET | Ingredients, categories, storage, policies, last check and capabilities; `q`, `page` (50 ingredients/page) |
| `/balances` | GET | Batches and containers with current stock revisions; `q`, `productId`, `categoryId`, `storageId`, `expiry=expired\|next7\|unknown`, `page` (25/page) |
| `/movements` | GET | Ledger, 50 lines/page; `q`, `type`, `productId`, `from`, `to`, `page`. A delivery is one line per batch and bucket (`packs` × `packQuantity`); stored entries stay per pack |
| `/movements?packsOf=<line id>` | GET | The pack entries behind one delivery line, oldest first; `page` (50/page) |
| `/movements` | POST | Record validated stock movement |
| `/reconciliations` | GET | Saved sessions; `status`, `page` (25/page) |
| `/reconciliations` | POST | Create snapshot with selected `productIds` |
| `/reconciliations/:id` | GET | Counts, expected/actual quantities, recorded wastage, effective dates and latest 30 audit events |
| `/reconciliations/:id` | POST | SAVE, SUBMIT, APPROVE or CANCEL; approval automatically calculates observations |
| `/consumption` | GET | Original observations, completeness and calendar/custom aggregates; `productId`, `from`, `to`, `period=daily\|weekly\|custom`, `quality=all\|ESTIMATED\|NEEDS_REVIEW\|BASELINE`, `groupBy=ingredient` (12 complete ingredient histories/page), `page` (50 observations/page) |
| `/outlook` | GET | One line per counted ingredient with status, estimated daily use and run-out time, plus status counts; `q`, `categoryId`, `status=out\|soon\|expiring\|waste\|review\|check\|learning\|ok`, `sort=urgent\|name\|oldest`, `page` (25/page) |
| `/surplus` | GET | Every ingredient that may have food left over, with each batch's safe amount, cost, open plan and past-test record, at four levels of trade. Not paged: filters and levels apply in the browser |
| `/usage` | GET | Same ingredient-usage summary contract as `/consumption` |
| `/policies` | PUT | Set `productId`, `frequencyHours` (1–8760, or `null` to let the app decide), `expectedLocationId` |
| `/count-plan` | GET | Today's counts by storage area, with reasons and progress |

`from`/`to` accept explicit time zones, e.g. `2026-12-01T00:00:00Z`.
Aggregation is bounded to 5,000 observations; narrow the range for larger histories.
History remains paginated and persisted for future statistical consumers.

Movement body:

```json
{
  "expectedLocationId": "<restaurant UUID>",
  "requestKey": "<stable request UUID>",
  "batchId": "<batch UUID>",
  "containerId": null,
  "bucket": "AVAILABLE",
  "type": "WASTAGE",
  "quantity": "1.25",
  "unit": "KG",
  "occurredAt": "2026-12-16T10:00:00Z",
  "referenceId": "WASTE-20261216-01",
  "notes": "Recorded preparation waste",
  "expectedRevision": 3,
  "compensatesMovementId": null
}
```

`PURCHASE_RECEIPT` uses the existing `/api/stock-registrations` or stock-import
workflow. `STOCK_RECONCILIATION` is created only by approval. Transfer movements
require a physical reference; they do not implement a paired inter-restaurant
handover workflow. Managers record confirmed incoming/outgoing movements at each
authorised location; new destination lots/containers need existing registration.
Saving/completing an expiry plan or creating an offer still does not record
physical handover or change stock; record actual donation/sale when it happens.

Create-check body:

```json
{
  "expectedLocationId": "<restaurant UUID>",
  "requestKey": "<stable request UUID>",
  "productIds": ["<ingredient UUID>"],
  "notes": "Evening physical stock check"
}
```

Save/submit body (partial rows and NULL quantities are permitted for SAVE):

```json
{
  "expectedLocationId": "<restaurant UUID>",
  "requestKey": "<stable request UUID>",
  "expectedRevision": 1,
  "action": "SUBMIT",
  "items": [{"id": "<count item UUID>", "actualQuantity": "32000"}],
  "notes": "Counted all selected batches"
}
```

APPROVE/CANCEL use the same revision/key contract with an empty `items` array.
Never send client-calculated consumption, previous balances or organisation IDs.

## Verification and synthetic development

`npm run test:stock` covers the example equation, multiple deliveries,
wastage/expiry, donation/sale/transfers, multiple bucket types, negative results,
unit errors, decimal precision, missing drafts, interval boundaries, stockouts,
backdates, direct consumption and multi-day/calendar aggregation.

`npm run test:stock:integration` runs guarded real-Postgres tests covering receipt
compatibility, baseline/period creation, batch/container/expiry preservation,
partial drafts, stale snapshots, duplicate retries/approvals, concurrent depletion,
rollback, roles, cross-organisation/location access, historical immutability,
compensating entries, late-movement flags, policies and query summaries. Fixtures
use synthetic organisations, memberships, products, receipts and counts.

The isolated **schema-only** branch is `dev-stock-engine-synthetic-20261216`
(`br-cold-star-bjor2qkc`) in the existing project. No production rows were copied.
It expires **23 December 2026 at 18:00 UTC**. The runner substitutes only its guarded
host/Auth URL in the child process, leaving `.env*` and production pointers intact.
Synthetic data stays on that disposable branch; append-only audit rows are not
disabled or deleted to clean up fixtures. Repeated tests use new synthetic IDs.

- `node scripts/stock-engine-dev.mjs migrate`: apply repository migrations there.
- `node scripts/stock-engine-dev.mjs test`: integration suite.
- `node scripts/stock-engine-dev.mjs dev`: isolated preview at localhost:3220.
- `node scripts/stock-engine-dev.mjs http-test`: authenticated HTTP smoke checks
  while that preview is running. Set `WORTH_STOCK_HTTP_EMAIL` and
  `WORTH_STOCK_HTTP_PASSWORD` to a verified synthetic branch account assigned to
  a restaurant named `Synthetic…`; the account must have owner/admin access.
  This checks JSON 401s, all seven new/existing protected page renders, stock API
  responses, create/submit/retry/approve/observation flow and origin rejection.
- `baseline` was used once to mark pre-existing schema migrations after schema-only
  branch creation; do not run it against a fresh empty database or production.

Before this branch expires, provision a replacement schema-only branch and update
its explicit guards for further integration testing. Preview Auth users are also
isolated on the synthetic branch.

## Verification results

Verified on 16 December 2026:

- New calculation/validation suite: 20 tests passed.
- Real Postgres synthetic integration suite: 17 scenarios passed (18 TAP tests
  including the parent test), including concurrent and historical-stock cases.
- Existing inventory suites: 80 tests passed.
- Authentication suites, extended to all stock endpoints: 52 tests passed.
- Authenticated HTTP smoke: new stock pages and existing inventory, dashboard,
  expiry and redistribution pages returned 200; unauthenticated stock APIs returned
  JSON 401; the full count/approval/observation flow and origin rejection passed.
- ESLint, TypeScript, Prisma schema validation and production build passed.

The browser host was unavailable and native-browser interaction timed out; full
interactive visual and physical-device checks remain unverified. Authenticated
server rendering and HTTP behaviour were verified separately. Email delivery was
not tested; the verified test identity exists only on the synthetic branch.

## Operational limits and future extension

Physical checks support 50 ingredients, 500 batches and 1,000 count rows per
session. Large histories may require a future workflow to retire verified empty
batches from recurring checks. Checks intentionally reject stock changes while
open; there is no merge/rebase of counts taken while service continues. Save and
submit the count promptly, or restart it after stock changes.

Data completeness reports observation quality and last verified checks; frequency
settings show checks due in the stock-check ingredient list. There are no scheduled
reminders, automatic disposals, daily quantity interpolation or usable-surplus
predictions. Backdated history is flagged rather than automatically restated;
review the audit ledger and establish fresh verified counts. Period totals remain
estimates and should be filtered by quality/stockout before future modelling.

The compact quantity outlook shows daily, weekly and monthly balances using
whole, non-overlapping observations within the last 28 days. The consumption
rate is `sum(weight * consumption) / sum(weight * elapsed time)`, where
`weight = 2^(-age in days / 7)`. Age is measured from each interval's end to the
calculation timestamp. The seven-day half-life is an initial policy rather than a
parameter fitted to kitchen data; predictions still need validation against later
counts. Unequal interval lengths retain their actual elapsed time in the weighted
denominator. The first prediction is
available after three approved checks yield two eligible, positive-duration
intervals, including checks on the same day. There is no minimum one-hour interval
or seven-day wait. Each horizon is an early estimate if history covers less than
seven days or less time than the projection extends. The card shows “Early estimate”
when any horizon is early, with a small per-horizon indication when their maturity
differs. It displays the actual number of checks and elapsed seconds, minutes,
hours or days. Sub-day histories explain that checks close together can
exaggerate a weekly projection; rates always use actual elapsed time, without
inventing a daily interval or capping the calculated consumption. Stockouts and
unreliable observations are excluded. Date/quality-filtered histories show historical
counts without projecting them into the current week.

### Stock now

`stockOutlook` takes the checks plus current balances by batch (`StockNow`). Ledger
balances already equal the last count adjusted by every later movement, so nothing is
replayed. Estimated stock now is the usable balance less the use expected since the
count, after subtracting consumption already recorded since then. Compensated
consumption is ignored. An estimate is normal for 2 days after a count
(`OUTLOOK_FRESH_DAYS`), marked less certain up to 7 (`OUTLOOK_MAX_AGE_DAYS`), and then
replaced by a request for a fresh count.
Until usable intervals cover one day (`OUTLOOK_MIN_HISTORY_DAYS`), a burst of use between
close counts is not treated as a daily rate: stock now stays at the recorded balance, the
list shows “Needs a day of counts”, and no run-out date or expiry warning is given. The
card still shows its early prediction, with a caution. Counts needing review still pause it. With no
usable balance the result is out of stock, however old the count is. Estimates never
change recorded stock.

### Expiry

`fefo.ts` assigns expected use to batches first-expired-first-out. Batches are sorted
by deadline once; a single pass then moves a clock forward as each batch is used up,
reaches its use-by or the period ends. This gives the exact result for a steady rate
in O(b log b) for b batches, without simulating days. Expected use since the count is
assigned the same way, split at each delivery so that stock is not used before it
arrived; that costs one extra pass per delivery since the count.

- Use-by and after-opening deadlines end use. What is left then is a loss.
- Best-before is a quality warning; the stock stays usable.
- Stock with an unknown date is used last and reported separately.
- Held stock is excluded and reported separately.
- Losses appear as warnings within 28 days, from 5% of the batch and one whole piece.
  Smaller ones still reduce the projections.

### Safe to give away

`surplus.ts` answers a different question from the outlook: how much of a batch can
leave without the kitchen running short. Average use is exceeded about half the time, so
the safe amount is the batch less *cautious* use, a level meant to hold 95% of the time.

- Cautious use is the weighted rate plus a one-sided 97.5% Student's t margin on its spread.
- Each past count is replayed as a forecast, using only what was known then, over the
  same number of days. The margin widens to cover 95% of those misses.
- A part day counts as a whole one, because it can contain a full service.
- With several batches, each keeps enough for a busy run starting today or after any
  earlier batch expires. Only use-by stock counts as a backup.
- The result is rounded down to 10 g, 10 ml or a whole piece.

An amount is “proven” only with 28 days of reliable intervals, 10 replayed forecasts, 95%
of them held, no steady growth in use (`MAX_DRIFT`), and no uneven use across several
batches (`MAX_UNEVEN`), so kitchens with sharp weekend peaks rarely qualify with more than
one batch. From 14 days it is shown as unproven, without a button. Before that, or when the count is over 2 days old, no amount is
shown. History is limited to 84 days. Simulated kitchens were used to choose these limits;
they have not been validated against real kitchens, and they assume the oldest stock is
used first. The amount is not a food safety approval.

A proven amount links to Expiry Management with `q=<batch code>&give=<amount>`, which only
fills in a new redistribution plan. The server applies its usual checks, a manager saves
it, and offers cannot exceed the plan. Nothing is reserved or published automatically.

`/analytics/sample` and `/surplus-intelligence/sample` run invented numbers from
`sample-kitchen.ts` through the same code and layouts.
Nothing is saved, so there is no sample data to remove from a database.

### Surplus Intelligence

`/surplus-intelligence` lists the whole kitchen's likely leftovers (`surplusList` in
`queries.ts`), grouped by what to do: give away, use first, count, or keep learning. It
reads the 84-day history only for ingredients the outlook already flags.

- “How busy will you be?” asks `surplusAdvice` for the same batches at 10, 25 and 50%
  higher use from now on. An amount can only shrink. There is no quieter option, because
  it would offer more than the replayed forecasts support.
- Opened and held stock is never offered, since expiry plans accept only unopened stock.
- Bars split stock into likely used, kept back and spare. The parts are rounded like their
  labels so they always add up.
- Costs cover batches with a recorded cost in the restaurant's currency. Others are
  counted as having no cost, never estimated.
- “Plan to give away” saves a `REDISTRIBUTE` plan through `/api/expiry-actions/:id`, with
  its usual checks and manager permission. Stock doesn't change.
- “What stands out” is a set of fixed rules in `surplus-list.ts`, not generated text.

The dashboard's predicted surplus is the number of batches likely to be left over. It
stays “Not available” until at least one ingredient has a usable forecast.

### Projections

Balances start at the estimated stock now and are projected to the next local midnight
(end of today), Monday midnight (end of Sunday), and first-of-month midnight (end of
the current month), respecting the restaurant time zone, DST, leap years and year
rollover. A projection is stock now, less expected use, less batches that expire by
then. The `balance` and `weekEndAt` API fields refer to the weekly projection;
`projections` has all three horizons with their own dates and early flags. A negative
balance represents a possible shortage, never physically negative stock. The display
rounds estimates to two decimal places in kg/l and rounds piece shortages up. Usage
rates for intervals under a day are hidden in the calculation details. These are
conditional quantity estimates: future deliveries, waste and transfers are not
modelled, and the oldest dates are assumed to be used first. They do not establish
usable surplus, service coverage or an order recommendation. Three tabs at the top of the compact
prediction panel are labelled “Early estimate”, “Weekly” and “Monthly”. The first
tab uses the end-of-today prediction. Each tab shows a single amount, target date
and interactive stock runway chart. The green area shows physical stock remaining;
it stops at zero and an amber region marks time after projected depletion. Unmet
demand is shown separately as a shortfall instead of plotting negative physical
stock. Hovering, tapping, dragging or using the date slider reveals a date and
quantity. Arrow keys move through dates, Home/End select boundaries, and the
projected-empty button jumps to the exact zero crossing even for very short
runways. The line starts at stock now and drops where a batch is expected to expire.
Tabs support arrow keys and Home/End and retain the
selection during data refresh. The dated check graph is also smaller; method
details and assumptions are expandable. No schema migration is required.

Expected deliveries, weekday patterns, service scenarios, safety stock and purchase
optimisation can reuse the same observations and quality metadata; those algorithms
remain unimplemented.


## Quick physical counts

Stock-check cards offer Same as recorded, Empty and quarter/half/three-quarter
shortcuts, with the actual quantity on each button. Container fractions refer to
original capacity (returned with the serial by the check detail API); bulk
fractions refer to the displayed recorded balance. Fraction buttons are visual
estimates, not measurements. Piece counts remain whole numbers. Exact input
supports kg/g and litres/ml while storing the existing canonical quantities.
Counts remain separate for each batch, container and available/quarantined bucket.

An explicit Confirm empty action fills only unchecked rows whose recorded balance
is zero within the current filters. It preserves entered values and has Undo;
there is no automatic confirmation on opening a check. All rows must contain
valid quantities before submission. Saved drafts, manager approval, stale-stock
checks and the consumption calculation keep their existing behaviour.


## Count today

`count-plan.ts` decides what to count each day. It is worked out on request and never
stored, so there is no schedule to maintain. Nothing is capped: every due ingredient is
listed, grouped by the storage area holding most of its lots.

- **Every 2 days:** a use-by within 30 days of delivery or 10 days of today, a missing date,
  or a forecast that stock may be left over within 7 days, run out within 2, or needs review.
- **Every 6 days:** everything else, before estimates stop on day 7.
- A manager's own frequency always wins. Only ingredients with stock are listed.
- Each ingredient has a fixed position in the rota, taken from its ID. This spreads counts
  evenly, including after a full stock take and for a new kitchen's long-life food.
  Long-life food that has never been counted is listed on its rota day; if missed then, it
  returns on its next one. Anything counted before stays listed until it is counted.
- Ingredients in a draft or submitted check are left out, so two people are not asked for
  the same food. Starting an area reads the plan again first.
- `nextCountList` takes the most urgent ingredients that fit one check: 50 ingredients,
  500 batches and 1,000 rows. Every batch an ingredient has had counts towards this.

## Choosing ingredients from a large catalogue

The stock-check picker uses a compact, scrollable list with live search,
category filtering and All / Selected views. Search and category
filters run on the server before pagination, in the active restaurant's scope;
they apply across the catalogue rather than only the loaded page. What is due is shown
by Count today, not by the picker.

Pages contain 50 ingredients. Selection retains ingredient IDs and labels across
pages and searches. Select this page adds only the available slots, preserving
other selections; Selected allows reviewing/removing the combined selection.
A check still supports up to 50 ingredients and the existing batch/row limits.
The footer keeps the selection count, Clear and Start check beside the list.
Stale search requests are aborted and rows cannot be selected while showing
results from a previous filter. No schema migration is required.
