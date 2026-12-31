// Pasang ke workers/<rumah>/gas/gas-kamar.js:
//   keempat rumah: tautan mekanik di Monitoring tidak lagi membawa token yang melihat
//   SUM saja:      Monitoring dibuka untuk foreman approver, poin di Monitoring hanya untuk L1 & L2,
//                  dan foreman approver tidak lagi melihat menu/tombol yang pasti ditolak server
//
// gas-kamar.js tidak ada di git, jadi perubahannya ditaruh di sini sebagai potongan lama → baru.
//
// Dari akar repo:
//   node tambalan/2026-12-31-tautan-kartu-4rumah/pasang.mjs              keempat rumah: periksa lalu pasang
//   node tambalan/2026-12-31-tautan-kartu-4rumah/pasang.mjs --periksa    periksa saja
//   node tambalan/2026-12-31-tautan-kartu-4rumah/pasang.mjs sum kmb      rumah tertentu saja
//
// Semua rumah diperiksa dulu; kalau satu potongan saja tidak pas, TIDAK ADA berkas yang diubah.
// Aman dijalankan ulang: yang sudah terpasang dilewati. Tidak commit, tidak deploy.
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

// ── Foreman & foreman approver, SUM ────────────────────────────────────────
// Halaman Approval hanya boleh memakai nama yang sudah dikenal gas-kamar.js yang tayang: workers/sum/src/ui-approval.js
// dibuat dari halaman ini dan ikut git, jadi harus tetap jalan walau Worker dideploy sebelum skrip ini dijalankan.
const menu = (halaman, teks, izin) => {
  const link = `<a href="<?= getScriptUrl() ?>?page=${halaman}" class="nav-link" target="_top">${teks}</a>`;
  return [`menu ${teks}`, `      ${link}\n`, `      <? if (${izin}(user.role)) { ?>${link}<? } ?>\n`];
};
const PENSIL = `<button class="btn btn-edit" onclick="openEditModal('<?= wo.id ?>')" title="Edit Override (base/target/tim mekanik)">✏️ Override</button>`;
const APPROVAL_SUM = [
  menu('dashboard', 'Dashboard', 'canAccessDashboard'), menu('reports', 'Reports', 'canAccessReports'),
  ['label peran foreman approver (tadinya "Mechanic")',
    `      <? } else { ?><span class="badge badge-blue">Mechanic</span><? } ?>
`,
    `      <? } else if (user.role === 'foreman_approver') { ?><span class="badge" style="background:#d1fae5;color:#047857;">Foreman Approver</span><? } ?>
`],
  ['tombol Override (server hanya menerima dari L1 & L2)', PENSIL, `<? if (user.role !== 'foreman_approver') { ?>${PENSIL}<? } ?>`],
];
const LABEL_FOREMAN = (syarat, teks) => `        <? } else if (user.role === '${syarat}') { ?><span style="background:#d1fae5;color:#047857;padding:0.25rem 0.6rem;border-radius:12px;font-weight:700;font-size:0.7rem;text-transform:uppercase;">${teks}</span>
`;
const MONITORING_SUM = [
  ['label peran foreman approver', LABEL_FOREMAN('foreman', 'Foreman'), LABEL_FOREMAN('foreman', 'Foreman') + LABEL_FOREMAN('foreman_approver', 'Foreman Approver')],
  ['poin di daftar Approved: hanya bila dikirim server', `else if (d.kategori === 'approved') chip =`, `else if (d.kategori === 'approved' && w.final_points !== null) chip =`],
  ['base points di detail WO: hanya bila dikirim server',
    `          monKv('Base points', (k.effective_base_points || 0) + (sumber[k.effective_base_points_source] || '')) +
`,
    `          (k.effective_base_points === undefined ? '' : monKv('Base points', (k.effective_base_points || 0) + (sumber[k.effective_base_points_source] || ''))) +
`],
];
const SERVER_FOREMAN = [
  ['keterangan peran foreman approver', `// buat WO + approval L1; TANPA dashboard/reports/my-work`, `// buat WO + approval L1 + Monitoring tanpa poin; TANPA dashboard/reports`],
  ['Monitoring terbuka untuk foreman approver', `return r !== ROLES.FOREMAN_APPROVER; }  // foreman_approver: hanya create + approval`,
    `return !!r; }  // semua peran; foreman_approver ikut sejak 31 Des 2026 (Monitoring tanpa poin)`],
  ['keterangan pengalihan Monitoring', `  // foreman_approver: hanya Create WO + Approval (My Work ditutup, termasuk via URL)
`, ''],
  ['keterangan daftar & detail Monitoring', ` * canAccessMyWork & bukan mekanik) — Supervisor, PM, Foreman. Di PWA tab
`, ` * canAccessMyWork & bukan mekanik) — Supervisor, PM, Foreman, Foreman Approver. Di PWA tab
`],
  ['daftar & detail Monitoring untuk foreman approver, dan siapa yang boleh melihat poin',
    `  return r === ROLES.SUPERVISOR || r === ROLES.SUPERINTENDENT || r === ROLES.FOREMAN;
}
`,
    `  return r === ROLES.SUPERVISOR || r === ROLES.SUPERINTENDENT || r === ROLES.FOREMAN || r === ROLES.FOREMAN_APPROVER;
}
/** Poin & rupiah di Monitoring hanya untuk L1 & L2 (permintaan Gabriel, 31 Des 2026). */
function bolehLihatPoin(role) { /* penjaga-run */ if (typeof wajibMasukSah_ === 'function') wajibMasukSah_(arguments[0]);
  var r = role ? String(role).toLowerCase().trim() : '';
  return r === ROLES.SUPERVISOR || r === ROLES.SUPERINTENDENT;
}
`],
  ['daftar Approved tanpa poin', `final_points: (kategori === 'approved') ? (parseFloat(wo.final_points) || 0) : null`,
    `final_points: (kategori === 'approved' && bolehLihatPoin(user.role)) ? (parseFloat(wo.final_points) || 0) : null`],
  ['detail WO: poin & rupiah per orang', `    if (k.final_points !== null || String(wo.status) === 'cancelled') {
`, `    if (bolehLihatPoin(user.role) && (k.final_points !== null || String(wo.status) === 'cancelled')) {
`],
  ['detail WO: poin lainnya', `    // Tanpa email: kolom pelaku diganti nama yang sudah ada di kartu.
`, `    // Selain L1 & L2, poin tidak dikirim sama sekali (bukan sekadar disembunyikan di layar).
    if (!bolehLihatPoin(user.role)) {
      ['final_points', 'effective_base_points', 'effective_base_points_source', 'override_base_points_supervisor',
       'override_base_points_superintendent', 'has_spv_override_bp', 'has_supt_override_bp'].forEach(function (f) { delete k[f]; });
      delete k.component.base_points;
      k.override_summary.forEach(function (o) { o.changes = o.changes.filter(function (c) { return c.field !== 'base_points'; }); });
      k.override_summary = k.override_summary.filter(function (o) { return o.changes.length; });
    }

    // Tanpa email: kolom pelaku diganti nama yang sudah ada di kartu.
`],
];

