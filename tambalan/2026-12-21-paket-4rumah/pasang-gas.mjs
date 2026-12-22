// Pasang bagian gas-kamar.js paket 21–22 Des 2026 ke keempat Worker rumah.
//
// gas-kamar.js tidak ada di git (repo publik), jadi perubahannya dikirim terenkripsi di gas-kamar.patch.enc
// (AES-256-GCM). Kuncinya PAKET_GAS_KUNCI di abadiops.env.
//
// Dari akar repo:
//   node tambalan/2026-12-21-paket-4rumah/pasang-gas.mjs <jalur abadiops.env>             periksa lalu pasang
//   node tambalan/2026-12-21-paket-4rumah/pasang-gas.mjs <jalur abadiops.env> --periksa   periksa saja
// Kunci juga boleh lewat variabel lingkungan PAKET_GAS_KUNCI (argumen env boleh dikosongkan).
//
// Semua patch diperiksa dulu; kalau satu saja tidak pas, TIDAK ADA berkas yang diubah. Akhir baris gas-kamar.js
// (CRLF dan LF bercampur) dijaga. Tidak commit, tidak deploy.
import fs from 'node:fs'; import crypto from 'node:crypto'; import zlib from 'node:zlib'; import path from 'node:path'; import os from 'node:os';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const SINI = path.dirname(fileURLToPath(import.meta.url));
const argEnv = process.argv.slice(2).find((a) => !a.startsWith('--')); const hanyaPeriksa = process.argv.includes('--periksa');
let b64 = process.env.PAKET_GAS_KUNCI || '';
if (argEnv) { const m = fs.readFileSync(argEnv, 'utf8').match(/^PAKET_GAS_KUNCI=(.+)$/m); if (m) b64 = m[1].trim(); }
const kunci = Buffer.from(b64, 'base64');
if (kunci.length !== 32) { console.error('Kunci PAKET_GAS_KUNCI tidak ditemukan atau salah. Beri jalur abadiops.env sebagai argumen.'); process.exit(1); }
if (!fs.existsSync('config/rumah.json') || !fs.existsSync('workers/kmb/gas/gas-kamar.js')) { console.error('Jalankan dari akar repo abadiops yang punya workers/*/gas/gas-kamar.js'); process.exit(1); }

const b = fs.readFileSync(path.join(SINI, 'gas-kamar.patch.enc'));
if (b.subarray(0, 4).toString() !== 'PKT1') { console.error('Berkas terenkripsi rusak.'); process.exit(1); }
let isi;
try {
  const d = crypto.createDecipheriv('aes-256-gcm', kunci, b.subarray(4, 16)); d.setAuthTag(b.subarray(16, 32));
  isi = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(32)), d.final()])).toString('utf8'));
} catch (e) { console.error('Gagal membuka: kuncinya bukan kunci paket ini.'); process.exit(1); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paket-gas-')); const daftar = [];
for (const [nama, teks] of Object.entries(isi)) { const f = path.join(tmp, nama); fs.writeFileSync(f, teks); daftar.push(f); }
const git = (args) => execFileSync('git', ['-c', 'core.autocrlf=false', 'apply', '--whitespace=nowarn', ...args], { stdio: 'pipe' });
try {
  let gagal = 0;
  for (const f of daftar) { try { git(['--check', f]); console.log('pas      ', path.basename(f)); } catch (e) { gagal++; console.log('TIDAK PAS', path.basename(f), String(e.stderr || '').trim().split('\n')[0]); } }
  if (gagal) { console.log('Dibatalkan, tidak ada yang diubah.'); process.exitCode = 1; }
  else if (hanyaPeriksa) console.log('Semua pas (mode periksa, tidak ada yang diubah).');
  else {
    for (const f of daftar) { git([f]); console.log('terpasang', path.basename(f)); }
    for (const r of ['kmb', 'sum', 'kmbprojek', 'kmbbupr']) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(`workers/${r}/gas/gas-kamar.js`) });
    console.log('Selesai. Sintaks keempat gas-kamar.js OK.');
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
