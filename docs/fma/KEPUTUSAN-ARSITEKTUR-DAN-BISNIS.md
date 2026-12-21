# Keputusan Arsitektur & Bisnis — Modul FMA (Fuel Management App)

Dokumen ini adalah sumber kebenaran utama (Single Source of Truth) untuk AI agent dan developer saat menambahkan modul **Fuel Management App (FMA)** ke dalam repositori `abadiops`. Jika terdapat perbedaan antara dokumen PRD FMA (14 Des 2026) dengan kondisi repositori `abadiops`, aturan di dokumen ini yang berlaku.

---

## 1. Guardrails (Batasan Wajib untuk AI Agent)

- **Isolasi Database:** Semua tabel, fungsi (RPC), trigger, dan kebijakan RLS milik FMA WAJIB berada di dalam schema Postgres terpisah bernama `fma`. Dilarang mengubah tabel atau RPC eksisting (`wo`, `tyre`, `payroll`, `cermin`, dll.).
- **Jangan Merusak Fitur Eksisting:** Dilarang memodifikasi logika bisnis, routing, atau test milik modul eksisting `abadiops` kecuali diminta secara eksplisit (misalnya penambahan link navigasi).
- **Tema Tampilan FMA:** Seluruh layar FMA WAJIB selalu mode terang (*light mode only*) dengan kontras tinggi untuk keterbacaan di bawah terik matahari, mengabaikan pengaturan dark mode perangkat.
- **Keamanan Kredensial:** Token Accurate Online (`ACCURATE_API_TOKEN`, `ACCURATE_API_SECRET`) dan `SUPABASE_SECRET_KEY` TIDAK BOLEH pernah dikirim ke frontend/browser. Semua komunikasi ke Accurate Online hanya boleh dilakukan melalui Cloudflare Worker.
- **Aturan Bisnis di Database:** Validasi status berdasarkan peran, penguncian data yang sudah masuk Accurate, dan perhitungan HM/L per jam wajib ditegakkan di level database (RLS, Trigger, RPC), bukan hanya di UI.

---

## 2. Resolusi Konflik Arsitektur (PRD vs abadiops)

> **Catatan:** Isi atau koreksi bagian `[PILIHAN]` di bawah ini sebelum menjalankan AI agent untuk Fase 1.

| Aspek | Di PRD FMA | Di Repo abadiops | Keputusan Final (Kunci Sebelum Build) |
|---|---|---|---|
| **Frontend Stack** | React 19 + Vite + `vite-plugin-pwa` + Dexie | Next.js (`src/app/`) + `src/pwa/` + `public/sw.js` | **Final (Opsi B):** PWA terpisah di `pwa/fma/` (dilayani oleh `workers/fma/` di `fma.abadiops.com`). |
| **Autentikasi** | Supabase Auth (username tanpa email) | Custom token auth (`src/lib/auth.ts`) | **Final:** Supabase Auth terpisah di `schema fma` (`username` + PIN 6 digit / password, di belakang layar `<username>@fma.abadiops.internal`, auto-persist session di perangkat). |
| **Multi-Tenant** | 1 instalasi = 1 site = 1 DB Accurate | Multi-tenant (`kmb`, `kmb_projek`, `sum`) via `tenantRouter.ts` | **Final (v1):** Single-site dulu (**Site BUPR**), terisolasi penuh di `schema fma`. |
| **Worker Accurate** | Cloudflare Worker (API `/api` + Cron tiap menit) | Folder `workers/` sudah tersedia | **Final:** Buat Worker khusus di `workers/fma/` untuk Cron (kirim IA tiap menit, tarik RI tiap 5 menit, stok tiap 15 menit, rekonsiliasi 02.15 WIB) dan endpoint `/api/*`. |

---

## 3. Daftar Keputusan Bisnis (Pertanyaan Terbuka PRD Hal. 22)

AI agent dilarang mengasumsikan poin-poin di bawah ini. Lengkapi nilai `[ISI]` sebelum memulai fase terkait:

