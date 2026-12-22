# Paket 21 Des 2026 untuk keempat rumah

Disiapkan Claude atas permintaan Gabriel, 21–22 Des 2026, di branch `paket-4rumah-20261221` (dari `main` 9dbd399). Belum dideploy.

| # | Perbaikan | Yang terasa |
|---|---|---|
| 1 | Export payroll hanya memuat periodenya | Export tidak lagi kehabisan memori (KMB TRA gagal 3 kali, 21 Des 11.29–11.31) |
| 2 | Status false | Orang yang keluar atau mutasi hilang dari Create WO dan daftar lain, tetap muncul di payroll. Ada kolom Status di payroll |
| 3 | Unit Factor WO Others | Isiannya hilang dari web dan HP, pengalinya 1 |
| 4 | Nomor ID berurutan (TRA, Projek, BUPR) | Poin anggota tim tidak hilang lagi saat approve L2 |
| 5 | Pemilih nomor WO tanpa jam (keempat rumah) | Tidak ada lagi nomor WO berbentuk `WO-20261221-320-215` |
| 6 | Pengaman poin tim (TRA, Projek, BUPR) | Kalau poin satu anggota tim tetap gagal tertulis, ditulis ulang; kalau masih gagal, tercatat di AuditLogs |
| 7 | Approve Projek & BUPR muat sebagian (seperti TRA dan SUM) | Approve tidak lagi memuat seluruh riwayat poin, approval, dan arsip; Projek 800 → 250 ms |

## Pasang

1. Ambil branch ini: `git fetch origin && git checkout paket-4rumah-20261221`, atau gabungkan ke `staging`. Semua perubahan berkas yang ada di git sudah ter-commit di branch ini.
2. Pasang bagian `gas-kamar.js` (tidak ada di git karena repo publik; dikirim terenkripsi). Dari akar repo:
   ```bash
   node tambalan/2026-12-21-paket-4rumah/pasang-gas.mjs <jalur abadiops.env>
   ```
   - Kuncinya `PAKET_GAS_KUNCI` di `abadiops.env` yang dikirim Gabriel.
   - Tambahkan `--periksa` untuk mengecek saja.
   - Semua patch diperiksa dulu; kalau satu saja tidak pas, tidak ada berkas yang diubah.
   - Akhir baris `gas-kamar.js` (CRLF dan LF bercampur) dijaga.
   - Dasarnya `gas-kamar.js` yang tayang 21 Des 15.01: TRA `13445132`, SUM `7d1dbb15`, Projek `a6a7a899`, BUPR `807f8a22`.
3. Jalankan `db/bersama/cermin_baca_payroll.sql` di Supabase Gedung 1. Isinya satu fungsi baca, tidak mengubah data, dan aman diulang.
4. Coba di staging, lalu deploy keempat Worker.

Urutan 3 dan 4 bebas. Selama fungsinya belum ada, export payroll memuat data utuh seperti sekarang.

## 1. Export payroll

**Penyebab.** `run:generatePayrollReport` memuat seluruh riwayat (TRA: 65 ribu baris poin, 40 ribu approval, 21 ribu WO arsip) untuk satu periode. Karena daftar sheet-nya tidak ada di `sheet_per_aksi`, isolate baru juga mengulang sampai 4 kali. SUM punya masalah yang sama, hanya belum sampai gagal.

**Perubahan** (semuanya di git, rumus payroll tidak disentuh):
- `db/bersama/cermin_baca_payroll.sql`: RPC baru, dipakai keempat rumah. Hanya mengirim WO di sekitar periode beserta poin, approval, dan rincian skornya.
- `config/rumah.json`: `gas.payroll` (fungsi dan RPC) dan daftar sheet export payroll per rumah.
- `workers/bersama/gas-rumah.js`: `rentangPayroll` dan `bacaCerminPayroll`.
- `workers/bersama/gas-layanan.js`: pemformat tanggal dipakai ulang (tadinya dibuat baru di setiap sel, lebih dari separuh CPU), dan data tidak disalin berkali-kali.
- `workers/bersama/xlsx.js`: XML dikompres sambil disusun.
- `tests/payrollRentang.test.ts`: 11 uji baru.

