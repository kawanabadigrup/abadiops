// Pemilih nomor WO dengan jam BEKU (seperti Worker): kode lama (asli) vs baru (kerja2), keempat rumah.
import fs from 'node:fs'; import vm from 'node:vm';
const ambil = (t, nama) => { const i = t.indexOf(`function ${nama}(`); if (i < 0) return ''; let d = 0, j = t.indexOf('{', i); for (; j < t.length; j++) { if (t[j] === '{') d++; else if (t[j] === '}' && --d === 0) break; } return t.slice(i, j + 1); };
const FN = ['padZero3', '_nomorWoKe_', 'pickCleanWoBase', '_nomorWoUnik'];
function siap(akar, r, dipakai) {
  const t = fs.readFileSync(`${akar}/workers/${r}/gas/gas-kamar.js`, 'utf8').replace(/\r/g, '');
  const kode = FN.map((n) => ambil(t, n)).join('\n').replace(/\/\* penjaga-run \*\/[^\n]*/g, '');
  const c = { Math, Object, String, parseInt, Date, Utilities: { sleep() {} }, Log: { warn() {}, error() {} }, generateWoNumber: () => 'WO-20261222-998',
    readAllWorkOrdersBothSheets: () => Object.keys(dipakai).map((n) => ({ wo_number: n })), readSheetAsObjects: () => Object.keys(dipakai).map((n) => ({ wo_number: n })), SHEETS: {} };
  vm.createContext(c); vm.runInContext(kode, c); return c;
}
const kasus = [
  ['satuan, nomor 998 terpakai', { 'WO-20261222-998': 1 }, false],
  ['batch, 998 & 999 dipakai batch lain', { 'WO-20261222-998-A': 1, 'WO-20261222-999-A': 1, 'WO-20261222-999-B': 1 }, true],
  ['satuan, 998..999 dan 000..010 terpakai', Object.fromEntries(['998', '999', ...Array.from({ length: 11 }, (_, i) => String(i).padStart(3, '0'))].map((x) => ['WO-20261222-' + x, 1])), false],
  ['satuan, seribu nomor hari itu terpakai', Object.fromEntries(Array.from({ length: 1000 }, (_, i) => ['WO-20261222-' + String(i).padStart(3, '0'), 1])), false],
];
let salah = 0;
for (const r of ['kmb', 'sum', 'kmbprojek', 'kmbbupr']) {
  console.log('== ' + r);
  for (const [nama, dipakai, batch] of kasus) {
    const h = {};
    for (const v of ['asli', 'kerja2']) { const c = siap(v, r, dipakai); h[v] = { pick: c.pickCleanWoBase(dipakai, batch), unik: c._nomorWoUnik ? c._nomorWoUnik() : '(tidak ada)' }; }
    const n = h.kerja2.pick, normal = /^WO-\d{8}-\d{3}$/.test(n), kembar = dipakai[n] || Object.keys(dipakai).some((k) => k.indexOf(n + '-') === 0);
    const penuh = nama.includes('seribu'), ok = !kembar && (penuh ? /^WO-20261222-998-\d{3}$/.test(n) : normal) && (h.kerja2.unik === '(tidak ada)' || (!dipakai[h.kerja2.unik] && (penuh || /^WO-\d{8}-\d{3}$/.test(h.kerja2.unik))));
    if (!ok) salah++;
    console.log(`  ${ok ? 'OK   ' : 'SALAH'} ${nama.padEnd(40)} | lama: ${h.asli.pick} / ${h.asli.unik} | baru: ${n} / ${h.kerja2.unik}`);
  }
}
console.log(salah ? `${salah} SALAH` : 'semua OK'); process.exitCode = salah ? 1 : 0;
