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