**Pengaman**
- Rentang data dihitung dari `payroll.cutoff` di profil, lalu dicocokkan dengan periode yang ditulis kode GAS. Kalau tidak cocok, data dimuat ulang lebih lebar dan log mencatat `payroll_rentang_longgar`. Artinya `payroll.cutoff` perlu disamakan; angkanya tetap benar.
- Sheet yang dimuat sebagian tidak pernah ditulis. Kalau kode mencoba menulis, pekerjaan diulang dengan data utuh.
- RPC gagal atau belum ada: data dimuat utuh, log mencatat `baca_payroll_gagal`.

**Hasil ukur**

| | Kode tayang | Kode baru |
|---|---|---|
| TRA Des, heap minimum di `workerd` | gagal di 200 MB | berhasil di 72 MB |
| SUM Nov, heap minimum di `workerd` | gagal di 128 MB, berhasil di 160 MB | berhasil di 36 MB |
| TRA Des, CPU di laptop | 69 dtk | 8 dtk |
| SUM Nov, CPU di laptop | 20 dtk | 3 dtk |

Batas memori Worker 128 MB. Dua belas berkas (TRA Nov, Des, Jan; SUM Okt, Nov, Des; Projek dan BUPR Nov, Des; dua rentang tanggal) dibandingkan sel demi sel: 1,74 juta sel identik, termasuk format dan warna. Total dan rincian per orang sama dengan export kode lama.

## 2. Status false

- `is_active` FALSE: tidak muncul di Create WO, ganti tim, monitoring, papan peringkat, dan daftar pilihan lain, tetapi **tetap di payroll**.
- `is_active` kosong dianggap TRUE.
- Payroll mendapat kolom terakhir **Status**: Aktif, Tidak aktif, Akun uji coba, atau Tidak terdaftar (KMB kolom I, SUM kolom H), dan keterangan di A5. Kolom lain dan sheet Detail WO tidak bergeser.
- Akun uji tetap dibuang dari payroll TRA, BUPR, dan Projek. Di SUM ikut muncul dengan label.
- Siapa yang dihitung dan rumus rupiah tidak berubah.
- KMB Projek sebelumnya tidak punya penyaring sama sekali: orang FALSE masih muncul di Create WO.

## 3. Unit Factor WO Others

- Keputusan Gabriel: isiannya dihapus dari tampilan. Pekerjaan yang lebih berat dinyatakan lewat **Base Points**.
- Faktornya 1, kecuali `Config_Units` punya baris `unit_id = OTHERS`. Faktor yang dikirim HP atau web versi lama diabaikan server.
- WO yang sudah di-approve dibiarkan. KMB TRA yang selama ini menghitung 1 sudah benar.
- Cache PWA naik: `mar-v98`, `mar-sum-v54`, `mar-projek-v19` (Projek), `mar-projek-v9` (BUPR).
- Di TRA ada 2 WO Others menunggu approve dengan faktor bukan 1: WO-20261128-331 (2) dan WO-20261220-739 (1,1). Keduanya tetap dihitung 1.

## 4. Nomor ID berurutan (ditambahkan 22 Des)

**Masalah.** Jam Worker tidak berjalan selama satu permintaan, jadi semua ID dalam satu approve mendapat waktu yang sama. `generateId` hanya menambahkan 3 angka acak, sehingga dua anggota tim bisa mendapat ID poin kembar. `appendRow` lalu melewati baris kedua karena dianggap kiriman ganda: poinnya tidak tercatat dan tidak ada galat.

**Kejadian.** KMB Projek: WO-20261209-976 dan WO-20261215-541. Sejak pindah ke abadiops, 353 dari 353 WO bertim di Projek memakai waktu yang sama untuk seluruh anggotanya.

**Perbaikan.** `generateId` di KMB TRA, Projek, dan BUPR memakai rumus SUM (perbaikan Raka 7 Des): kalau waktunya sama, angkanya berurutan, bukan acak. SUM tidak diubah.

**Uji.** Approve L2 kedua WO diulang di memori dengan jam dibekukan dan angka acak dipaksa kembar (`alat-uji/uji-id-kembar.mjs`). Kode tayang hanya mencatat 1 dari 3 anggota tim; kode baru mencatat ketiganya.

**Data sudah dikoreksi (22 Des, atas izin Gabriel).** Dua baris poin yang hilang ditambahkan ke `kmb_projek` MechanicPoints lewat `public.cermin_tulis`, dengan catatan di AuditLogs (aksi `koreksi_poin_hilang`). Tidak perlu dipasang lagi.

