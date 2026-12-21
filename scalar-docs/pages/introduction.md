# Getting Started

**Abadi Operation** (`MARProject`) is a multi-tenant maintenance work order, mechanic incentive payroll, and fuel management platform built on **PostgreSQL (Supabase)**, **TypeScript / Next.js 15**, **Cloudflare Workers**, and **offline-first PWAs**.

It replaces legacy Google Apps Script (GAS) + Google Sheets deployments across four operational houses (`kmbtra`, `kmbbupr`, `kmbprojek`, and `sum`) while maintaining strict parity with existing business and payroll rules.

## Design Guarantees

1. **No lost work orders** — every write passes through an idempotent command gateway (`op_id`) or IndexedDB outbox.
2. **No underpaid or double-paid mechanics** — point and IDR calculations are isolated in pure functions, frozen on L2 approval, and backed by immutable audit snapshots.
3. **House isolation** — each house operates in its own Postgres schema, Cloudflare Worker, and PWA bundle behind a single neutral gateway (`abadiops-pintu`).

## Prerequisites

- **Node.js** `>= 22`
- **PostgreSQL** (development and integration tests require port **`5433`**, not `5432` — `tests/muat-env.ts` rejects port `5432` to protect live databases)
- **npm**

## Installation & Setup (MAR Core)

```bash
# 1. Install dependencies
npm install

# 2. Configure local environment (use port 5433 for dev database)
cp .env.example .env

# 3. Apply Postgres schema, seed, and migrations
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/schema.sql -f db/seed.sql
npm run db:migrasi -- --terapkan

# 4. Run unit & integration tests
npm test

# 5. Typecheck and start development server
npm run typecheck
npm run dev
```

## First Working Example

1. Seed sample data and generate a development login token:

```bash
npm run siap
```

2. Verify the application and database health endpoint:

```bash
curl http://localhost:3000/api/sehat
# {"ok":true,"basisData":"terhubung","migrasi":...,"komit":"lokal"}
```

3. Sign in with a token via `/api/masuk` to receive an `httpOnly` session cookie:

```bash
curl -X POST http://localhost:3000/api/masuk \
  -H "Content-Type: application/json" \
  -d '{"token":"<YOUR_TOKEN>"}'
```

## Running the FMA PWA Locally

The **Fuel Management App (FMA)** lives in its own isolated Vite + React 19 PWA package under `pwa/fma/`:

```bash
cd pwa/fma
npm install
npm test
npm run dev
```
