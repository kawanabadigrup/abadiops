// Pasang bagian gas-kamar.js paket 21–22 Des 2026 ke keempat Worker rumah.
//
// gas-kamar.js tidak ada di git (workers/*/gas/ di .gitignore), jadi perubahannya ditaruh sebagai patch di gas/.
//
// Dari akar repo:
//   node tambalan/2026-12-21-paket-4rumah/pasang-gas.mjs             periksa lalu pasang
//   node tambalan/2026-12-21-paket-4rumah/pasang-gas.mjs --periksa   periksa saja
//
// Semua patch diperiksa dulu; kalau satu saja tidak pas, TIDAK ADA berkas yang diubah. Akhir baris gas-kamar.js
// (CRLF dan LF bercampur) dijaga. Tidak commit, tidak deploy.
import fs from 'node:fs'; import path from 'node:path';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const GAS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'gas');
const hanyaPeriksa = process.argv.includes('--periksa');
if (!fs.existsSync('config/rumah.json') || !fs.existsSync('workers/kmb/gas/gas-kamar.js')) { console.error('Jalankan dari akar repo abadiops yang punya workers/*/gas/gas-kamar.js'); process.exit(1); }

const daftar = ['kmbtra', 'sum', 'kmbprojek', 'kmbbupr'].map((r) => path.join(GAS, `gas-${r}.patch`));
const git = (args) => execFileSync('git', ['-c', 'core.autocrlf=false', 'apply', '--whitespace=nowarn', ...args], { stdio: 'pipe' });
let gagal = 0;
for (const f of daftar) { try { git(['--check', f]); console.log('pas      ', path.basename(f)); } catch (e) { gagal++; console.log('TIDAK PAS', path.basename(f), String(e.stderr || '').trim().split('\n')[0]); } }
if (gagal) { console.log('Dibatalkan, tidak ada yang diubah.'); process.exitCode = 1; }
else if (hanyaPeriksa) console.log('Semua pas (mode periksa, tidak ada yang diubah).');
else {
  for (const f of daftar) { git([f]); console.log('terpasang', path.basename(f)); }
  for (const r of ['kmb', 'sum', 'kmbprojek', 'kmbbupr']) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(`workers/${r}/gas/gas-kamar.js`) });
  console.log('Selesai. Sintaks keempat gas-kamar.js OK.');
}
