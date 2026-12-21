# Database & Migrations

## Multi-Tenant Core Schema

The primary PostgreSQL schema is defined in `db/schema.sql`, seeded by `db/seed.sql`, and evolved through numbered SQL files in `db/migrasi/`.

- Every core table isolates tenants via `tenant_id`.
- Migrations are applied with:

```bash
npm run db:migrasi -- --terapkan
```

> Note: Running `npm run db:migrasi` without `--terapkan` only prints pending migrations without applying them.

## Port 5433 Safety Guard

Integration tests (`tests/muat-env.ts`) and database reset scripts refuse to run unless `DATABASE_URL` points to port **`5433`**. This prevents destructive test commands (`TRUNCATE work_orders`) from ever touching a production or staging database on port `5432`.

## House Mirror Schemas (`cermin`)

Each operational house maintains a 1:1 mirror of its Google Sheets tables inside its own Postgres schema:

- `db/bersama/` — Shared mirror RPCs (`cermin_baca.sql`, `cermin_tulis.sql`, `cermin_maju.sql`, `cermin_permintaan.sql`, `cermin_log_aktivitas.sql`, `akses_lintas_rumah.sql`)
- `db/kmb/` — KMB TRA mirror tables and native SQL RPCs (`kmb_pending_sql.sql`, `kmb_my_wos_sql.sql`)
- `db/kmb_projek/` — KMB Projek mirror tables and RPCs
- `db/sum/` — SUM V2 mirror tables and native SQL RPCs (`sum_sql.sql`, `sum_my_wos_sql.sql`)
