# Supabase Mirror & Sync

House Workers (`workers/{kmb,kmbbupr,kmbprojek,sum}/`) run the GAS engine over Supabase mirror tables using optimistic concurrency.

## Reading & Writing the Mirror

- **`public.cermin_baca(p_skema, p_hanya, ...)`** — Reads requested sheets and returns `sinkron_at` timestamps per sheet. Native SQL RPCs (`rpc_baca_per_aksi` in `config/rumah.json`) optimize heavy actions such as `api:pull_pending`, `api:pull_my_wos`, `api:pull_approved`, and `web:approvals`.
- **`public.cermin_tulis(p_skema, p_perubahan)`** — Writes changed rows atomically in a single transaction (`workers/bersama/gas-simpan.js`).
  - **Optimistic locking:** If `sinkron_at` changed since `cermin_baca`, it raises `KONFLIK:` (HTTP `409`) so the Worker retries with fresh data.
  - **Write lock:** Non-test schemas (`left(p_skema, 4) <> 'uji_'`) reject writes with `TERKUNCI:` (HTTP `423`) unless enabled in `public.cermin_izin_tulis`.
  - **Cron guard:** `workers/bersama/gas-rumah.js` forces `izinkanRpc: false` on scheduled/write paths so partial read RPCs never truncate full-table mirrors.

## Mirror & Parity Tooling

- `tools/cermin/sinkron.mjs` & `tools/cermin/balik.mjs` — Forward and reverse sheet synchronization scripts.
- `tools/kembar/gas-lokal.mjs` — Runs the exact locked GAS bundle locally against both Google Sheets and Supabase mirror to verify **0 IDR / 0 row differences** before cutover.
