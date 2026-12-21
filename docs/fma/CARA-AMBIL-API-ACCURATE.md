# Cara Mengambil API Token & Signature Secret Accurate Online

Panduan ini digunakan untuk mendapatkan `ACCURATE_API_TOKEN` dan `ACCURATE_API_SECRET` bagi Worker `workers/fma/` (`abadiops-fma`).

> [!IMPORTANT]
> **Jangan pernah** menyimpan `ACCURATE_API_TOKEN` atau `ACCURATE_API_SECRET` di dalam repo, file `.env` yang di-commit, dokumen, atau kode frontend. Simpan hanya di **Cloudflare Worker Secrets**.

---

## 1. Ambil `ACCURATE_API_SECRET` (Area Developer)

1. Buka **Area Developer Accurate**: `https://account.accurate.id/developer` dan login dengan akun Accurate.
2. Buat aplikasi baru (atau pilih aplikasi yang sudah dibuat untuk **FMA**).
3. Buka detail aplikasi tersebut, lalu salin nilai **Signature Secret**.
   - Nilai ini digunakan untuk `ACCURATE_API_SECRET`.

---

## 2. Ambil `ACCURATE_API_TOKEN` (Database / Store BUPR)

1. Login ke **Accurate Online**, lalu buka **Database / Store BUPR**.
2. Masuk ke menu **Pengaturan** → **API Token** (atau melalui **Accurate Store** → **API Token**).
3. Klik **Buat API Token**, lalu pilih aplikasi yang dibuat pada langkah 1.
4. Pastikan izin (*scope*) yang dibutuhkan aktif, minimal:
   - **Item Adjustment** (Penyesuaian Persediaan)
   - **Receive Item** (Penerimaan Barang)
   - **Item / Stok** (Barang & Jasa / Cek Stok)
   - **Warehouse** (Gudang)
   - **Department** (Departemen)
5. Simpan dan salin **API Token** yang muncul (token biasanya hanya ditampilkan sekali saat dibuat).
   - Nilai ini digunakan untuk `ACCURATE_API_TOKEN`.

---

## 3. Simpan ke Cloudflare Worker Secrets

Jalankan perintah berikut dari folder `workers/fma/`:

```powershell
npx wrangler secret put ACCURATE_API_TOKEN
npx wrangler secret put ACCURATE_API_SECRET
```

Masukkan masing-masing nilai saat diminta oleh `wrangler`.

---

## 4. Verifikasi Koneksi

Setelah Worker di-deploy dan secrets terpasang, uji koneksi Accurate melalui endpoint:

- `POST /api/accurate/test` — memastikan autentikasi (`Bearer` + `X-Api-Timestamp` + `X-Api-Signature`) dan host `api-token.do` berhasil terhubung.
- `GET /api/accurate/refs` — mengambil daftar referensi gudang, barang, dan departemen dari Accurate untuk dicocokkan ke `fma.app_settings` / `fma.accurate_refs`.
