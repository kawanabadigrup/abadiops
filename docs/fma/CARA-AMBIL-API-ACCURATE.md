# Panduan Instalasi & Pengambilan API Accurate Online (FMA Site BUPR)

Panduan ini digunakan untuk menghubungkan **FMA (`abadiops-fma`)** ke **Accurate Online** pada **Database BUPR**.

> [!IMPORTANT]
> - **Jangan pernah** menyimpan `ACCURATE_API_TOKEN` atau `ACCURATE_API_SECRET` di dalam repo, file `.env` yang di-commit, dokumen, atau kode frontend. Simpan hanya di **Cloudflare Worker Secrets**.
> - Proses instalasi aplikasi dan pembuatan API Token di Accurate Online wajib dilakukan oleh akun dengan hak **Administrator** pada **Database BUPR** (jika bukan Administrator, akan muncul pesan `This process require Administrator Access`).

---

## 1. Daftarkan Aplikasi & Ambil `ACCURATE_API_SECRET` (Area Developer)

1. Buka **Area Developer Accurate**: `https://account.accurate.id/developer` dan login.
2. Jika baru pertama kali masuk, isi **Company Name / Developer Entity** (misalnya `AbadiOps` atau `PT Kawan Abadi Grup`), centang syarat & ketentuan, lalu klik **Join now**.
3. Klik **Register New Application**:
   - **Application Name:** `FMA BUPR`
   - **Website / Callback URL:** `https://fma.abadiops.com`
4. Setelah aplikasi tersimpan, buka detail aplikasinya. Di bagian **API Token** akan tampil dua nilai:
   - **App Key** → dipakai untuk meng-install aplikasi ke Database BUPR pada Langkah 2.
   - **Signature Secret** → dipakai untuk **`ACCURATE_API_SECRET`**.

---

## 2. Install Aplikasi & Buat `ACCURATE_API_TOKEN` (Database BUPR)

> Langkah ini **harus** dilakukan dari akun **Administrator Database BUPR** di Accurate Online.

1. Login ke **Accurate Online** dan buka **Database BUPR** (pastikan nama database di pojok kanan atas benar **BUPR**).
2. Buka **Accurate Store** lewat salah satu cara berikut:
   - Klik ikon **kotak warna-warni (`NEW`)** di bar atas sebelah ikon kaca pembesar, **atau**
   - Klik ikon **Roda Gigi (Pengaturan)** di sidebar kiri paling atas → pilih **Accurate Store**.
3. Masuk ke tab **My Applications** → klik **Install Application**.
4. Masukkan **App Key** dari Langkah 1, lalu klik **Install Application**.
5. Pindah ke tab **API Token** → klik **Create API Token**, lalu pilih aplikasi **FMA BUPR**.
6. Pastikan izin (*scope*) berikut aktif:
   - **Item Adjustment** (Penyesuaian Persediaan)
   - **Receive Item** (Penerimaan Barang)
   - **Item** (Barang & Jasa / Cek Stok)
   - **Warehouse** (Gudang)
   - **Department** (Departemen)
7. Simpan dan langsung salin **API Token** yang muncul (token hanya ditampilkan sekali saat dibuat). Nilai ini dipakai untuk **`ACCURATE_API_TOKEN`**.

---

## 3. Simpan ke Cloudflare Worker Secrets (`abadiops-fma`)

Jalankan perintah berikut dari folder `workers/fma/` (atau dari akar repo dengan `--config workers/fma/wrangler.toml`):

```powershell
npx wrangler secret put ACCURATE_API_SECRET --config workers/fma/wrangler.toml
npx wrangler secret put ACCURATE_API_TOKEN --config workers/fma/wrangler.toml
```

Tempel masing-masing nilai saat diminta oleh `wrangler` (atau masukkan lewat Cloudflare Dashboard → Worker **`abadiops-fma`** → **Settings** → **Variables and Secrets**).

---

## 4. Verifikasi Koneksi & Aktivasi di FMA

1. Buka **https://fma.abadiops.com/** dari laptop/desktop dan login sebagai **Admin**.
2. Masuk ke menu **K8 · Accurate**.
3. Pastikan badge status di kanan atas berubah menjadi **`Secret Accurate Terpasang`** (atau cek `GET /api/sehat` menampilkan `"hasAccurate": true`).
4. Klik **Tes Koneksi** untuk memastikan Worker terhubung ke host Accurate dan bisa membaca daftar gudang.
5. Klik **Refresh Referensi** untuk menarik daftar **Departemen** dan **Gudang** asli dari Accurate.
6. Sesuaikan **Parameter Sinkronisasi** (`item_no`, `adjustment_account_no`, `branch_name`, `ri_start_date`, dll.) lalu klik **Simpan Pengaturan**.
7. Uji **Pratinjau IA** dan **Pratinjau RI**. Jika semua sudah sesuai, barulah nyalakan **Saklar Sinkron (`sync_enabled`)** menjadi **ON**.
