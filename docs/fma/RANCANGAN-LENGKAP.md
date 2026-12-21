# Rancangan Lengkap — Modul FMA (Fuel Management App)

Dokumen ini adalah patokan teknis dan standar kualitas utama (*blueprint*) untuk pengembangan modul **Fuel Management App (FMA)** di repositori `abadiops`, melengkapi [KEPUTUSAN-ARSITEKTUR-DAN-BISNIS.md](file:///d:/marbaru/MARProject/docs/fma/KEPUTUSAN-ARSITEKTUR-DAN-BISNIS.md) dan [ROADMAP.md](file:///d:/marbaru/MARProject/docs/fma/ROADMAP.md).

---

## 1. Visi Kualitas, Target KPI v1, & Guardrails

### Target Keberhasilan v1
| Metrik | Target | Penjamin Teknis |
|---|---|---|
| Median waktu input per transaksi | `<= 30 detik` (4 ketukan + angka belakang HM) | Alur `L2 -> L3`, liter cepat, prefix HM, auto-focus |
| Transaksi approved masuk Accurate | `>= 99%` dalam 5 menit setelah online/approve | Cron tiap 1 menit + backoff retry |
| Item Adjustment dobel di Accurate | `0` | UUID idempoten + anti-dobel cek kode FMA + `FOR UPDATE SKIP LOCKED` |
| Selisih stok FMA vs Accurate | `0 liter` (di luar transaksi non-FMA) | Tarik RI tiap 5 menit + rekonsiliasi 02.15 WIB + snapshot 15 menit |
| Input menunggu approval > 24 jam | `0` | Beranda `L8`, badge navigasi, & filter terlama di atas di `L9` |

### 5 Prinsip Efisiensi & Guardrails Isolasi `abadiops`
1. **Isolasi Penuh Database (`schema fma`):** Semua tabel, trigger, RPC, indeks, dan RLS FMA wajib berada di schema `fma`. Dilarang menyentuh tabel atau RPC modul MAR (`kmb`, `kmbbupr`, `kmb_projek`, `sum`, `public.cermin_*`).
2. **Isolasi Frontend & Worker:** Aplikasi FMA berdiri sendiri di `pwa/fma/` (React 19 + TypeScript + Vite + Workbox + Dexie) dan dilayani oleh `workers/fma/` agar Service Worker & cache offline MAR tidak terganggu.
3. **Aturan Bisnis di Database:** Validasi peran, status awal, perhitungan `HM naik` / `L/jam`, deteksi 8 peringatan anomali, dan penguncian data pasca-Accurate ditegakkan di Postgres (Trigger + RLS + RPC).
4. **Kredensial Nol di Klien:** `SUPABASE_SECRET_KEY`, `ACCURATE_API_TOKEN`, dan `ACCURATE_API_SECRET` hanya tersimpan sebagai Cloudflare Worker secrets.
5. **Light Mode Only & Ergonomi Lapangan:** Kontras tinggi untuk terik matahari (`color-scheme: light only`), target sentuh minimal `44px x 44px`, bisa satu tangan, dan HM selalu bilangan bulat tanpa koma.

---

## 2. Arsitektur End-to-End & Integrasi 1 Pintu `abadiops.com`

```mermaid
flowchart LR
    Pintu["abadiops.com (Pintu)"] -->|Arahkan ke fma.abadiops.com| PWA
    PWA["PWA FMA (pwa/fma) + Dexie Outbox"] -->|Login & RPC RLS (schema fma)| Supa["Supabase (Auth + Postgres fma)"]
    PWA -->|Endpoint /api/* (Cek Login & Peran)| Worker["Cloudflare Worker (workers/fma)"]
    Worker -->|Static Assets (pwa/fma/dist)| PWA
    Worker -->|Service Role RPC (FOR UPDATE SKIP LOCKED)| Supa
    Worker -->|Cron 1m/5m/15m/02.15 WIB + API Token HMAC-SHA256| Acc["Accurate Online (IA, RI, Stok, Refs)"]
```

### Pola Integrasi 1 Link dengan `abadiops.com`
- Pengguna tetap cukup membuka `abadiops.com` sebagai pintu masuk tunggal.
- Pintu `abadiops-pintu` menyediakan tombol/rute menuju `fma.abadiops.com` (atau forwarding via Service Binding ke `workers/fma/`).
- Seluruh aset statis `pwa/fma/dist` dan endpoint `/api/*` disajikan dari **1 domain yang sama** (`workers/fma/`) sehingga bebas masalah CORS dan dapat di-install ke *Home Screen* HP secara terpisah.

---

## 3. Struktur Direktori Lengkap

```text
pwa/fma/                                # Frontend PWA Offline-First (React 19 + TS + Vite)
├── index.html                          # Light mode only + Barlow, Barlow Condensed, Russo One
├── vite.config.ts                      # Vite + vite-plugin-pwa (Workbox)
└── src/
    ├── styles/fma.css                  # Design tokens (#F2B400, #1E2A30, #EDEFEA, status badges)
    ├── types/fma.ts                    # Tipe domain (FmaRole, OutboxIssue, FuelWarning, dll.)
    ├── domain/
    │   ├── kalkulasi.ts                # Format ribuan, gabungHmPrefix, hitungCekHm (8 peringatan)
    │   └── kalkulasi.test.ts           # Unit test Vitest kalkulasi & 8 anomali
    ├── db/fmaDb.ts                     # Dexie IndexedDB (outbox UUID, userSessions multi-user)
    ├── services/syncEngine.ts          # Auto-sync saat buka app, online, tiap 30 detik, & manual
    ├── screens/
    │   ├── L1Masuk.tsx                 # Login username (+ password sesuai keputusan)
    │   ├── L2IsiBbm.tsx                # Isi BBM 4 ketukan + toggle offline + prefix HM
    │   ├── L3Konfirmasi.tsx            # Ringkasan + Cek HM + centang Tersimpan 1,5 detik
    │   ├── L5Riwayat.tsx               # Riwayat semua pengisi per hari + filter geser
    │   ├── L6Detail.tsx                # Detail isian, jejak koreksi, bukti IA, batalkan/isi ulang
    │   ├── L7Monitor.tsx               # Kartu stok, perlu perhatian, konsumsi & estimasi tangki
    │   ├── L8Beranda.tsx               # Beranda Pengawas Fuel
    │   ├── L9Approval.tsx              # Daftar menunggu + setujui massal (tanpa peringatan)
    │   ├── L10Koreksi.tsx              # Periksa & koreksi real-time + alasan wajib
    │   └── kantor/K1..K8               # Layout panel kiri laptop (Dasbor, Laporan, Transaksi, Master)
    └── App.tsx                         # Router & navigasi bawah dinamis sesuai peran

db/fma/                                 # Database Schema `fma` (Fase 1)
├── 001_schema_dan_tabel.sql            # 10 tabel + indeks performa
├── 002_rls_dan_kebijakan.sql           # RLS 5 peran + isolasi service_role
├── 003_trigger_dan_kalkulasi.sql       # Trigger status, HM naik, L/jam, 8 peringatan, kunci IA
├── 004_rpc_aplikasi_dan_worker.sql     # 10 RPC aplikasi + 9 RPC Worker
└── dummy.sql                           # Seed 5 peran, 8 unit, 2 gudang, transaksi contoh

workers/fma/                            # Cloudflare Worker + Static Assets (Fase 2)
├── wrangler.toml                       # Assets ../../pwa/fma/dist, Cron * * * * *, vars
└── src/
    ├── index.js                        # Router /api/* + scheduled() + fallback ASSETS
    ├── auth.js                         # Verifikasi sesi user & cek peran
    ├── supabase.js                     # Klien service_role ke schema `fma`
    ├── accurate/
    │   ├── client.js                   # Auth Bearer + HMAC-SHA256 + rate limiter serial 140 ms
    │   ├── item-adjustment.js          # Kirim IA pengurang + anti-dobel + backoff retry
    │   ├── receive-item.js             # Tarik RI + rekonsiliasi 35 hari (02.15 WIB)
    │   └── stock-refs.js               # Snapshot stok 15 menit + tarik departemen & gudang
    └── routes/
        ├── sync.js                     # POST /api/sync/run
        ├── accurate.js                 # /api/accurate/test, /refs, /preview-ia, /preview-ri
        └── admin-users.js              # /api/admin/users

tests/fma/                              # Pengujian Otomatis
├── fixtures/                           # Mock JSON respons Accurate asli (IA, RI, stok, error)
└── worker.test.ts                      # Unit test Vitest Worker & anti-dobel
```

---

## 4. Rancangan Database (`schema fma`)

### Daftar 10 Tabel & Indeks Performa
| Tabel | Fungsi Utama | Indeks Kunci |
|---|---|---|
| `profiles` | Akun pengguna (`username`, `name`, `role`, `is_active`, `default_warehouse_id`) | Unique `username`, index `role` |
| `units` | Master unit (`code`, `kind`, `display_group`, `accurate_dept`, `tank_capacity`, `min_lph`, `max_lph`, `initial_hm`, `initial_hm_at`, `is_active`) | Unique `code`, index `display_group` |
| `warehouses` | Sumber BBM (`code`, `name`, `kind`, `accurate_warehouse`, `capacity`, `opening_balance`, `opening_date`, `accurate_stock_snapshot`) | Unique `code` |
| `fuel_issues` | Transaksi pengisian BBM (UUID idempoten, `unit_id`, `warehouse_id`, `liter`, `hm`, `filled_at`, `status`, `hm_prev`, `hm_naik`, `l_per_jam`, `warnings`, `correction_original`, `correction_reason`, `sync_status`, `accurate_ia_no`, `accurate_ia_id`, `retry_count`, `next_retry_at`) | Unique `client_uuid`, index `(unit_id, filled_at DESC)`, index `(status, sync_status, next_retry_at)` |
| `fuel_issue_events` | Jejak audit setiap aksi (`submit`, `approve`, `correct`, `reject`, `cancel`, `sync_ok`, `sync_fail`, `mark_synced`) | Index `(issue_id, created_at)` |
| `fuel_receipts` | Baris Receive Item solar dari Accurate (`ri_id`, `ri_no`, `trans_date`, `warehouse_id`, `qty_liter`, `status`, `last_update`) | Unique `(ri_id, line_no)`, index `trans_date` |
| `app_settings` | Konfigurasi Accurate (`item_no`, `adjustment_account_no`, `branch_name`, `project_no`, `description_template`, `hm_tolerance`, `sync_enabled`, `ri_start_date`) | Singleton row |
| `sync_state` | Posisi `lastUpdate` RI, timestamp sinkron terakhir per job | Unique `job_name` |
| `sync_log` | Log sukses/error Worker dengan pelaku & waktu | Index `created_at DESC` |
| `accurate_refs` | Cache daftar departemen & gudang dari Accurate | Unique `(ref_type, ref_name)` |

### Matriks RLS 5 Peran
| Aksi / Data | `fuelman` / `pengawas_produksi` / `pengawas_hrga` | `pengawas_fuel` | `admin` | `service_role` (Worker) |
|---|---|---|---|---|
| Baca master (`units`, `warehouses`, `profiles`) | Ya | Ya | Ya | Penuh |
| Kelola master (`units`, `warehouses`, `profiles`, `app_settings`) | Tidak | Tidak | Ya | Penuh |
| Baca `fuel_issues` & `fuel_receipts` | Ya (semua) | Ya | Ya | Penuh |
| Insert `fuel_issues` via `submit_fuel_issue` | Status awal `menunggu` | Status awal `disetujui` | Status awal `disetujui` | Penuh |
| Batalkan `fuel_issues` (belum disetujui) | Milik sendiri | Semua | Semua | Penuh |
| Approve / Koreksi / Tolak / Retry gagal Accurate | Tidak | Ya | Ya | Penuh |
| Tandai manual *"sudah ada di Accurate"* | Tidak | Tidak | Ya | Penuh |
| Klaim antrean & tulis hasil sinkron (`worker_*`) | Ditolak | Ditolak | Ditolak | **Eksklusif** |

### Trigger Otomatis
1. **Before Insert:** Tetapkan `status = 'disetujui'` jika pembuat `pengawas_fuel`/`admin`, selain itu `'menunggu'`. Hitung `hm_prev`, `hm_naik`, `l_per_jam`, dan 8 peringatan anomali.
2. **Penanganan Data Offline Tidak Berurutan:** Jika isian offline datang dengan `filled_at` lebih lama dari isian yang sudah ada di server, hitung `hm_prev` berdasarkan isian tepat sebelumnya secara kronologis dan evaluasi ulang `hm_prev` pada isian setelahnya yang belum masuk Accurate.
3. **Before Update / Delete (Kunci Data):** Tolak perubahan/penghapusan `unit_id`, `warehouse_id`, `liter`, `hm`, `status` apabila `sync_status IN ('sending', 'synced')` (FR-25).

### Kontrak RPC
- **10 RPC Aplikasi:** `submit_fuel_issue` (idempoten by `client_uuid`), `approve_fuel_issue` (simpan nilai asli + alasan wajib jika ada perubahan), `approve_fuel_issues` (tolak jika ada item berperingatan), `reject_fuel_issue`, `cancel_fuel_issue`, `retry_fuel_sync`, `mark_fuel_synced`, `dash_overview`, `monitor_overview`, `liter_presets` (persentil 20/50/80 dibulatkan ke 10 L, atau 5 L untuk LV/ELF; `< 5` isian pakai default tipe).
- **9 RPC Worker (`service_role` only):** `worker_claim_issues` (`FOR UPDATE SKIP LOCKED`, maks 8 baris), `worker_complete_issue`, `worker_upsert_receipts`, `worker_prune_receipts`, `worker_set_accurate_stock`, `worker_save_refs`, `worker_context`, `worker_set_state`, `worker_log`.

---

## 5. Rancangan Cloudflare Worker & Integrasi Accurate Online

### Autentikasi & Rate Limiter Accurate
- Setiap request ke Accurate memakai header:
  - `Authorization: Bearer <ACCURATE_API_TOKEN>`
  - `X-Api-Timestamp`: epoch milidetik saat ini
  - `X-Api-Signature`: `HMAC-SHA256` hex dari timestamp menggunakan `ACCURATE_API_SECRET`
- Host database diambil dari `api-token.do` dan di-cache di memory/state.
- Worker mengirim request **serial dengan jeda 140 ms** (mematuhi batas Accurate 8 request/detik & 8 proses paralel).

### Pemetaan `item-adjustment/save.do`
- `transDate`: tanggal `filled_at` dalam zona **WIB (`Asia/Jakarta`)** (`dd/mm/yyyy`)
- `description`: template dari `app_settings` (default `HM {hm} - {unit} - {code}`, HM titik ribuan tanpa koma)
- `adjustmentAccountNo`: dari `app_settings`
- `number`: opsional prefix + kode FMA (anti-dobel paling kuat)
- `detailItem[0].itemNo`: kode barang solar
- `detailItem[0].itemAdjustmentType`: selalu `ADJUSTMENT_OUT`
- `detailItem[0].quantity`: `liter`
- `detailItem[0].warehouseName`: `accurate_warehouse`
- `detailItem[0].departmentName`: `accurate_dept` (default `no lambung`)
- `detailItem[0].detailNotes`: template (default `HM {hm}`)

### Jadwal Cron (`* * * * *`), Anti-Dobel, & Anggaran Subrequest
- **Tiap 1 menit:** Klaim maks **8 IA** yang siap kirim (`sync_enabled = true`). Jika koneksi putus tanpa respons, **cari dulu IA berkode FMA di tanggal yang sama** sebelum mengirim ulang (**anti-dobel**). Jika ditolak Accurate, simpan pesan error dan jadwalkan backoff bertahap: **5 → 15 → 60 → 180 → 360 menit** (setelah itu manual dari `K3`). Jika token salah: jeda 15 menit; jika kena rate limit: tunda 1 menit.
- **Tiap 5 menit:** Tarik `receive-item/list.do` (`lastUpdate >= posisi terakhir`) + `receive-item/detail.do` hanya untuk baris barang solar. Hanya RI berstatus disetujui yang menambah stok.
- **Tiap 15 menit:** Ambil snapshot stok per gudang dari `item/get-stock.do` untuk pembanding di `K4` & `L8`.
- **Pukul 02.15 WIB:** Rekonsiliasi RI 35 hari terakhir (hapus yang sudah dihapus di Accurate) + bersihkan `sync_log` lama.
- **Catatan Kuota:** Paket Workers Free memiliki batas `10 ms CPU` dan `50 subrequest` per eksekusi. Saat antrean sering > 8 transaksi/menit atau RI banyak, aktifkan Workers Paid.

### 6 Endpoint `/api/*` & 3 Secrets
- Endpoint (wajib verifikasi JWT/sesi & peran): `POST /api/sync/run`, `POST /api/accurate/test`, `GET /api/accurate/refs`, `POST /api/accurate/preview-ia`, `POST /api/accurate/preview-ri`, `POST /api/admin/users`.
- Secrets di Cloudflare Worker (`wrangler secret put`): `SUPABASE_SECRET_KEY`, `ACCURATE_API_TOKEN`, `ACCURATE_API_SECRET`.

---

## 6. Rancangan Frontend PWA & Ergonomi Lapangan

### Design Tokens (Wajib Konsisten di 17 Layar)
- **Warna:** Kuning Alat Berat `#F2B400`, Baja `#1E2A30`, Abu Beton `#EDEFEA`, Kartu `#FFFFFF`, Grafik Keluar `#2F6DB3`, Grafik Masuk `#B57A00`.
- **Status (Wajib dengan teks label):** Abu (`Belum terkirim`), Kuning muda (`Menunggu approval`), Hijau (`Disetujui` / `Masuk Accurate`), Merah (`Ditolak` / `Gagal kirim`), Oranye (`Peringatan`).
- **Font:** `Barlow` (teks), `Barlow Condensed` (angka), `Russo One` (logo & kode unit).

### Peta 17 Layar
- **9 Layar HP:** `L1` Masuk, `L2` Isi BBM (4 ketukan + angka belakang HM), `L3` Konfirmasi & Cek HM + centang `Tersimpan` 1,5 detik, `L5` Riwayat semua pengisi, `L6` Detail pengisian & bukti IA, `L7` Monitor BBM, `L8` Beranda Pengawas Fuel, `L9` Daftar Menunggu (setujui massal khusus tanpa peringatan), `L10` Periksa & Koreksi (alasan wajib). *(`L4` tidak dipakai).*
- **8 Layar Laptop:** `K1` Dasbor, `K2` Laporan per unit, `K3` Transaksi & kirim ulang massal + CSV, `K4` Stok & penerimaan vs Accurate, `K5` Master Unit (tempel dari Excel + cek departemen Accurate), `K6` Gudang & sumber BBM, `K7` Pengguna & reset password, `K8` Pengaturan Accurate, pratinjau IA/RI, saklar sinkron, & log.

### Perilaku Offline Engine (Dexie)
- Outbox menampung minimal **500 transaksi** tahan restart HP/browser.
- Multi-user di 1 HP: sesi & profil per pengguna tersimpan lokal; tombol `Keluar` di `L2` tidak ditahan oleh outbox; isian offline tetap terkirim atas nama pengisi aslinya.
- Trigger kirim otomatis: saat aplikasi dibuka, saat sinyal kembali, tiap **30 detik** saat online, dan tombol `Kirim` manual di `L2`/`L5`.
- *Batasan iOS:* Safari/iOS tidak mendukung Background Sync, sehingga pengiriman berjalan saat aplikasi dibuka.

---

## 7. Standar Kualitas (Quality Gates) & Gerbang Pilot

1. **Gate Fase 1 (Database):** Migrasi bersih, tes otomatis lulus untuk idempotensi `submit_fuel_issue`, HM bulat & `L/jam`, 8 skenario peringatan, kunci data pasca-Accurate, dan penolakan RLS lintas peran.
2. **Gate Fase 2 (Worker):** Seluruh unit test Vitest lulus terhadap fixture JSON Accurate (termasuk respons asli `receive-item/detail.do` & `item/get-stock.do`), verifikasi anti-dobel saat timeout, dan 0 kredensial hardcode.
3. **Gate Fase 3–5 (PWA):** `tsc --noEmit` & `vite build` bersih, tes offline & multi-user lulus, tombol massal `L9` memblokir item berperingatan, ekspor CSV & tempel Excel `K5` berfungsi, dan UI 100% light mode.
4. **Gate Pilot Lapangan (Minggu 4 -> Minggu 5 Go-Live):**
   - Pilot **1 fuel truck, 1 shift** berjalan paralel dengan pencatatan lama.
   - Syarat Go-Live penuh: selisih stok **FMA vs Accurate vs flowmeter = 0 liter selama 5 hari berturut-turut**.