## 5. Pemilih nomor WO tanpa jam (ditambahkan 22 Des)

**Masalah.** `pickCleanWoBase` (create web dan batch, keempat rumah) dan `_nomorWoUnik` (create satuan dari HP; TRA, Projek, BUPR) memanggil `generateWoNumber()` berulang dan mengandalkan `Utilities.sleep(2)` supaya angka milidetiknya berganti. Di Worker jam beku dan `sleep` tidak berbuat apa-apa, jadi nomor yang SAMA dicoba 50–100 kali.
- `pickCleanWoBase` lalu menempelkan 3 angka acak **tanpa memeriksa** apakah sudah dipakai.
- `_nomorWoUnik` memperpanjang nomornya (diperiksa, tapi bentuknya aneh).

Sejak pindah ke abadiops sampai 21 Des: KMB TRA 119 nomor seperti `WO-20261221-320-215`, SUM 30, Projek 2, BUPR 2. Belum ada yang kembar persis.

**Perbaikan.** Fungsi baru `_nomorWoKe_` menggeser kandidat satu per satu (148, 149, 150, …), sehingga ke-1000 nomor hari itu dicoba berurutan tanpa bergantung pada jam. Nomor panjang hanya dipakai kalau 1000 nomor itu habis, dan kini juga diperiksa.

**Uji.** `alat-uji/uji-nomor.mjs` menjalankan kedua pemilih dengan jam beku di keempat rumah. Kode tayang menghasilkan `WO-20261222-998-309`; kode baru `WO-20261222-999`, dan nomor yang sudah dipakai tidak pernah terpilih.

## 6. Pengaman poin tim (ditambahkan 22 Des)

Lapisan kedua di `awardPointsToMechanics` (KMB TRA, Projek, BUPR), supaya kehilangan poin tidak pernah diam-diam lagi, apa pun penyebabnya:
1. ID baris poin tidak boleh sama dengan ID lain yang dibuat dalam approve yang sama. Kalau sama, dibuat ulang.
2. Sesudah menulis, setiap anggota tim diperiksa punya baris poin untuk WO itu. Yang belum ada ditulis ulang sekali.
3. Kalau masih gagal, dicatat di AuditLogs dengan aksi `poin_tim_tidak_lengkap` (berisi `belum_tertulis`), dan nilai kembalinya memuat `belumTertulis`.

TRA memakai pencarian `_queryRowsByCol` yang sama dengan pemeriksaan anti-dobel, jadi sheet poin tetap dimuat sebagian saat approve. SUM tidak diubah, karena menulis poin seluruh tim dalam satu `setValues`.

**Uji** (`alat-uji/uji-penjaga.mjs`, `alat-uji/uji-approve-worker.mjs`), dengan jam dibekukan:

| Kode | Angka acak berpasangan kembar | Angka acak selalu sama |
|---|---|---|
| Tayang | 2 dari 3 poin tertulis, tanpa jejak | 1 dari 3, tanpa jejak |
| Rumus ID lama + pengaman | 3 dari 3 | 1 dari 3, **tercatat di AuditLogs** |
| Paket ini (nomor 4 + 6) | 3 dari 3 | 3 dari 3 |

Approve L2 KMB TRA lewat jalur Worker utuh: tetap 1 putaran, MechanicPoints tetap dimuat sebagian, 3 dari 3 poin tertulis.

## 7. Approve KMB Projek & BUPR memuat sebagian (ditambahkan 22 Des)

**Masalah.** Approve L1/L2 di Projek dan BUPR memuat Approvals, MechanicPoints, ScoringSnapshots, WorkOrderTeam, dan WorkOrders_Archive utuh. TRA dan SUM sudah memakai `sheet_jarang_wo` (baris WO itu saja). Hari ini masih kecil, tapi tumbuh seperti TRA dulu.

