# Architecture & Multi-House

Abadi Operation serves four operational houses behind a single neutral entrypoint (`abadiops.com`).

## Three-Layer Architecture

| Layer | Location | Responsibility |
|---|---|---|
| **Gateway (`pintu`)** | `workers/pintu/` | Neutral landing page, token-to-house resolution, and switch control panel (`SaklarDO`). |
| **House Workers & PWAs** | `workers/{kmb,kmbbupr,kmbprojek,sum}/`, `pwa/*/` | Serves 1:1 offline-first PWAs, routes API calls between GAS and Supabase mirror (`cermin_*`), and runs scheduled triggers. |
| **MAR Core (Next.js)** | `src/`, `db/` | Multi-tenant Postgres schema (`db/schema.sql`), domain rules (`src/domain/`), and web/API routes (`src/app/`). |

## Four Operational Houses

House configuration is centralized in `config/rumah.json`:

| House Code | Mirror Schema | Payroll Cut-Off | Worker | PWA Directory |
|---|---|---|---|---|
| `kmbtra` | `kmb` | Day 16 | `workers/kmb/` | `pwa/kmb/` |
| `kmbbupr` | `kmbbupr` | Day 16 | `workers/kmbbupr/` | `pwa/kmbbupr/` |
| `kmbprojek` | `kmb_projek` | Day 26 | `workers/kmbprojek/` | `pwa/kmbprojek/` |
| `sum` | `sum` | Day 1 (calendar) | `workers/sum/` | `pwa/sum/` |

Shared Worker runtime modules live in `workers/bersama/` (including `gas-rumah.js`, `gas-host.js`, `gas-layanan.js`, `gas-simpan.js`, `saklar.js`, and `profil-rumah.js`).

## Fuel Management App (FMA) Isolation

The FMA module is strictly isolated from existing MAR houses:

- **Frontend:** `pwa/fma/` (React 19 + TypeScript + Vite + `vite-plugin-pwa` + Dexie IndexedDB)
- **Database (Planned Phase 1):** Dedicated Postgres schema `fma` (`db/fma/`)
- **Worker (Planned Phase 2):** Dedicated Cloudflare Worker (`workers/fma/`) for Accurate Online synchronization and cron jobs