### A. Login & Keamanan Lapangan
- [x] **Skema login di HP (L1):** **Supabase Auth (`username` + PIN 6 digit / password, auto-persist session di perangkat)** — pengguna cukup login sekali dan bisa ganti akun saat pergantian shift tanpa mengetik token berulang.
- [x] **Tingkat Approval:** **2 tingkat ketat (`L1` Pengawas Fuel → `L2` Admin):**
  - `fuelman` / `pengawas_produksi` / `pengawas_hrga` submit → status awal `menunggu_l1`.
  - `pengawas_fuel` approve L1 (`menunggu_l1` → `menunggu_l2`), atau submit sendiri → langsung `menunggu_l2` (skip L1).
  - `admin` approve L2 **hanya pada `menunggu_l2`** (wajib menunggu L1, **tidak boleh** bypass `menunggu_l1`) → `disetujui` (masuk antrean Accurate). Admin submit langsung → `disetujui`.

### B. Operasional & Master Data
- [x] **Transfer antar gudang (Tangki Utama → Fuel Truck):** **Tarik ke v1**, dikerjakan setelah Item Adjustment solar terbukti bisa digunakan.
- [x] **Unit dengan Odometer KM (bukan HM):** **Tidak ada di v1** — semua unit *based on HM*.
- [ ] **Kejelasan Unit Excel (`TL`, `LV04`, `EX03`/`EX04`):** `[ISI keputusan pemetaan unit]`
- [x] **Batas wajar L/jam per tipe unit (K5):** **Diambil dari data tersendiri (data pabrikan / data Dept Engineering)** (sementara default: Excavator `20–30`, Dozer `12–22`, Dump Truck `12–18`, Grader `10–16` L/jam).
- [ ] **Batas "belum cukup data" di Monitor BBM (L7):** `< 4` isian dalam 7 hari (default PRD)

### C. Integrasi Accurate Online
- [x] **Kode barang solar & satuannya:** Solar satuan **liter** (di Accurate tercatat **`PCS`**, yang sebenarnya maksudnya adalah liter; kode barang menyusul/cek Accurate).
- [ ] **Nomor akun penyesuaian (biaya BBM):** `[ISI, misal: 6-1050]`
- [x] **Format nama departemen di Accurate:** **Persis sama dengan no lambung** (misal `DT01`).
- [ ] **Template keterangan Item Adjustment:** `[PILIHAN: HM {hm} - {unit} - {code} | Tambah {liter} dan {fuelman}]`
- [x] **Penomoran Item Adjustment:** **Prefix `FMA-`** (misal: `FMA-...`).
- [x] **Status Approval Penyesuaian Persediaan di Accurate:** **Nonaktif (langsung posting setelah di-approve oleh admin)**.
- [ ] **Kredensial API Token & Signature Secret:** Masih dicari / menyusul dari Area Developer & Accurate Store BUPR.

---

## 4. Design Tokens & Aturan UI/UX FMA

Aturan ini wajib diterapkan secara konsisten di **9 layar HP (L1–L3, L5–L10)** dan **8 layar laptop (K1–K8)**:

- **Palet Warna Utama:**
  - Kuning Alat Berat (Aksi utama & unit terpilih): `#F2B400`
  - Baja (Teks utama & kartu gelap): `#1E2A30`
  - Abu Beton (Latar belakang): `#EDEFEA`
  - Putih (Kartu): `#FFFFFF`
  - Grafik Keluar: `#2F6DB3` | Grafik Masuk: `#B57A00`
- **Warna Status** *(Wajib selalu ditemani teks label, tidak boleh warna saja)*:
  - Belum terkirim: Abu-abu
  - Menunggu approval: Kuning muda
  - Disetujui / Masuk Accurate: Hijau
  - Ditolak / Gagal kirim: Merah
  - Peringatan anomali: Oranye
- **Tipografi:**
  - Teks umum: `Barlow`
  - Angka (liter, HM, KPI): `Barlow Condensed`
  - Logo & Kode Unit (plat no lambung): `Russo One`
- **Format Angka & Ergonomi:**
  - Format Indonesia dengan titik ribuan (contoh: `12.358`).
  - HM wajib bilangan bulat tanpa koma di semua layar (termasuk K1, K2, K5, dan keterangan IA).
  - Target sentuh minimal `44px x 44px`, bisa dioperasikan satu tangan di HP.