**Perbaikan** (meniru TRA, perubahan Raka):
- `config/rumah.json` kmbprojek & kmbbupr: `sheet_jarang_wo` dan `sheet_per_aksi` untuk `run:handleSupervisorApprove`, `run:handleSuperintendentApprove`, `tulis:approve_l1`, `tulis:approve_l2`. Isinya sama dengan KMB TRA.
- `gas-kamar.js` Projek & BUPR: `_queryRowsByCol` disalin dari TRA dan dipakai di `getTeamMembers`, `pingTeamOfWo`, `tulisApprovalSekali`, `tulisSnapshotSekali`, dan `awardPointsToMechanics`.
- Pencarian arsip di `_archiveWorkOrderLocked` diberi `matchCase(true)`, seperti TRA.
- **DEDUP GUARD di `appendRow` (hanya Projek & BUPR) melewati ID yang baru dibuat `generateId` dalam eksekusi yang sama** (`_idBaruIni`). Untuk ID baru, pemeriksaan itu tidak pernah berguna: ID itu belum mungkin ada, kecuali kembar, dan justru membuang kembarannya (penyebab poin dua mekanik KMB Projek). Pemeriksaan itu juga membaca seluruh sheet. ID bawaan pemanggil (kirim ulang, salinan) tetap diperiksa seperti dulu.

Urutan pasang aman ke dua arah. Config tanpa kode baru: Worker belajar memuat utuh lagi (benar, hanya tidak lebih ringan). Kode baru tanpa config: `_queryRowsByCol` tetap benar di sheet utuh.

**Uji** (`alat-uji/ukur-jarang.mjs`, jalur Worker utuh, data asli):

| | Kode tayang | Paket ini |
|---|---|---|
| Putaran approve pertama di isolate baru | 4 (belajar sheet) | 1 |
| Sheet besar dimuat utuh | 5 sheet | tidak ada (WorkOrders saja) |
| CPU approve L2 Projek (median 10×) | ±800 ms | ±250 ms |
| CPU approve L2 BUPR | ±230 ms | ±180 ms |

Isi tulisan approve L1 dan L2 dibandingkan dengan kode tayang untuk 11 WO per rumah, lewat API (HP) dan web. Hasilnya 350 baris identik (poin, approval, rincian skor, arsip), di luar ID dan cap waktu.

## Kasus lama

Keputusan Gabriel 22 Des: yang belum dibayar dikoreksi di sistem dan masuk payroll; yang sudah dibayar cukup dicatat (rincian nama dan rupiah tidak ditulis di repo publik ini).

| Rumah | Penyebab | Tindakan |
|---|---|---|
| KMB Projek, 2 WO (Des) | ID poin kembar | Belum dibayar: dikoreksi di sistem 22 Des (AuditLogs `koreksi_poin_hilang`) |
| KMB TRA, 2 WO (5 Nov) | Era GAS: kunci tulis gagal | Sudah dibayar: dicatat saja |
| SUM, 2 WO (7 Des) | ID WO kembar sebelum perbaikan 7 Des: tim L1 diabaikan | Menunggu konfirmasi L1 SUM |

## Uji lain

- Buat WO, approve L2, dan tampilan web/HP keempat rumah: lulus, dengan data asli di memori.
- `npm run typecheck`: bersih. Uji Worker dan tampilan: 58 dari 58 lulus.
- Tidak dijalankan: suite lengkap `npm test`, karena butuh basis data pengembangan di porta 5433.

## Cek sesudah deploy

1. Export payroll TRA Desember 2026 pertama kali sesudah deploy: total dan jumlah orangnya sama dengan export terakhir sebelum deploy (cocokkan dengan berkas yang dipegang Gabriel).
2. Payroll punya kolom Status. Di TRA Desember ada 3 orang berstatus Tidak aktif.
3. Create WO, pilih Others: tidak ada isian Unit Factor.
4. Log Worker tidak memuat `baca_payroll_gagal` atau `payroll_rentang_longgar`.

## Perlu diketahui

- Kalau `gas-kamar.js` dibuat ulang dengan `bundel-gas.mjs`, perubahan nomor 2 dan 3 di dalamnya hilang, sama seperti potongan payroll BUPR tanggal 16. Nomor 1 aman karena seluruhnya di git.
- Header `Config_Units` di KMB Projek tertulis `" unit_id"` (ada spasi di depan), jadi faktor unit di sana tidak akan terbaca. Hari ini tidak berdampak karena semuanya 1.
- Panel web baru (`project-mar`) masih punya isian Unit Factor (`BlokJoblist.tsx`, `FormWo.tsx`, `src/app/api/perintah/route.ts`). Isian itu tidak masuk ke data keempat rumah. Hapus sebelum panel itu dipakai membuat WO.
- Alat uji memakai jalur di laptop Gabriel.
