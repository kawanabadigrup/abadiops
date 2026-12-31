// Pasang perbaikan tautan kartu mekanik (layar Monitoring) ke workers/<rumah>/gas/gas-kamar.js keempat rumah.
//
// gas-kamar.js tidak ada di git, jadi perubahannya ditaruh di sini sebagai potongan lama → baru.
//
// Dari akar repo:
//   node tambalan/2026-12-31-tautan-kartu-4rumah/pasang.mjs              keempat rumah: periksa lalu pasang
//   node tambalan/2026-12-31-tautan-kartu-4rumah/pasang.mjs --periksa    periksa saja
//   node tambalan/2026-12-31-tautan-kartu-4rumah/pasang.mjs sum kmb      rumah tertentu saja
//
// Semua rumah diperiksa dulu; kalau satu potongan saja tidak pas, TIDAK ADA berkas yang diubah.
// Aman dijalankan ulang. Tidak commit, tidak deploy.
import fs from 'node:fs'; import path from 'node:path';
import { execFileSync } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { kompilasiTemplat } = await import(pathToFileURL(path.join(AKAR, 'tools/kembar/templat-gas.mjs')).href);

// Setiap perubahan: [nama, potongan lama, potongan baru, berapa kali harus ketemu (bawaan 1)].

// ── Halaman MechanicDashboard, SUM ─────────────────────────────────────────
const HALAMAN_SUM = [
  ['tautan kartu tanpa token yang melihat',
    `encodeURIComponent(mc.token) + (token ? '&back=' + encodeURIComponent(token) : ''); ?>
          <a class="mechanic-card" href="<?= mlink ?>" target="_top"`,
    `encodeURIComponent(mc.token); ?>
          <a class="mechanic-card" href="<?= mlink ?>" onclick="ingatKembali('<?= mc.token ?>')" target="_top"`],
  ['ingat jalan pulang di tab ini saja',
    `      function salinToken(el) {
`,
    `      // Token yang melihat sengaja TIDAK ikut di tautan kartu (31 Des 2026): tautan itu bisa
      // tersalin ke mekanik, dan token = login. Disimpan di tab ini saja, untuk tombol kembali.
      function ingatKembali(tokenMekanik) {
        try { if (PAGE_TOKEN) sessionStorage.setItem('mar_kembali', JSON.stringify({untuk: tokenMekanik, token: PAGE_TOKEN})); } catch (e) {}
      }
      // Sudah di Monitoring lagi → jalan pulang tidak diperlukan.
      window.addEventListener('pageshow', function () { try { sessionStorage.removeItem('mar_kembali'); } catch (e) {} });
      function salinToken(el) {
`],
  ['tombol kembali tanpa token di alamat',
    `    <? if (backToken) { ?>
    <a href="<?= baseUrl ?>?page=mechanic&token=<?= backToken ?>" target="_top" class="btn-back-monitoring">← Kembali ke Monitoring</a>
    <? } ?>
`,
    `    <a href="#" id="btnKembaliMonitoring" onclick="return kembaliKeMonitoring()" class="btn-back-monitoring" style="display:none">← Kembali ke Monitoring</a>
`],
  ['tampilkan tombol bila tab ini datang dari Monitoring',
    `        initImpersonateBanner(); setActiveTab(); renderWOs(); updateCounts();
`,
    `        if (tokenKembali()) document.getElementById('btnKembaliMonitoring').style.display = '';
        initImpersonateBanner(); setActiveTab(); renderWOs(); updateCounts();
`],
  ['fungsi tombol kembali',
    `      function backToSelfView() {
`,
    `      // Hanya berlaku untuk mekanik yang kartunya diklik dari Monitoring di tab ini.
      function tokenKembali() {
        try {
          var k = JSON.parse(sessionStorage.getItem('mar_kembali') || 'null');
          return (k && k.token && k.untuk === PAGE_TOKEN) ? k.token : '';
        } catch (e) { return ''; }
      }
      function kembaliKeMonitoring() {
        var t = tokenKembali();
        if (t) window.top.location.href = appState.baseUrl + '?page=mechanic&token=' + encodeURIComponent(t);
        return false;
      }
      function backToSelfView() {
`],
];

