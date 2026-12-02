# Worth

See potential. Create opportunity.

Food lifecycle management, predictive waste prevention and community redistribution.
This repository contains the application scaffold, not operational food-safety or stock workflows.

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

Open http://localhost:3000. The starter screen, build and client generation work without database credentials.

## Connect Neon

1. Create/select a Neon **development branch**.
2. Copy `.env.example` to `.env.local`.
3. Set `DATABASE_URL` to the pooled connection string and `DIRECT_URL` to the unpooled connection string, with TLS enabled. Never use a `NEXT_PUBLIC_` prefix for secrets.
4. Review `prisma/schema.prisma`, then run `npm run db:migrate -- --name init` to create and apply the first migration **to that development branch**.
5. Run `npm run db:generate` after schema changes. Commit generated migration files, not the generated Prisma client.

No database has been provisioned or migrated by this scaffold. `getDb()` is server-only and creates the client lazily.
The initial Organisation model is a schema starting point; there are no public database operations.
Authentication, membership checks, tenant policies and tenant isolation tests must precede tenant-data endpoints.
Production migrations use `npm run db:deploy` as a separate release step, never during web startup or build.

## Checks

```sh
npm run lint
npm run typecheck
npm run db:validate
npm run build
npm start
```

`/api/health` checks application liveness only; it does not probe database readiness.

## PWA

The manifest supplies standalone installation metadata and PNG icons. The service worker registers only in production.
Test with `npm run build && npm start` on localhost, or over HTTPS on another device.
Installation controls vary by browser; on iOS use Safari’s Share → Add to Home Screen.
After visiting online and waiting for worker activation, offline navigation displays a generic reconnect page.
Only that public offline page is cached. Application data, API responses and mutations are not cached or queued.
Live stock changes, reservations and approvals will require connectivity.
The worker source is TypeScript (`src/pwa/service-worker.ts`); dev/build scripts generate the browser's JavaScript asset.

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

Next: choose authentication; implement users, organisation memberships and permissions;
then add site-scoped inventory services with audited transactional stock changes.
Keep business rules in server-side services shared by route handlers and the future worker.
Forecasts, expiry alerts and exports will run in a separate TypeScript worker rather than in web requests.
No worker runtime, authentication provider, inventory algorithm or live business data is included yet.

References: [Next.js PWA guidance](https://nextjs.org/docs/app/guides/progressive-web-apps),
[Neon and Prisma](https://neon.com/docs/guides/prisma).
