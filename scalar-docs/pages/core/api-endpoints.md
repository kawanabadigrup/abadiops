# Next.js API Endpoints

All Next.js API routes live under `src/app/api/`.

## Health & Session

### `GET /api/sehat`
Public healthcheck endpoint (`src/app/api/sehat/route.ts`). Executes a lightweight query against `schema_migrations` without leaking database hostnames, Postgres versions, or raw errors.

Example response:
```json
{
  "ok": true,
  "basisData": "terhubung",
  "migrasi": 12,
  "komit": "lokal"
}
```

### `POST /api/masuk` & `DELETE /api/masuk`
Authenticates a user token (`src/app/api/masuk/route.ts`) via `identitasDariToken` and sets an `httpOnly` session cookie. `DELETE` clears the session cookie.

## Data & Commands

### `GET /api/data?jenis=<type>`
Read endpoint (`src/app/api/data/route.ts`) supporting both Supabase and Apps Script backends (`pakaiAppsScript()`).

### `POST /api/perintah`
Single write endpoint (`src/app/api/perintah/route.ts`) accepting `{ aksi, data, op_id }`, validated with Zod schemas per action:
- Work order lifecycle: `buat_wo`, `approve_l1`, `approve_l2`, `batal_wo`, `reject`, `kembalikan`, `save_override`, `kirim_kerja`
- Transfer & detail: `minta_transfer`, `setujui_transfer`, `tolak_transfer`, `simpan_detail`, `koreksi_meter`, `ganti_panel_meter`
- Admin & catalog: `admin_orang`, `admin_token`, `admin_token_cabut`, `admin_job`, `admin_unit`, `admin_hapus_job`, `admin_hapus_unit`, `admin_faktor`, `admin_tarif`, `admin_setelan`, `impor_katalog`
- Retroactive adjustments: `terapkan_surut`, `terapkan_faktor_surut`, `terapkan_tarif_surut`

## Catalog, Payroll, & GAS Bridge

- **`GET /api/katalog` & `POST /api/katalog`** — Exports job/unit catalogs to `.xlsx` or previews an uploaded `.xlsx` import without writing (writes happen via `/api/perintah` with `impor_katalog`).
- **`GET /api/laporan`** — Exports payroll `.xlsx` reports gated by `may_view_report` (`mode=month|range`).
- **`POST /api/gas`** — Compatibility bridge for legacy GAS-shaped PWA requests (`action`, `token`, `system`, `data`), supporting native Supabase mirror reads (`bacaMyWosSupabase`, `bacaMonitoringSupabase`, `bacaWosByStatusSupabase`).
