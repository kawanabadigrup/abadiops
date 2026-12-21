# Roadmap Pengerjaan Modul FMA (Fuel Management App)

Panduan eksekusi bertahap untuk AI agent. Kerjakan **satu fase dalam satu waktu**. Jangan lanjut ke fase berikutnya sebelum seluruh kriteria selesai (*Definition of Done*) dan pengujian otomatis di fase aktif lulus.

---

## Fase 1: Database schema `fma` & Data Uji

**Tujuan:** Membangun fondasi data, hak akses 5 peran, kalkulasi otomatis, dan deteksi anomali di Postgres/Supabase.

**Cakupan Fitur:** Struktur data untuk FR-01 s/d FR-38, RLS 5 peran (`fuelman`, `pengawas_produksi`, `pengawas_hrga`, `pengawas_fuel`, `admin`), dan audit trail.

**Deliverables:**
- `db/fma/001_schema_dan_tabel.sql` — Tabel `profiles`, `units`, `warehouses`, `fuel_issues`, `fuel_issue_events`, `fuel_receipts`, `app_settings`, `sync_state`, `sync_log`, `accurate_refs`.
- `db/fma/002_rls_dan_kebijakan.sql` — Row Level Security untuk 5 peran + isolasi `service_role`.
- `db/fma/003_trigger_dan_kalkulasi.sql` — Trigger status otomatis sesuai peran, hitung HM naik, L/jam, daftar peringatan anomali (8 jenis peringatan PRD hal. 11–12), dan penguncian data yang sudah masuk Accurate (FR-25).
- `db/fma/004_rpc_aplikasi_dan_worker.sql` — RPC aplikasi (`submit_fuel_issue` idempoten, `approve_fuel_issue`, `approve_fuel_issues`, `reject_fuel_issue`, `cancel_fuel_issue`, `retry_fuel_sync`, `mark_fuel_synced`, `dash_overview`, `monitor_overview`, `liter_presets`) dan RPC worker (`worker_claim_issues` dengan `FOR UPDATE SKIP LOCKED`, dll.).
- `db/fma/dummy.sql` — 5 akun (1 per peran), 8 unit (`EXCA`, `DOZER`, `DT`, `SUPPORT`), 2 gudang (`TU-01`, `FT-01`), dan transaksi contoh.

**Definition of Done (Verifikasi):**
- Migrasi berjalan bersih tanpa error di Postgres.
- Tes otomatis lulus untuk: idempotensi submit, kalkulasi HM bulat & L/jam, 8 skenario peringatan anomali, dan penolakan akses lintas peran oleh RLS.

---

## Fase 2: Cloudflare Worker & Integrasi Accurate Online

**Tujuan:** Membangun jembatan sinkronisasi dua arah yang aman, anti-dobel, dan tahan error dengan Accurate Online.

**Cakupan Fitur:** FR-26, FR-27, FR-28, FR-29, FR-30, FR-31, FR-32, FR-38.

**Deliverables:**
- `workers/fma/` — Struktur Cloudflare Worker + `wrangler.toml`.
- Modul autentikasi Accurate (`Authorization: Bearer`, `X-Api-Timestamp`, `X-Api-Signature` HMAC-SHA256) & rate limiter serial (jeda 140 ms, maks 8 IA per eksekusi).
- Cron job: kirim antrian IA (tiap 1 menit), tarik Receive Item (tiap 5 menit), snapshot stok Accurate (tiap 15 menit), rekonsiliasi hapus RI 35 hari & bersih log (02.15 WIB).
- Mekanisme anti-dobel (cek kode FMA di tanggal sama sebelum kirim ulang) dan backoff retry otomatis (5, 15, 60, 180, 360 menit).
- Endpoint `/api/*`: `sync/run`, `accurate/test`, `accurate/refs`, `accurate/preview-ia`, `accurate/preview-ri`, `admin/users`.
- `tests/fma/fixtures/` — Mock JSON respons Accurate (sukses & error) + unit test Vitest.

**Definition of Done (Verifikasi):**
- Semua unit test Worker lulus dengan mock Accurate (kirim IA, anti-dobel saat timeout, retry bertahap, tarik & update RI).
- Tidak ada kredensial Accurate/Supabase yang di-hardcode di kode sumber.

---

## Fase 3: Offline Engine & Layar Lapangan Inti (L1–L3)