// ── Paket: sudah = tanda sudah terpasang, sisa = tidak boleh tertinggal ────
const tautan = (halaman, server) => ({ nama: 'tautan mekanik', sudah: (H) => H.MechanicDashboard.includes('tokenKembali('),
  halaman: { MechanicDashboard: halaman }, server, sisa: /backToken|BACK_TOKEN|urlWithBack|&back=/ });
const TAUTAN_KMB = tautan(HALAMAN_KMB, SERVER_KMB);
const FOREMAN_SUM = { nama: 'Monitoring foreman tanpa poin', sudah: (H) => H.Approval.includes('canAccessDashboard('),
  halaman: { Approval: APPROVAL_SUM, MechanicDashboard: MONITORING_SUM }, server: SERVER_FOREMAN };
const CREATE_WO_FOREMAN_SUM = {
  nama: 'Create WO foreman tanpa Estimated Points',
  sudah: (H) => H.WorkOrder.includes("user.role !== 'foreman'"),
  halaman: {
    WorkOrder: [
      ['sembunyikan Estimated Points untuk foreman saja',
        `            '<div class="preview-item"><span class="preview-label">Estimated Points:</span><span class="preview-value preview-muted preview-est">-</span></div>' +\n`,
        `            <? if (user.role !== 'foreman') { ?>'<div class="preview-item"><span class="preview-label">Estimated Points:</span><span class="preview-value preview-muted preview-est">-</span></div>' +<? } ?>\n`],
      ['guard updatePreview saat .preview-est tidak dirender',
        `      var est = blockEl.querySelector('.preview-est');\n      if (wcFactor !== null && unitFactor > 0 && basePoints > 0) {`,
        `      var est = blockEl.querySelector('.preview-est');\n      if (!est) return;\n      if (wcFactor !== null && unitFactor > 0 && basePoints > 0) {`],
    ],
  },
  server: [],
};
const BADGE_FOREMAN_APPROVER_WO_SUM = {
  nama: 'Create WO badge foreman approver',
  sudah: (H) => H.WorkOrder.includes('Foreman Approver'),
  halaman: {
    WorkOrder: [
      ['label peran foreman approver di navbar Create WO',
        `      <? } else if (user.role === 'foreman') { ?><span style="background:#d1fae5;color:#047857;padding:0.25rem 0.6rem;border-radius:12px;font-weight:700;font-size:0.7rem;text-transform:uppercase;">Foreman</span>\n`,
        `      <? } else if (user.role === 'foreman') { ?><span style="background:#d1fae5;color:#047857;padding:0.25rem 0.6rem;border-radius:12px;font-weight:700;font-size:0.7rem;text-transform:uppercase;">Foreman</span>\n      <? } else if (user.role === 'foreman_approver') { ?><span style="background:#d1fae5;color:#047857;padding:0.25rem 0.6rem;border-radius:12px;font-weight:700;font-size:0.7rem;text-transform:uppercase;">Foreman Approver</span>\n`],
    ],
  },
  server: [],
};