// ── Halaman MechanicDashboard, KMB TRA + KMB Projek + BUPR ─────────────────
const HALAMAN_KMB = [
  ['fungsi tombol kembali (pengganti BACK_TOKEN)',
    `      // AUDIT T2: approver masuk via Monitoring "Buka →" (?back=token approver) —
      // back HARUS ikut di semua navigasi dalam halaman agar tombol kembali persisten.
      var BACK_TOKEN = '<?= (typeof backToken !== 'undefined') ? backToken : '' ?>';
      function urlWithBack(u){
        if(!BACK_TOKEN || u.indexOf('back=')!==-1) return u;
        return u + (u.indexOf('?')!==-1?'&':'?') + 'back=' + encodeURIComponent(BACK_TOKEN);
      }
`,
    `      // Token approver yang menekan "Buka →" disimpan di tab ini, TIDAK di alamat (31 Des 2026):
      // alamat bisa tersalin ke mekanik, dan token = login. Hanya berlaku untuk mekanik yang
      // dibuka dari Monitoring di tab ini, dan tetap ada saat berpindah di dalam halaman.
      function tokenKembali(){
        try {
          var k = JSON.parse(sessionStorage.getItem('mar_kembali') || 'null');
          return (k && k.token && k.untuk === PAGE_TOKEN) ? k.token : '';
        } catch (e) { return ''; }
      }
      function kembaliKeMonitoring(){
        var t = tokenKembali();
        if (t) window.top.location.href = BASE_URL + '?page=mechanic&token=' + encodeURIComponent(t);
        return false;
      }
`],
  ['tombol "Buka →" tanpa token yang melihat',
    `        // Bawa token approver sbg ?back= → tampilan mekanik punya tombol kembali
        var u = _linkOf(btn);
        if (PAGE_TOKEN) u += '&back=' + encodeURIComponent(PAGE_TOKEN);
        window.top.location.href = u;
      }
`,
    `        // Ingat token approver di tab ini (bukan di alamat) → tampilan mekanik punya tombol kembali
        try { if (PAGE_TOKEN) sessionStorage.setItem('mar_kembali', JSON.stringify({untuk: _tokenOf(btn), token: PAGE_TOKEN})); } catch (e) {}
        window.top.location.href = _linkOf(btn);
      }
      // Sudah di Monitoring lagi → jalan pulang tidak diperlukan.
      window.addEventListener('pageshow', function () { try { sessionStorage.removeItem('mar_kembali'); } catch (e) {} });
`],
  ['tombol kembali tanpa token di alamat',
    `    <? if (typeof backToken !== 'undefined' && backToken) { ?>
    <a href="<?= baseUrl ?>?page=mechanic&token=<?= backToken ?>" target="_top" class="btn-back-to-self"
       style="display:inline-block;`,
    `    <a href="#" id="btnKembaliMonitoring" onclick="return kembaliKeMonitoring()" class="btn-back-to-self"
       style="display:none;`],
  ['penutup syarat tombol kembali',
    `      ← Kembali ke Monitoring
    </a>
    <? } ?>
`,
    `      ← Kembali ke Monitoring
    </a>
`],
  ['tampilkan tombol bila tab ini datang dari Monitoring',
    `        initImpersonateBanner(); setActiveTab(); renderWOs(); updateCounts();
`,
    `        if (tokenKembali()) document.getElementById('btnKembaliMonitoring').style.display = 'inline-block';
        initImpersonateBanner(); setActiveTab(); renderWOs(); updateCounts();
`],
  ['ganti tab tanpa ?back=',
    `urlWithBack(urlWithToken(appState.baseUrl + '?page=mechanic&filter=' + filter))`,
    `urlWithToken(appState.baseUrl + '?page=mechanic&filter=' + filter)`],
  ['pindah halaman sesudah kirim tanpa ?back=', `urlWithBack(urlWithToken(url))`, `urlWithToken(url)`, 3],
  ['komentar lama', `              // AUDIT T2: bawa &back → tombol "Kembali ke Monitoring" tetap ada setelah submit
`, ''],
];