**Tujuan:** Menyelesaikan alur pengisian BBM offline-first di HP dalam 4 ketukan + angka belakang HM (< 30 detik).

**Cakupan Fitur:** FR-01 s/d FR-12, FR-24.

**Deliverables:**
- Penyimpanan lokal IndexedDB (outbox transaksi ber-UUID, cache master unit, gudang, HM terakhir, dan sesi multi-pengguna per perangkat).
- Engine sinkronisasi otomatis (saat buka aplikasi, sinyal kembali, tiap 30 detik online, dan tombol kirim manual) tanpa membuat data dobel.
- Layar **L1** (Masuk), **L2** (Isi BBM: header + tombol Keluar, spanduk status kirim, sumber BBM, grid unit per kelompok, lembar isi dengan 3 tombol liter cepat, keypad, input HM angka belakang, petunjuk HM real-time, waktu & catatan), dan **L3** (Konfirmasi + Cek HM + centang Tersimpan 1,5 detik).

**Definition of Done (Verifikasi):**
- Tes offline lulus: input tersimpan saat tanpa sinyal, bertahan setelah refresh/restart, dan terkirim otomatis atas nama pengisi asli meski akun di HP sudah berganti.
- Tampilan selalu terang, target sentuh `>= 44px`, HM tanpa koma.

---

## Fase 4: Layar Lapangan Lanjutan (L5–L10)

**Tujuan:** Menyelesaikan riwayat, monitoring stok/konsumsi untuk semua peran, dan alur approval Pengawas Fuel di HP.

**Cakupan Fitur:** FR-13 s/d FR-23, FR-25.

**Deliverables:**
- **L5** (Riwayat semua pengisian per hari, filter status geser samping, spanduk data di HP + tombol Kirim) & **L6** (Detail pengisian, jejak koreksi, bukti IA Accurate, tombol Batalkan / Isi ulang).
- **L7** (Monitor BBM: kartu stok & bar oranye `<30%`, rata-rata konsumsi/hari, keluar hari ini, bagian Perlu Perhatian, dan konsumsi + estimasi isi tangki per unit).
- **L8** (Beranda Pengawas Fuel), **L9** (Daftar Menunggu + setujui massal khusus isian tanpa peringatan), dan **L10** (Periksa & Koreksi dengan hitung ulang real-time dan alasan wajib).
- Navigasi bawah dinamis sesuai peran (3 menu untuk non-pengawas, 5 menu + badge jumlah menunggu untuk Pengawas Fuel).

**Definition of Done (Verifikasi):**
- Isian berperingatan tidak bisa dicentang untuk setujui massal di L9.
- Koreksi di L10 menyimpan nilai asli dan mewajibkan alasan.
- Data yang sudah masuk Accurate terkunci dari aksi koreksi/tolak/batal.

---

## Fase 5: Layar Laptop / Kantor (K1–K8) & Siap Go-Live

**Tujuan:** Menyelesaikan dasbor analitik, laporan, transaksi massal, master data, dan pengaturan Accurate untuk Pengawas Fuel & Admin.

**Cakupan Fitur:** FR-33 s/d FR-38.

**Deliverables:**
- Layout panel kiri (`K1–K8` sesuai peran).
- **K1** (Dasbor KPI, grafik keluar vs masuk, stok per gudang, ekspor CSV), **K2** (Laporan per unit + grafik L/jam + ekspor CSV), **K3** (Transaksi server + aksi massal setujui/tolak/kirim ulang Accurate + ekspor CSV), **K4** (Stok FMA vs Accurate, Receive Item, mutasi harian).
- **K5** (Master Unit + tempel/paste dari Excel + cek departemen Accurate), **K6** (Gudang & Sumber BBM + saldo awal), **K7** (Manajemen Pengguna & reset password), **K8** (Pengaturan Accurate, tes koneksi, pratinjau IA/RI, saklar sinkron, log sinkron).
- Pembaruan `.env.example` dan `README-FMA.md` (panduan deploy & checklist go-live).

**Definition of Done (Verifikasi):**
- `npm run build` dan seluruh suite vitest (eksisting + FMA) lulus tanpa error.
- Ekspor CSV, tempel data dari Excel di K5, serta pratinjau IA/RI di K8 berfungsi sesuai kriteria terima PRD.
