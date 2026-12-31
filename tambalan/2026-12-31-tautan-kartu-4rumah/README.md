# Monitoring: tautan mekanik tidak lagi membawa token yang melihat (keempat rumah)

Disiapkan Claude atas permintaan Gabriel, 31 Des 2026, di branch `tautan-kartu-4rumah-20261231` (dari `main` df778ca). Belum dideploy.

**Masalah.** Saat L1/L2 (di SUM juga foreman) membuka mekanik dari Monitoring, alamatnya menjadi `?page=mechanic&token=<mekanik>&back=<token L1/L2>`. Di SUM, tautan kartunya sendiri sudah berisi itu. Kalau tautan atau alamat itu tersalin ke mekanik, mekanik bisa masuk sebagai L1/L2.

**Perubahan** (`workers/<rumah>/gas/gas-kamar.js`, tidak ada di git):
- Tautan dan alamat hanya memuat token mekaniknya.
- Token yang melihat disimpan di `sessionStorage` tab itu (`mar_kembali`) untuk tombol "Kembali ke Monitoring". Hanya berlaku untuk mekanik yang dibuka dari situ, dan dihapus begitu kembali ke Monitoring.
- Server tidak lagi menerima `?back=`.
- SUM: tombol "Kembali ke Monitoring" yang tadinya rusak (`href` kosong) sekarang jalan.

Halaman lain, API, PWA, database, dan env tidak berubah.

## Pasang

1. Gabungkan branch ini ke `main`.
2. Dari akar repo, di laptop yang punya `workers/*/gas/gas-kamar.js`:

   ```bash
   node tambalan/2026-12-31-tautan-kartu-4rumah/pasang.mjs
   ```

   - Tambahkan `--periksa` untuk mengecek saja, atau nama rumah (`sum`, `kmb`, `kmbprojek`, `kmbbupr`) untuk rumah tertentu saja.
   - Semua rumah diperiksa dulu. Kalau satu potongan saja tidak cocok, tidak ada berkas yang diubah.
   - Dasarnya versi tayang 31 Des: SUM `607fb3f7`, KMB TRA `cd46cc89`, KMB Projek `72d0087e`, BUPR `46a37890`.
3. Deploy keempat Worker:

   ```bash
   npx wrangler deploy --config workers/sum/wrangler.toml --env=""
   npx wrangler deploy --config workers/kmb/wrangler.toml --env=""
   npx wrangler deploy --config workers/kmbprojek/wrangler.toml --env=""
   npx wrangler deploy --config workers/kmbbupr/wrangler.toml --env=""
   ```

**Cek sesudah deploy.** Masuk sebagai L2, buka Monitoring, buka satu mekanik (SUM: klik kartunya, rumah lain: "Buka →"). Alamatnya tidak boleh memuat `back=`, dan "Kembali ke Monitoring" harus kembali ke Monitoring.

**Urutan dengan ganti token.** Deploy ini dulu, baru token L1/L2/foreman diganti. Kalau dibalik, token yang baru bisa ikut tersalin lagi. Tautan lama yang sudah tersebar baru mati setelah tokennya diganti.
