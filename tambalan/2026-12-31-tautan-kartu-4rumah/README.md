# Tautan mekanik di Monitoring tanpa token yang melihat (keempat rumah) + Monitoring foreman tanpa poin (SUM)

Disiapkan Claude atas permintaan Gabriel, 31 Des 2026, di branch `tautan-kartu-4rumah-20261231` (dari `main` df778ca). Belum dideploy.

## 1. Tautan mekanik (keempat rumah)

**Masalah.** Saat L1/L2 (di SUM juga foreman) membuka mekanik dari Monitoring, alamatnya menjadi `?page=mechanic&token=<mekanik>&back=<token L1/L2>`. Di SUM, tautan kartunya sendiri sudah berisi itu. Kalau tautan atau alamat itu tersalin ke mekanik, mekanik bisa masuk sebagai L1/L2.

**Perubahan** (`workers/<rumah>/gas/gas-kamar.js`, tidak ada di git):
- Tautan dan alamat hanya memuat token mekaniknya.
- Token yang melihat disimpan di `sessionStorage` tab itu (`mar_kembali`) untuk tombol "Kembali ke Monitoring". Hanya berlaku untuk mekanik yang dibuka dari situ, dan dihapus begitu kembali ke Monitoring.
- Server tidak lagi menerima `?back=`.
- SUM: tombol "Kembali ke Monitoring" yang tadinya rusak (`href` kosong) sekarang jalan.

## 2. Foreman dan foreman approver (SUM saja)

**Permintaan Gabriel.** Monitoring dibuka untuk `foreman_approver`, poin di Monitoring hanya untuk L1 dan L2, dan `foreman_approver` tidak lagi melihat menu atau tombol yang pasti ditolak server.

**Perubahan:**
- **Monitoring web** terbuka untuk `foreman_approver`. Dulu menunya tampil, tetapi server mengalihkannya ke Create WO.
- **Poin dan rupiah** di daftar Approved dan rincian WO Monitoring tidak lagi dikirim server ke `foreman` dan `foreman_approver` (`bolehLihatPoin`), jadi bukan sekadar disembunyikan. Untuk L1 dan L2 tidak ada yang berubah.
- **Approvals** untuk `foreman_approver`: menu Dashboard dan Reports serta tombol Override tidak tampil lagi. Label perannya dibetulkan dari "Mechanic".
- **Aplikasi HP** untuk `foreman_approver`: tombol ✏️ Edit di daftar dan rincian WO serta panel Override di kotak Approve tidak tampil lagi. Versi cache naik ke `mar-sum-v56`.
- **Create WO** untuk `foreman` saja: baris `Estimated Points` disembunyikan di kotak Preview (`foreman_approver`, `supervisor`/L1, dan `superintendent`/L2 tidak berubah). Badge hijau `Foreman Approver` juga ditambahkan di navbar Create WO untuk `foreman_approver`.

Monitoring diubah oleh skrip pasang. Approvals (`workers/sum/src/ui-approval.js`) dan aplikasi HP (`pwa/sum/`) sudah ada di branch ini dan ikut tayang saat Worker SUM dideploy, jadi `kompilasi-web-sum.mjs` tidak perlu dijalankan.

Database, env, dan API aplikasi HP tidak berubah.

## Pasang

1. Gabungkan branch ini ke `main`.
2. Dari akar repo, di laptop yang punya `workers/*/gas/gas-kamar.js`:

   ```bash
   node tambalan/2026-12-31-tautan-kartu-4rumah/pasang.mjs
   ```

   - Tambahkan `--periksa` untuk mengecek saja, atau nama rumah (`sum`, `kmb`, `kmbprojek`, `kmbbupr`) untuk rumah tertentu saja.
   - Semua rumah diperiksa dulu. Kalau satu potongan saja tidak cocok, tidak ada berkas yang diubah.
   - Yang sudah terpasang dilewati. Kalau skrip ini pernah dijalankan sebelum bagian 2 ada, jalankan lagi; cukup SUM yang dideploy ulang.
   - Dasarnya versi tayang 31 Des: SUM `607fb3f7`, KMB TRA `cd46cc89`, KMB Projek `72d0087e`, BUPR `46a37890`.
3. Deploy keempat Worker:

   ```bash
   npx wrangler deploy --config workers/sum/wrangler.toml --env=""
   npx wrangler deploy --config workers/kmb/wrangler.toml --env=""
   npx wrangler deploy --config workers/kmbprojek/wrangler.toml --env=""
   npx wrangler deploy --config workers/kmbbupr/wrangler.toml --env=""
   ```

**Cek sesudah deploy.** Masuk sebagai L2, buka Monitoring, buka satu mekanik (SUM: klik kartunya, rumah lain: "Buka →"). Alamatnya tidak boleh memuat `back=`, dan "Kembali ke Monitoring" harus kembali ke Monitoring. Di SUM, masuk sebagai foreman approver: menunya Create WO, Monitoring, Approvals, dan Cancel WO, dan semuanya terbuka. Klik angka Approved di Monitoring, lalu satu WO: tidak ada poin atau rupiah. Sebagai L1, poinnya tetap ada.

**Urutan dengan ganti token.** Deploy ini dulu, baru token L1/L2/foreman diganti. Kalau dibalik, token yang baru bisa ikut tersalin lagi. Tautan lama yang sudah tersebar baru mati setelah tokennya diganti.