const RUMAH = {
  sum: ['SUM', [tautan(HALAMAN_SUM, SERVER_SUM), FOREMAN_SUM, CREATE_WO_FOREMAN_SUM, BADGE_FOREMAN_APPROVER_WO_SUM]],
  kmb: ['KMB TRA', [TAUTAN_KMB]],
  kmbprojek: ['KMB Projek', [TAUTAN_KMB]],
  kmbbupr: ['BUPR', [TAUTAN_KMB]],
};

function ganti(isi, daftar) {
  for (const [nama, lama, baru, kali = 1] of daftar) {
    const n = isi.split(lama).length - 1;
    if (n !== kali) throw new Error(`"${nama}": potongan lama ketemu ${n} kali, seharusnya ${kali}`);
    isi = isi.split(lama).join(baru);
  }
  return isi;
}

/** Isi gas-kamar.js sesudah satu paket, atau null kalau paket itu sudah terpasang. */
function tambal(asli, paket) {
  const baris = asli.split('\n').find((b) => b.startsWith('export const HTML = '));
  if (!baris) throw new Error('baris HTML tidak ketemu');
  const HTML = JSON.parse(baris.trim().replace(/^export const HTML = /, '').replace(/;$/, ''));
  if (paket.sudah(HTML)) return null;
  let hasil = ganti(asli, paket.server);
  for (const [nama, daftar] of Object.entries(paket.halaman)) {
    const lama = HTML[nama], baru = ganti(lama, daftar);
    // HTML mentah dan hasil kompilasinya diganti bersama, supaya tidak pernah berbeda.
    hasil = ganti(hasil, [
      [`${nama} (mentah)`, JSON.stringify(lama), JSON.stringify(baru)],
      [`${nama} (kompilasi)`, `"${nama}": ${kompilasiTemplat(lama).sumber}`, `"${nama}": ${kompilasiTemplat(baru).sumber}`],
    ]);
  }
  const sisa = paket.sisa && hasil.match(paket.sisa);
  if (sisa) throw new Error(`masih ada sisa ${sisa[0]}`);
  return hasil;
}

const argumen = process.argv.slice(2), periksa = argumen.includes('--periksa');
const pilih = argumen.filter((a) => a !== '--periksa'), asing = pilih.filter((a) => !RUMAH[a]);
let sekarang = '';
try {
  if (asing.length) throw new Error(`rumah tidak dikenal: ${asing.join(', ')} (pilihan: ${Object.keys(RUMAH).join(', ')})`);
  const tulis = [];
  for (const kode of pilih.length ? pilih : Object.keys(RUMAH)) {
    const [nama, paket] = RUMAH[kode]; sekarang = `${nama}: `;
    const relatif = `workers/${kode}/gas/gas-kamar.js`, berkas = path.join(AKAR, relatif);
    if (!fs.existsSync(berkas)) throw new Error(`${relatif} tidak ada di laptop ini`);
    let isi = fs.readFileSync(berkas, 'utf8'); const dipasang = [];
    for (const p of paket) { const hasil = tambal(isi, p); if (hasil !== null) { isi = hasil; dipasang.push(p.nama); } }
    if (dipasang.length) { execFileSync(process.execPath, ['--input-type=module', '--check'], { input: isi }); tulis.push([berkas, isi]); }
    console.log(`${nama.padEnd(10)} ${dipasang.length ? `pas, sintaks OK (${dipasang.join(' + ')})` : 'sudah terpasang'}`);
  }
  sekarang = '';
  if (periksa) console.log('Mode periksa, tidak ada yang diubah.');
  else if (!tulis.length) console.log('Tidak ada yang perlu diubah.');
  else { for (const [berkas, hasil] of tulis) fs.writeFileSync(berkas, hasil); console.log(`Terpasang di ${tulis.length} rumah. Lanjut deploy Worker rumah itu.`); }
} catch (e) {
  console.error(`Dibatalkan, tidak ada yang diubah. ${sekarang}${e.message}`); process.exitCode = 1;
}
