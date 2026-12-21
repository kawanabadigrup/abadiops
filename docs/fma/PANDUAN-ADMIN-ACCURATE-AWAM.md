# Panduan Mudah Menghubungkan Accurate Online ke FMA (Untuk Admin)

Panduan ini ditulis dengan bahasa sederhana supaya bisa langsung diikuti oleh **Admin Accurate Online**, termasuk yang belum terbiasa dengan pengaturan teknis.

---

## Kenapa Muncul Pesan *"This process require Administrator Access"*?

Saat mencoba memasang aplikasi FMA di Accurate Online, muncul pesan tersebut karena **akun yang sedang login masih berupa akun biasa (*Operator*)**, bukan **Administrator**.

Di Accurate Online, hanya akun **Administrator** yang boleh:
1. Memasang aplikasi tambahan (*Install Application*), dan
2. Membuat **API Token** (kunci penghubung ke FMA).

Untuk menyelesaikannya, ada **2 cara**. Pilih salah satu saja:

---

## Opsi A — Admin Langsung Pasang & Buat Kunci (Paling Aman & Disarankan)

Cara ini paling aman karena **tidak perlu mengubah hak akses akun siapa pun**. Admin cukup mengerjakan 5 menit langsung dari akun Administrator-nya.

### Langkah 1: Masuk ke Database yang Benar
1. Login ke **Accurate Online** memakai akun **Administrator**.
2. Buka database yang ingin dihubungkan (pastikan nama database di pojok kanan atas sudah benar, misalnya **BUPR**).

### Langkah 2: Buka Menu Accurate Store
1. Lihat bagian **bar atas** di Accurate Online (di sebelah kanan ikon kaca pembesar/pencarian).
2. Klik ikon **kotak warna-warni bertuliskan `NEW`** *(Accurate Store)*.
   - *Alternatif:* klik ikon **Roda Gigi (Pengaturan)** di menu biru paling kiri atas → pilih **Accurate Store**.

### Langkah 3: Pasang Aplikasi FMA
1. Di halaman Accurate Store, klik tab **`My Applications`** (Aplikasi Saya).
2. Klik tombol **`Install Application`** (Install Aplikasi).
3. Tempel **App Key** yang diberikan oleh tim FMA/developer, lalu klik tombol hijau **`Install Application`**.
4. Tunggu sampai muncul keterangan aplikasi **FMA BUPR** sudah terpasang.

### Langkah 4: Buat API Token (Kunci Penghubung)
1. Masih di halaman Accurate Store, pindah ke tab **`API Token`** (di sebelah kanan `My Applications`).
2. Klik tombol hijau **`Create API Token`**.
3. Pilih aplikasi **FMA BUPR** yang baru saja dipasang.
4. Centang **5 izin** berikut (agar FMA bisa mencatat pemakaian BBM & membaca stok solar):
   - **Item Adjustment** *(Penyesuaian Persediaan)*
   - **Receive Item** *(Penerimaan Barang)*
   - **Item** *(Barang & Jasa / Cek Stok)*
   - **Warehouse** *(Gudang)*
   - **Department** *(Departemen)*
5. Klik **Simpan**.

### Langkah 5: Salin & Kirim API Token
1. Akan muncul kode panjang (**API Token**).
2. **Langsung salin** kode itu karena **hanya ditampilkan satu kali saja** oleh Accurate.
3. Kirim **API Token** tersebut ke tim teknis FMA lewat jalur pribadi (bukan ke grup umum atau file repo), untuk dipasang ke sistem FMA.

> **Tenang, data pembukuan belum berubah:** setelah token dipasang, sinkronisasi otomatisnya masih dimatikan (**OFF**) sampai semua hasil tes koneksi dan pratinjau data dicek bersama.

---

## Opsi B — Beri Akses Administrator Sementara ke Akun Lain

Pilih cara ini hanya jika **Admin tidak sempat memasang sendiri**, dan ingin mengizinkan akun lain (misalnya akun tim IT/lapangan) melakukannya.

### Langkah 1: Naikkan Level Akun ke Administrator
1. Login ke **Accurate Online** memakai akun **Administrator**.
2. Buka database yang dituju (pastikan nama database di pojok kanan atas benar).
3. Klik ikon **Roda Gigi (Pengaturan)** paling atas di menu biru sebelah kiri.
4. Pilih menu **`Pengguna`** (*Users*).
5. Cari dan klik nama akun yang mau diberi akses.
6. Ubah **Level / Tipe Pengguna** dari **`Operator`** menjadi **`Administrator`**.
7. Klik **Simpan**.

