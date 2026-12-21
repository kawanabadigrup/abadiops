#!/usr/bin/env node
/**
 * tools/kembar/cek-cutoff.mjs
 *
 * Memeriksa cut-off gaji tiap rumah: angka di config/rumah.json dibandingkan
 * dengan angka yang benar-benar hidup di kode GAS rumah itu.
 *
 * Kenapa perlu alat ini:
 *   - Cut-off gaji berbeda tiap rumah (SUM 1–akhir bulan, KMB TRA 16–15,
 *     KMB Projek 26–25), dan angkanya hidup di dalam kode GAS tiap rumah
 *     (`_PeriodePayroll.gs`). Saat sistem ini lahir dari satu rumah, angka itu
 *     ikut terbawa ke rumah lain.
 *   - Kode GAS tidak ada di repo publik, jadi klona GAS disimpan di luar repo
 *     (lihat tools/kembar/README.md). Tanpa alat ini, perbedaan baru ketahuan
 *     setelah ada yang tidak digaji.
 *
 * Cara pakai:
 *   node tools/kembar/cek-cutoff.mjs                 # klona GAS di D:/marbaru/gas-clone
 *   node tools/kembar/cek-cutoff.mjs --klon=C:/path/gas-clone
 *
 * Keluar dengan kode 1 kalau ada rumah yang tidak cocok atau tidak terverifikasi.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function arg(nama) {
  const awalan = `--${nama}=`;
  const ketemu = process.argv.find((a) => a.startsWith(awalan));
  return ketemu ? ketemu.slice(awalan.length) : null;
}

const folderKlon = arg('klon') || 'D:/marbaru/gas-clone';
const config = JSON.parse(fs.readFileSync(path.join(AKAR, 'config', 'rumah.json'), 'utf8'));

/**
 * Cut-off yang hidup di kode GAS satu rumah.
 * Balikin { cutoff, sumber, bukti }, atau null kalau klona tidak ada.
 */
function cutoffDariGas(folder) {
  if (!fs.existsSync(folder)) return null;

  // 1. Berkas _PeriodePayroll.gs ada di KMB V2 (TRA) dan KMB Projek.
  const periode = path.join(folder, '_PeriodePayroll.js');
  if (fs.existsSync(periode)) {
    const isi = fs.readFileSync(periode, 'utf8');
    const cocok = isi.match(/PAYROLL_CUTOFF_TANGGAL\s*=\s*(\d+)/);
    if (!cocok) return { cutoff: null, sumber: '_PeriodePayroll.gs', bukti: 'angka tidak ditemukan' };
    return { cutoff: Number(cocok[1]), sumber: '_PeriodePayroll.gs', bukti: `PAYROLL_CUTOFF_TANGGAL = ${cocok[1]}` };
  }

  // 2. SUM V2 tidak punya berkas itu; PayrollService-nya menghitung bulan
  //    kalender langsung (tanggal 1 sampai tanggal 0 bulan berikutnya).
  const payroll = path.join(folder, 'PayrollService.js');
  if (fs.existsSync(payroll)) {
    const isi = fs.readFileSync(payroll, 'utf8');
    const kalender =
      /new Date\(\s*\w+\s*,\s*\w+\s*-\s*1\s*,\s*1\s*,/.test(isi) &&
      /new Date\(\s*\w+\s*,\s*\w+\s*,\s*0\s*,/.test(isi);
    if (kalender) {
      return { cutoff: 1, sumber: 'PayrollService.js', bukti: 'bulan kalender (tanggal 1 sampai akhir bulan)' };
    }
    return { cutoff: null, sumber: 'PayrollService.js', bukti: 'bentuk bulan kalender tidak dikenali' };
  }

  return null;
}

const baris = [];
let gagal = 0;

for (const [kunci, rumah] of Object.entries(config)) {
  const adaPayroll = !!rumah.payroll && Number.isInteger(rumah.payroll.cutoff);
  const gas = cutoffDariGas(path.join(folderKlon, kunci));

  let status;
  if (!adaPayroll) {
    status = 'BELUM ADA di config';
    gagal++;
  } else if (!gas) {
    status = 'TIDAK TERVERIFIKASI (klona GAS tidak ada)';
    gagal++;
  } else if (gas.cutoff === null) {
    status = `TIDAK TERVERIFIKASI (${gas.bukti})`;
    gagal++;
  } else if (gas.cutoff !== rumah.payroll.cutoff) {
    status = `BEDA — GAS ${gas.cutoff}, config ${rumah.payroll.cutoff}`;
    gagal++;
  } else {
    status = 'COCOK';
  }

  baris.push({
    rumah: kunci,
    config: adaPayroll ? rumah.payroll.cutoff : '—',
    gas: gas && gas.cutoff !== null ? gas.cutoff : '—',
    sumber: gas ? gas.sumber : '—',
    bukti: gas ? gas.bukti : 'klona tidak ditemukan',
    status,
  });
}

const lebar = (s, n) => String(s).padEnd(n);
console.log(`Sumber konfigurasi : config/rumah.json -> <rumah>.payroll.cutoff`);
console.log(`Klona GAS          : ${folderKlon}\n`);
console.log(
  lebar('RUMAH', 12) + lebar('CONFIG', 8) + lebar('GAS', 6) +
  lebar('SUMBER', 22) + 'STATUS',
);
console.log('-'.repeat(96));
for (const b of baris) {
  console.log(
    lebar(b.rumah, 12) + lebar(b.config, 8) + lebar(b.gas, 6) +
    lebar(b.sumber, 22) + b.status + '  (' + b.bukti + ')',
  );
}

console.log('');
if (gagal === 0) {
  console.log('Semua rumah cocok dengan config/rumah.json.');
} else {
  console.log(`${gagal} rumah perlu diperiksa.`);
}
process.exit(gagal === 0 ? 0 : 1);