// ── Kode server ────────────────────────────────────────────────────────────
const TERIMA_BACK = `  template.backToken = (e && e.parameter && e.parameter.back) ? String(e.parameter.back) : '';
`;
const TANPA_BACK = `  // ?back= (token approver di alamat) tidak dipakai lagi sejak 31 Des 2026; lihat tokenKembali di halamannya.
`;
const GLOBAL_BACK = ['nama global backToken', `case "backToken": return typeof backToken === 'undefined' ? undefined : backToken;
`, ''];
const SERVER_SUM = [['server tidak lagi menerima ?back=',
  `  // Token approver dibawa via ?back= saat masuk tampilan mekanik → tombol "Kembali ke Monitoring".
${TERIMA_BACK}`, TANPA_BACK], GLOBAL_BACK];
const SERVER_KMB = [['server tidak lagi menerima ?back=',
  `  // Tombol "Kembali ke Monitoring": approver masuk tampilan mekanik via token
  // mekanik (token sendiri hilang) → token approver dibawa lewat param ?back=
${TERIMA_BACK}`, TANPA_BACK], GLOBAL_BACK];

const RUMAH = {
  sum: ['SUM', HALAMAN_SUM, SERVER_SUM],
  kmb: ['KMB TRA', HALAMAN_KMB, SERVER_KMB],
  kmbprojek: ['KMB Projek', HALAMAN_KMB, SERVER_KMB],
  kmbbupr: ['BUPR', HALAMAN_KMB, SERVER_KMB],
};

function ganti(isi, daftar) {
  for (const [nama, lama, baru, kali = 1] of daftar) {
    const n = isi.split(lama).length - 1;
    if (n !== kali) throw new Error(`"${nama}": potongan lama ketemu ${n} kali, seharusnya ${kali}`);
    isi = isi.split(lama).join(baru);
  }
  return isi;
}

/** Isi gas-kamar.js yang baru, atau null kalau sudah terpasang. */
function tambal(asli, halaman, server) {
  const baris = asli.split('\n').find((b) => b.startsWith('export const HTML = '));
  if (!baris) throw new Error('baris HTML tidak ketemu');
  const html = JSON.parse(baris.trim().replace(/^export const HTML = /, '').replace(/;$/, '')).MechanicDashboard;
  if (html.includes('tokenKembali(')) return null;
  const htmlBaru = ganti(html, halaman);
  // HTML mentah dan hasil kompilasinya diganti bersama, supaya tidak pernah berbeda.
  const hasil = ganti(ganti(asli, server), [
    ['halaman (mentah)', JSON.stringify(html), JSON.stringify(htmlBaru)],
    ['halaman (kompilasi)', `"MechanicDashboard": ${kompilasiTemplat(html).sumber}`, `"MechanicDashboard": ${kompilasiTemplat(htmlBaru).sumber}`],
  ]);
  const sisa = hasil.match(/backToken|BACK_TOKEN|urlWithBack|&back=/);
  if (sisa) throw new Error(`masih ada sisa ${sisa[0]}`);
  execFileSync(process.execPath, ['--input-type=module', '--check'], { input: hasil });
  return hasil;
}

const argumen = process.argv.slice(2), periksa = argumen.includes('--periksa');
const pilih = argumen.filter((a) => a !== '--periksa'), asing = pilih.filter((a) => !RUMAH[a]);
let sekarang = '';
try {
  if (asing.length) throw new Error(`rumah tidak dikenal: ${asing.join(', ')} (pilihan: ${Object.keys(RUMAH).join(', ')})`);
  const tulis = [];
  for (const kode of pilih.length ? pilih : Object.keys(RUMAH)) {
    const [nama, halaman, server] = RUMAH[kode]; sekarang = `${nama}: `;
    const relatif = `workers/${kode}/gas/gas-kamar.js`, berkas = path.join(AKAR, relatif);
    if (!fs.existsSync(berkas)) throw new Error(`${relatif} tidak ada di laptop ini`);
    const hasil = tambal(fs.readFileSync(berkas, 'utf8'), halaman, server);
    console.log(`${nama.padEnd(10)} ${hasil === null ? 'sudah terpasang' : 'pas, sintaks OK'}`);
    if (hasil !== null) tulis.push([berkas, hasil]);
  }
  sekarang = '';
  if (periksa) console.log('Mode periksa, tidak ada yang diubah.');
  else if (!tulis.length) console.log('Tidak ada yang perlu diubah.');
  else { for (const [berkas, hasil] of tulis) fs.writeFileSync(berkas, hasil); console.log(`Terpasang di ${tulis.length} rumah. Lanjut deploy Worker-nya.`); }
} catch (e) {
  console.error(`Dibatalkan, tidak ada yang diubah. ${sekarang}${e.message}`); process.exitCode = 1;
}