### Langkah 2: Minta Akun Tersebut Melanjutkan
1. Pemilik akun tersebut cukup **keluar lalu masuk ulang** ke database Accurate Online (atau tekan refresh `F5`).
2. Ikuti **Langkah 2 sampai Langkah 5 pada Opsi A** di atas.

### Langkah 3: Kembalikan ke Akun Biasa (Disarankan)
Setelah aplikasi terpasang dan **API Token** selesai disalin:
1. Admin masuk kembali ke **Pengaturan (Roda Gigi) → Pengguna**.
2. Klik akun tersebut, ubah kembali dari **`Administrator`** menjadi **`Operator`**.
3. Klik **Simpan**.

*(Token yang sudah dibuat akan tetap aktif dan bekerja walaupun akun tersebut sudah dikembalikan menjadi Operator.)*

---

## Langkah Memasukkan API Token / API Key ke Sistem FMA

Setelah Anda memegang **API Token** dari Accurate Online (dan **Signature Secret** dari Area Developer Accurate), masukkan keduanya ke **Cloudflare Worker `abadiops-fma`** supaya FMA bisa terhubung ke Accurate.

> **Penting:** jangan pernah menulis API Token atau Signature Secret di dalam kode, file `.md`, atau GitHub.

### Cara 1 — Lewat Browser (Dashboard Cloudflare, Tanpa Terminal)
Cocok untuk orang awam karena tinggal klik dan tempel:
1. Buka **https://dash.cloudflare.com** lalu login ke akun Cloudflare tim.
2. Di menu sebelah kiri, klik **Workers & Pages**.
3. Klik Worker **`abadiops-fma`**.
4. Klik tab **`Settings`** → pilih **`Variables and Secrets`** → klik tombol **`+ Add`**.
5. Pastikan **Type** dipilih **`Secret`** (agar nilainya terenkripsi/rahasia):
   - **Variable name:** `ACCURATE_API_TOKEN` → **Value:** tempel **API Token** dari Accurate → klik **`Save` / `Deploy`**.
   - *(Jika belum terpasang)* klik **`+ Add`** lagi, pilih **Type: `Secret`**, isi **Variable name:** `ACCURATE_API_SECRET` → **Value:** tempel **Signature Secret** dari Area Developer Accurate → klik **`Save` / `Deploy`**.

### Cara 2 — Lewat Terminal (Untuk Tim Teknis)
Dari folder utama repo (`abadiops`), jalankan:

```powershell
npx wrangler secret put ACCURATE_API_TOKEN --config workers/fma/wrangler.toml
npx wrangler secret put ACCURATE_API_SECRET --config workers/fma/wrangler.toml
```

Tempel nilai masing-masing saat diminta oleh `wrangler`, lalu tekan Enter.

### Cara Cek Apakah Sudah Terhubung di FMA
1. Buka **https://fma.abadiops.com/** dari laptop/desktop, lalu login sebagai **Admin**.
2. Klik menu **`K8 · Accurate`** di sidebar sebelah kiri.
3. Lihat badge di pojok kanan atas — pastikan sudah berubah menjadi **`Secret Accurate Terpasang`**.
4. Klik tombol **`Tes Koneksi`**:
   - Jika berhasil, akan tampil alamat host Accurate dan contoh daftar gudang.
5. Klik **`Refresh Referensi`** untuk menarik daftar **Departemen** dan **Gudang** asli dari Accurate.
6. Uji **`Pratinjau IA`** dan **`Pratinjau RI`** untuk memastikan format data sudah sesuai.
7. Selama belum siap dipakai penuh, biarkan **Saklar Sinkron** tetap **`OFF`**. Jika semua sudah cocok, barulah nyalakan ke **`ON`**.

---

## Catatan Keamanan Penting
- **App Key** boleh dikirim untuk memasang aplikasi.
- **API Token** dan **Signature Secret** bersifat **rahasia** (seperti password bank). Jangan pernah ditulis di dokumen ini, jangan dikirim ke grup umum, dan jangan dimasukkan ke GitHub/repo.
- Panduan teknis untuk tim developer (pemasangan secret ke Cloudflare Worker) ada di [CARA-AMBIL-API-ACCURATE.md](./CARA-AMBIL-API-ACCURATE.md).
