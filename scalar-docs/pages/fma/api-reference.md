# FMA REST API & OpenAPI Reference

Dokumen ini merangkum REST API resmi Cloudflare Worker **`abadiops-fma`** (Site **BUPR**).

- **Live OpenAPI 3.1 JSON:** `https://fma.abadiops.com/api/openapi.json`
- **File OpenAPI di repo:** `scalar-docs/openapi/fma.openapi.json`
- **Sumber spesifikasi:** `workers/fma/src/openapi.js`

## Autentikasi

1. Panggil `POST /api/auth/login` dengan `{ "username": "...", "password": "..." }`.
2. Worker memetakan `username` ke `<username>@fma.abadiops.internal` lalu melakukan autentikasi ke Supabase Auth.
3. Kirim header berikut pada seluruh endpoint terproteksi:
   ```http
   Authorization: Bearer <access_token>
   ```
4. Seluruh endpoint transaksi harian (`issues`, `refs`, `units/:id/presets`, `dashboard`, `monitoring`) diteruskan dengan **JWT pengguna** (`asUser(jwt)`) sehingga `auth.uid()`, `fma.current_role()`, dan RLS di PostgreSQL schema `fma` berjalan secara native.

## Matriks Akses Peran

| Peran | Submit BBM | Approval L1 | Approval L2 | Tolak/Batal | Sinkron Manual | Accurate & Admin Users |
|---|---|---|---|---|---|---|
| `fuelman` | Ya | Tidak | Tidak | Batal milik sendiri (sesuai FR-25) | Tidak | Tidak |
| `pengawas_produksi` | Ya | Tidak | Tidak | Batal milik sendiri (sesuai FR-25) | Tidak | Tidak |
| `pengawas_hrga` | Ya | Tidak | Tidak | Batal milik sendiri (sesuai FR-25) | Tidak | Tidak |
| `pengawas_fuel` | Ya | Ya (`menunggu_l1` → `menunggu_l2`) | Tidak | Ya | Ya | Tidak |
| `admin` | **Tidak (403)** | Tidak (wajib tunggu L1) | Ya (`menunggu_l2` → `disetujui`) | Ya | Ya | Ya |

## Daftar Endpoint

### System
- `GET /api/sehat` — Status layanan, Supabase, dan Accurate.
- `GET /api/openapi.json` — Spesifikasi OpenAPI 3.1 (JSON).

### Auth
- `POST /api/auth/login` — Login username + PIN/password.
- `GET /api/me` — Profil pengguna aktif.

### Refs & Overview
- `GET /api/refs` — Daftar `units` dan `warehouses` aktif.
- `GET /api/units/:id/presets` — 3 preset liter cepat (`fma.liter_presets`).
- `GET /api/dashboard?days=7` — Ringkasan dashboard (`fma.dash_overview`).
- `GET /api/monitoring` — Monitoring stok & anomali unit (`fma.monitor_overview`).

### Issues & Approvals
- `GET /api/issues?status=&unit_id=&warehouse_id=&limit=50&offset=0` — Daftar pengisian BBM.
- `POST /api/issues` — Submit pengisian BBM baru (idempoten per `client_uuid`; peran `admin` ditolak `403`).
- `POST /api/issues/bulk-approve` — Approve massal item tanpa peringatan sesuai tingkat peran.
- `GET /api/issues/:id` — Detail transaksi & daftar `events`.
- `POST /api/issues/:id/approve` — Approve tunggal (koreksi opsional wajib `correction_reason`).
- `POST /api/issues/:id/reject` — Tolak transaksi (wajib `reason`).
- `POST /api/issues/:id/cancel` — Batalkan transaksi (mengikuti kunci FR-25).
- `POST /api/issues/:id/retry-sync` — Jadwalkan ulang sinkronisasi Accurate.
- `POST /api/issues/:id/mark-synced` — Tandai manual sudah masuk Accurate (khusus `admin`, wajib `accurate_ia_no`).

### Sync, Accurate, Admin Users & Master Data
- `POST /api/sync/run` — Sinkron manual (`mode`: `all` | `ia` | `ri` | `stock`).
- `POST /api/accurate/test` — Tes koneksi Accurate Online.
- `GET /api/accurate/refs?refresh=1` — Daftar department & warehouse Accurate.
- `POST /api/accurate/preview-ia` — Preview payload Item Adjustment.
- `POST /api/accurate/preview-ri` — Preview baris SOLAR dari Receive Item.
- `GET / POST /api/admin/users` — Daftar dan buat akun pengguna FMA.
- `PATCH /api/admin/users/:id` — Perbarui profil atau reset PIN/password pengguna.
- `GET / POST /api/admin/units` — Daftar dan tambah unit alat berat.
- `PATCH /api/admin/units/:id` — Perbarui unit alat berat.
- `GET / POST /api/admin/warehouses` — Daftar dan tambah gudang / fuel truck.
- `PATCH /api/admin/warehouses/:id` — Perbarui gudang / fuel truck.
- `GET / PATCH /api/admin/settings` — Baca dan perbarui pengaturan aplikasi & Accurate.

## Contoh Alur Cepat

```bash
# 1. Login
curl -X POST https://fma.abadiops.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"fuelman1","password":"PIN_6_DIGIT"}'

# 2. Submit pengisian BBM (idempoten per client_uuid)
curl -X POST https://fma.abadiops.com/api/issues \
  -H "Authorization: Bearer ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "client_uuid":"11111111-1111-4111-8111-111111111111",
    "unit_id":"22222222-2222-4222-8222-222222222222",
    "warehouse_id":"33333333-3333-4333-8333-333333333333",
    "liter":120,
    "hm":12358,
    "filled_at":"2026-12-21T06:00:00Z",
    "notes":"Pengisian shift pagi"
  }'
```
