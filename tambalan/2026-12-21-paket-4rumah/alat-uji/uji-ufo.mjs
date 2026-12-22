// Uji unit factor WO Others: kode TAYANG vs kode BARU, di memori, data cermin asli (READ ONLY). Tidak ada tulisan ke database.
// Pakai: node uji-ufo.mjs <kmbtra|sum|kmbprojek|kmbbupr> <akar-asli> <akar-baru>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module'; import { fileURLToPath } from 'node:url';
registerHooks({ load(u, c, n) { return u.startsWith('file:') && u.endsWith('.json') ? { format: 'module', shortCircuit: true, source: 'export default ' + fs.readFileSync(fileURLToPath(u), 'utf8') } : n(u, c); } });
import postgres from 'file:///C:/dev/abadiops/node_modules/postgres/src/index.js';
const [,, rumah, asli, baru] = process.argv;
const R = { kmbtra: ['kmb', 'kmb'], sum: ['sum', 'sum'], kmbprojek: ['kmbprojek', 'kmb_projek'], kmbbupr: ['kmbbupr', 'kmbbupr'] }[rumah], [dir, sk] = R;
const env = Object.fromEntries(fs.readFileSync('C:/dev/rahasia/abadiops.env', 'utf8').split(/\r?\n/).filter(l => /^[A-Za-z_][A-Za-z0-9_]*=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const imp = f => import(pathToFileURL(path.resolve(f)).href);
const lay = await imp(baru + '/workers/bersama/gas-layanan.js'), host = await imp(baru + '/workers/bersama/gas-host.js');
const bundel = {}; for (const [v, k] of [['tayang', asli], ['baru', baru]]) { const m = await imp(`${k}/workers/${dir}/src/index.js`); bundel[v] = m.bundelKmbProjek || m.bundelSumApproval || await imp(`${k}/workers/${dir}/gas/gas-kamar.js`); }
const BESAR = ['WorkOrders_Archive', 'WorkOrders', 'WorkOrderTeam', 'MechanicPoints', 'Approvals', 'ScoringSnapshots', 'AuditLogs', 'ProcessedOps'], JARANG = ['WorkOrders_Archive', 'WorkOrderTeam', 'MechanicPoints', 'Approvals', 'ScoringSnapshots'];
const sql = postgres(env.DATABASE_URL_GEDUNG1_POOLER, { prepare: false, max: 1, idle_timeout: 5 });
const contoh = [], perWo = {}; let dasar;
await sql.begin('read only', async tx => {
  await tx.unsafe(`set local statement_timeout='25s'`);
  const O = `data->>'component_id'='COM-OTHERS'`, F = `coalesce(data->>'manual_unit_factor','')`;
  const pilih = async (label, q, n = 1) => { for (const r of await tx.unsafe(`select data->>'id' id, data->>'wo_number' no from ${sk}.work_orders_archive where data->>'status'='approved' and ${q} order by baris desc limit ${n}`)) if (!perWo[r.id]) { perWo[r.id] = 1; contoh.push([label, r.id, r.no]); } };
  await pilih('Others faktor bukan 1', `${O} and ${F} not in ('','1','1.0')`, 3); await pilih('Others faktor 1', `${O} and ${F} in ('1','1.0')`, 2); await pilih('WO biasa', `data->>'component_id'<>'COM-OTHERS'`, 3);
  dasar = (await tx.unsafe('select public.cermin_baca($1,$2::text[]) c', [sk, BESAR]))[0].c;
  for (const x of await tx.unsafe(`select sheet, headers from ${sk}.cermin_header where sheet = any($1)`, [BESAR])) dasar.sheets[x.sheet] = { headers: x.headers, tanggal: [], rows: [], sinkron_at: null };
  for (const [, id] of contoh) perWo[id] = (await tx.unsafe('select public.cermin_baca($1,$2::text[],$3::jsonb,$4::text[]) c', [sk, [], Object.fromEntries(JARANG.map(n => [n, { kolom: n === 'WorkOrders_Archive' ? 'id' : 'wo_id', nilai: id }])), JARANG]))[0].c.sheets;
});
await sql.end();
const barisDari = s => (Array.isArray(s.baris_dimuat) ? s.baris_dimuat : Object.entries(s.baris_dimuat || {})).map(x => Array.isArray(x) ? (Array.isArray(x[1]) ? x[1] : x) : (x.nilai || x.sel || Object.values(x).find(Array.isArray)));
const L2 = 'uji.claude.l2.lokal@test.local', L1 = 'uji.claude.l1.lokal@test.local', tk = (sk === 'kmb' ? 'kmb' : sk) + '-ujilokal' + Date.now();
function siap(v, { siapa = L2, atur, cfg } = {}) {
  const c = structuredClone(dasar), S = c.sheets; const tambah = (n, o) => S[n].rows.push(S[n].headers.map(h => h in o ? o[h] : ''));
  for (const [e, r, id] of [[L2, 'superintendent', 'UJI-L2'], [L1, 'supervisor', 'UJI-L1']]) { tambah('Config_Mechanics', { mechanic_id: id, mechanic_name: 'Uji ' + r, email: e, role: r, is_active: true, section: '' }); tambah('ApiTokens', { token: tk + id, mechanic_id: id, email: e, is_active: true }); }
  if (cfg) tambah('Config_Units', { unit_id: 'OTHERS', ' unit_id': 'OTHERS', unit_name: 'OTHERS', unit_type: 'OTHERS', unit_factor: cfg, is_active: true });
  atur?.(S, tambah);
  const D = lay.dataDariCermin(c, bundel[v].INFO.zonaSkrip); D.html = bundel[v].HTML; D.urlWeb = 'https://uji.invalid/web'; D.properti = {}; D.penggunaAktif = siapa;
  const L = lay.buatLayanan(D, host.buatHost()); return { L, G: bundel[v].gasKamar(L), token: tk + (siapa === L2 ? 'UJI-L2' : 'UJI-L1'), S };
}
const teks = o => (o && typeof o.getContent === 'function') ? o.getContent() : String(o);
const barisTulis = (L, nama) => { const e = L.__ekspor()[nama]; if (!e) return []; const h = dasar.sheets[nama].headers, out = []; const jalan = x => { if (Array.isArray(x)) { if (x.length && !Array.isArray(x[0]) && x.length >= h.length - 3 && x.some(y => typeof y === 'string')) out.push(Object.fromEntries(h.map((k, i) => [k, x[i]]))); else x.forEach(jalan); } else if (x && typeof x === 'object') Object.values(x).forEach(jalan); }; jalan(e); return out; };
let salah = 0; const cek = (ok, s) => { if (!ok) salah++; console.log(`  ${ok ? 'OK   ' : 'SALAH'} ${s}`); };
console.log(`\n######## ${rumah}`);
// ── 1. BUAT WO: PWA lama (kirim 2.5), PWA baru (tanpa), web lama (kirim 5), web baru (tanpa) ──
const mek = dasar.sheets.Config_Mechanics.rows.map(r => Object.fromEntries(dasar.sheets.Config_Mechanics.headers.map((h, i) => [h, r[i]]))).find(m => m.role === 'mechanic' && String(m.is_active).toLowerCase() === 'true');
const seksi = { kmbtra: 'field', sum: undefined, kmbprojek: 'maintenance', kmbbupr: 'maintenance' }[rumah];
console.log('1. Buat WO Others (unit factor yang tersimpan)');
for (const [jalur, uf] of [['PWA versi lama, kirim 2.5', 2.5], ['PWA baru, tidak kirim', undefined], ['web versi lama, kirim 5', 5], ['web baru, tidak kirim', undefined]]) {
  const h = {};
  for (const v of ['tayang', 'baru']) {
    const { L, G, token } = siap(v, { siapa: L1 }); let r;
    const isi = { section: seksi, work_condition: 'normal', location: seksi || 'workshop', component_id: 'COM-OTHERS', others_description: 'UJI LOKAL', keterangan: 'uji lokal' };
    try {
      if (jalur.startsWith('PWA')) r = JSON.parse(teks(G.doPost(lay.buatPermintaanPost(JSON.stringify({ token, action: 'create_wo', op_id: 'uji-' + v + Date.now() + Math.random(), data: { ...isi, others_base_points: 10, others_target_hours: 2, ...(uf ? { others_unit_factor: uf } : {}), team: [{ mechanic_id: mek.mechanic_id }] } })))));
      else { const x = lay.hasilRun(G.fungsiWeb.handleCreateWO({ token, kiriman_id: 'uji' + Date.now(), blocks: [{ ...isi, manual_base_points: 10, manual_target_hours: 2, ...(uf ? { manual_unit_factor: uf } : {}), team_distribution: { [mek.mechanic_id]: 100 } }] })); r = x?.nilai ?? x; }
    } catch (e) { r = { error: e.message }; }
    const w = barisTulis(L, 'WorkOrders').find(x => x.others_description === 'UJI LOKAL');
    h[v] = w ? `tersimpan ${w.manual_unit_factor} (base ${w.override_base_points_supervisor})` : 'DITOLAK: ' + JSON.stringify(r?.data?.errors || r?.data?.failed || r?.error || r).slice(0, 130);
  }
  cek(h.baru === 'tersimpan 1 (base 10)', `${jalur.padEnd(27)} | tayang: ${h.tayang} | baru: ${h.baru}`);
}
// ── 2. APPROVE L2 ──
console.log('2. Approve L2 (poin per orang)');
const pasang = (id) => (S, tambah) => { const src = perWo[id], a = src.WorkOrders_Archive, ar = barisDari(a)[0], wo = Object.fromEntries(a.headers.map((h, i) => [h, ar[i]])); Object.assign(wo, { status: 'pending_superintendent', final_points: '', approved_by_superintendent: '', superintendent_approved_at: '' }); if ('idr_value' in wo) wo.idr_value = ''; S.WorkOrders.tanggal = a.tanggal; tambah('WorkOrders', wo); S.WorkOrderTeam.headers = src.WorkOrderTeam.headers; S.WorkOrderTeam.rows = barisDari(src.WorkOrderTeam); };
const wo0 = id => { const a = perWo[id].WorkOrders_Archive, ar = barisDari(a)[0]; return Object.fromEntries(a.headers.map((h, i) => [h, ar[i]])); };
const setuju = (v, id, cfg) => { const w = wo0(id), { L, G, token } = siap(v, { atur: pasang(id), cfg }); let r; try { const x = lay.hasilRun(G.fungsiWeb.handleSuperintendentApprove({ token, wo_id: id, notes: '', safety_incident: String(w.safety_incident).toLowerCase() === 'true', mtbf_status: w.mtbf_redo_status || 'first_time' })); r = x?.nilai ?? x; } catch (e) { r = { error: e.message }; } const p = barisTulis(L, 'MechanicPoints').filter(x => x.points !== 'points').map(x => +x.points); return { ok: r?.success, p, err: r?.error?.message || r?.error }; };
const dekat = (a, b) => Math.abs(a - b) < 0.011;
for (const [label, id, no] of contoh) {
  const w = wo0(id), uf = parseFloat(w.manual_unit_factor) || 1, cat = +w.final_points, t = setuju('tayang', id), b = setuju('baru', id), others = w.component_id === 'COM-OTHERS';
  const harap = others && rumah !== 'kmbtra' ? t.p[0] / uf : t.p[0];
  cek(t.ok && b.ok && t.p.length > 0 && t.p.length === b.p.length && b.p.every(x => dekat(x, harap)), `${label.padEnd(22)} ${no.padEnd(20)} isian ${String(w.manual_unit_factor || '-').padEnd(4)} tercatat ${String(cat).padEnd(7)} | tayang ${JSON.stringify(t.p)} | baru ${JSON.stringify(b.p)} ${t.err || ''} ${b.err || ''}`);
}
const oth = contoh.find(x => x[0] === 'Others faktor bukan 1') || contoh.find(x => x[0].startsWith('Others'));
if (oth) { const w = wo0(oth[1]), uf = rumah === 'kmbtra' ? 1 : parseFloat(w.manual_unit_factor) || 1, b = setuju('baru', oth[1], 1.5); cek(b.ok && b.p.every(x => dekat(x, w.final_points / uf * 1.5)), `Config_Units diberi baris OTHERS = 1.5 -> ${JSON.stringify(b.p)} (dasar ${+(w.final_points / uf).toFixed(2)})`); }
// ── 3. TAMPILAN ──
console.log('3. Tampilan');
const bi = contoh.find(x => x[0] === 'WO biasa');
for (const [apa, id] of [['Others', oth?.[1]], ['WO biasa', bi?.[1]]]) if (id) {
  const h = {};
  for (const v of ['tayang', 'baru']) { const a = siap(v, { atur: pasang(id) }), web = teks(a.G.doGet(lay.buatPermintaanGet(`page=approvals&token=${a.token}`))), b2 = siap(v, { atur: pasang(id) }), pwa = JSON.parse(teks(b2.G.doPost(lay.buatPermintaanPost(JSON.stringify({ token: b2.token, action: 'pull_pending', data: {} })))));
    const kartu = JSON.stringify(pwa).match(/"unit_factor":([0-9.]+)/); h[v] = { baris: (web.match(/detail-label">Unit Factor:/g) || []).length, ada: web.includes(wo0(id).wo_number), pwa: kartu?.[1] }; }
  cek(h.baru.ada && h.baru.baris === (apa === 'Others' ? 0 : 1) && (apa === 'Others' ? h.baru.pwa === '1' : h.baru.pwa === h.tayang.pwa), `${apa.padEnd(8)} baris "Unit Factor" di Approval web: tayang ${h.tayang.baris}, baru ${h.baru.baris} | PWA unit_factor: tayang ${h.tayang.pwa}, baru ${h.baru.pwa}`);
}
for (const v of ['tayang', 'baru']) { const a = siap(v, { siapa: L1 }), web = teks(a.G.doGet(lay.buatPermintaanGet(`page=create&token=${a.token}`))); const n = (web.match(/manual-unit-factor/g) || []).length; if (v === 'baru') cek(n === 0 && web.includes('manual-base-points') && web.length > 20000, `form Create WO web: isian unit factor ${n} (${Math.round(web.length / 1024)} KB)`); fs.mkdirSync(path.dirname(path.resolve(baru)) + '/render', { recursive: true }); fs.writeFileSync(path.dirname(path.resolve(baru)) + `/render/${rumah}-create-${v}.html`, web.split(a.token).join('TOKEN')); }
console.log(`  => ${salah ? salah + ' SALAH' : 'semua OK'}`); process.exitCode = salah ? 1 : 0;
