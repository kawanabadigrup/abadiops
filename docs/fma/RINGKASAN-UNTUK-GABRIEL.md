# Ringkasan Modul FMA (Fuel Management App) — Untuk Gabriel

Dokumen ini merangkum inti dari [KEPUTUSAN-ARSITEKTUR-DAN-BISNIS.md](file:///d:/marbaru/MARProject/docs/fma/KEPUTUSAN-ARSITEKTUR-DAN-BISNIS.md), [RANCANGAN-LENGKAP.md](file:///d:/marbaru/MARProject/docs/fma/RANCANGAN-LENGKAP.md), dan [ROADMAP.md](file:///d:/marbaru/MARProject/docs/fma/ROADMAP.md), beserta status progres terbaru di repo.

---

## 1. Tujuan & Target v1
Modul **FMA** mengelola pencatatan pengisian BBM alat berat secara **offline-first** dan terintegrasi dua arah dengan **Accurate Online**:
- **Input cepat di lapangan:** target median `<= 30 detik` per transaksi (4 ketukan + angka belakang HM tanpa koma).
- **Sinkronisasi Accurate:** transaksi approved masuk Accurate `>= 99%` dalam 5 menit (`0` Item Adjustment dobel).
- **Kontrol stok:** tarik Receive Item (RI) tiap 5 menit + snapshot stok tiap 15 menit + rekonsiliasi 35 hari pukul `02.15 WIB`, target selisih FMA vs Accurate vs flowmeter = `0 liter`.

---

## 2. Keputusan Arsitektur & Bisnis (Yang Sudah Dikunci)
1. **Isolasi Penuh dari MAR:**
   - Database khusus di **`schema fma`** (tidak menyentuh `kmb`, `kmbbupr`, `kmb_projek`, `sum`, atau `public.cermin_*`).
   - Frontend terpisah di **`pwa/fma/`** (React 19 + TS + Vite + Workbox + Dexie) dan dilayani oleh Worker terpisah **`workers/fma/`** (`abadiops-fma`, domain `fma.abadiops.com`).
2. **Scope v1:** Single-site dulu untuk **Site BUPR**.
3. **Autentikasi:** Supabase Auth terpisah di `schema fma` (`username` + PIN 6 digit / password, email internal `<username>@fma.abadiops.internal`, sesi tersimpan otomatis agar tidak ketik token berulang; mendukung ganti akun di 1 HP).
4. **Approval 2 Tingkat Ketat (`L1 → L2`):**
   - `fuelman` / `pengawas_produksi` / `pengawas_hrga` submit → **`menunggu_l1`**.
   - `pengawas_fuel` approve L1 (`menunggu_l1` → **`menunggu_l2`**), atau jika `pengawas_fuel` submit sendiri → langsung **`menunggu_l2`** (skip L1).
   - `admin` approve L2 **wajib menunggu L1** (`menunggu_l2` → **`disetujui`**) → baru masuk antrean kirim ke Accurate.
   - Transaksi yang sudah `sending` / `synced` ke Accurate **dikunci permanen (FR-25)** di level database.
5. **Keamanan:** `SUPABASE_SECRET_KEY`, `ACCURATE_API_TOKEN`, dan `ACCURATE_API_SECRET` hanya di Cloudflare Worker secrets (nol kredensial di klien/repo).
6. **UI/UX Lapangan:** 100% *light mode only* (kontras tinggi untuk luar ruangan), tombol minimal `44px x 44px`, format ribuan titik Indonesia (`12.358`), HM selalu bilangan bulat tanpa koma.

---

## 3. Arsitektur Teknis Ringkas
- **Database (`db/fma/`):**
  - 10 tabel: `warehouses`, `profiles`, `units`, `fuel_issues`, `fuel_issue_events`, `fuel_receipts`, `app_settings`, `sync_state`, `sync_log`, `accurate_refs`.
  - Aturan bisnis di Postgres: RLS 5 peran, kalkulasi otomatis `hm_prev` / `hm_naik` / `l_per_jam`, **8 deteksi anomali** (`hm_mundur`, `hm_tidak_naik`, `hm_terlalu_cepat`, `hm_terlalu_jauh`, `lph_diluar_batas`, `melebihi_tangki`, `melebihi_stok`, `waktu_masa_depan`), re-evaluasi kronologis untuk data offline susulan, 10 RPC aplikasi, dan 9 RPC eksklusif `service_role` (`worker_claim_issues` dengan `FOR UPDATE SKIP LOCKED`).
- **Cloudflare Worker (`workers/fma/`):**
  - Auth Accurate: `Bearer` + `X-Api-Timestamp` + `X-Api-Signature` (`HMAC-SHA256`), cache host `api-token.do`, rate limiter serial **140 ms**.
  - Cron `* * * * *`: kirim maksimal 8 IA/menit (`ADJUSTMENT_OUT`) + **anti-dobel** (cek `item-adjustment/list.do` saat timeout) + backoff `5 → 15 → 60 → 180 → 360` menit; tarik RI tiap 5 menit; snapshot stok tiap 15 menit; rekonsiliasi 35 hari & bersih log pukul `02.15 WIB`.
  - 6 endpoint `/api/*`: `POST /api/sync/run`, `POST /api/accurate/test`, `GET /api/accurate/refs`, `POST /api/accurate/preview-ia`, `POST /api/accurate/preview-ri`, `GET/POST/PATCH /api/admin/users`.
- **Frontend PWA (`pwa/fma/`):**
  - 9 layar HP (`L1` Masuk, `L2` Isi BBM, `L3` Konfirmasi, `L5` Riwayat, `L6` Detail & bukti IA, `L7` Monitor BBM, `L8` Beranda Pengawas, `L9` Approval massal tanpa peringatan, `L10` Periksa & Koreksi alasan wajib).
  - 8 layar laptop/kantor (`K1` Dasbor, `K2` Laporan unit, `K3` Transaksi & kirim ulang massal + CSV, `K4` Stok FMA vs Accurate, `K5` Master Unit + tempel Excel, `K6` Gudang, `K7` Pengguna, `K8` Pengaturan Accurate).

---

## 4. Status Implementasi Saat Ini (17 Des 2026)

| Bagian | Status | Keterangan |
|---|---|---|
| **Fase 1: Database (`db/fma/`)** | **Selesai (lokal)** | `001`–`004` + `dummy.sql` selesai; lolos uji PGlite (`6/6` di `tests/fma/db.test.ts`). **Belum** dijalankan di Supabase live. |
| **Fase 2: Worker (`workers/fma/`)** | **Selesai (lokal)** | Modul Accurate, Cron, & `/api/*` selesai; lolos uji Vitest mock (`7/7` di `tests/fma/worker.test.ts`) + `wrangler deploy --dry-run`. **Belum** diisi secrets & belum di-deploy versi backend. |
| **Fase 3–4: PWA HP (`L1–L3`, `L5–L10`)** | **Preview live (dummy)** | UI sudah live di `https://fma.abadiops.com` memakai data dummy & Dexie; perlu disambungkan ke Supabase + `/api/*` serta diselaraskan ke status 2 tingkat (`menunggu_l1` → `menunggu_l2`). |
| **Fase 5: Layar Laptop (`K1–K8`)** | **Belum dibuat** | Menunggu integrasi backend atau dikerjakan paralel setelah Supabase `fma` aktif. |

---

## 5. Daftar Hal yang Masih Menunggu Keputusan Gabriel (untuk Go-Live BUPR)
Di [KEPUTUSAN-ARSITEKTUR-DAN-BISNIS.md](file:///d:/marbaru/MARProject/docs/fma/KEPUTUSAN-ARSITEKTUR-DAN-BISNIS.md) §3B–C, poin berikut belum dikunci (sementara memakai default di `fma.app_settings` / `dummy.sql`):
1. **Operasional & Master Unit BUPR:**
   - Transfer antar gudang (Tangki Utama → Fuel Truck): masuk v2 atau ditarik ke v1?
   - Unit dengan Odometer KM (bukan HM): ada atau tidak di v1?
   - Pemetaan unit Excel yang belum jelas (`TL`, `LV04`, `EX03`/`EX04`) & batas wajar L/jam per tipe unit.
2. **Parameter Integrasi Accurate Online BUPR:**
   - Kode barang solar & satuannya (default: `SOLAR` / Liter).
   - Nomor akun biaya BBM (default: `6-1050`).
   - Format nama departemen di Accurate (apakah persis sama dengan no lambung?).
   - Template keterangan & penomoran Item Adjustment (otomatis Accurate atau prefix `FMA-`).
   - Status Approval Penyesuaian Persediaan di Accurate (langsung posting atau perlu approval di Accurate).
   - Kredensial **API Token & Signature Secret** dari Area Developer & Accurate Store BUPR.
