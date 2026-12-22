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
const bundel = {}; for (const [v, k] of [['tayang', asli], ['baru', baru], ['varian', process.argv[5]]]) { const m = await imp(`${k}/workers/${dir}/src/index.js`); bundel[v] = m.bundelKmbProjek || m.bundelSumApproval || await imp(`${k}/workers/${dir}/gas/gas-kamar.js`); }
const BESAR = ['WorkOrders_Archive', 'WorkOrders', 'WorkOrderTeam', 'MechanicPoints', 'Approvals', 'ScoringSnapshots', 'AuditLogs', 'ProcessedOps'], JARANG = ['WorkOrders_Archive', 'WorkOrderTeam', 'MechanicPoints', 'Approvals', 'ScoringSnapshots'];
const sql = postgres(env.DATABASE_URL_GEDUNG1_POOLER, { prepare: false, max: 1, idle_timeout: 5 });
const contoh = [], perWo = {}; let dasar;
await sql.begin('read only', async tx => {
  await tx.unsafe(`set local statement_timeout='25s'`);
  const O = `data->>'component_id'='COM-OTHERS'`, F = `coalesce(data->>'manual_unit_factor','')`;
  const pilih = async (label, q, n = 1) => { for (const r of await tx.unsafe(`select data->>'id' id, data->>'wo_number' no from ${sk}.work_orders_archive where data->>'status'='approved' and ${q} order by baris desc limit ${n}`)) if (!perWo[r.id]) { perWo[r.id] = 1; contoh.push([label, r.id, r.no]); } };
  await pilih('WO bertim 3', `data->>'wo_number' in ('WO-20261209-976','WO-20261215-541')`, 2);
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
const pasang = (id) => (S, tambah) => { const src = perWo[id], a = src.WorkOrders_Archive, ar = barisDari(a)[0], wo = Object.fromEntries(a.headers.map((h, i) => [h, ar[i]])); Object.assign(wo, { status: 'pending_superintendent', final_points: '', approved_by_superintendent: '', superintendent_approved_at: '' }); if ('idr_value' in wo) wo.idr_value = ''; S.WorkOrders.tanggal = a.tanggal; tambah('WorkOrders', wo); S.WorkOrderTeam.headers = src.WorkOrderTeam.headers; S.WorkOrderTeam.rows = barisDari(src.WorkOrderTeam); };
const wo0 = id => { const a = perWo[id].WorkOrders_Archive, ar = barisDari(a)[0]; return Object.fromEntries(a.headers.map((h, i) => [h, ar[i]])); };
const setuju = (v, id, cfg) => { const w = wo0(id), { L, G, token } = siap(v, { atur: pasang(id), cfg }); let r; try { const x = lay.hasilRun(G.fungsiWeb.handleSuperintendentApprove({ token, wo_id: id, notes: '', safety_incident: String(w.safety_incident).toLowerCase() === 'true', mtbf_status: w.mtbf_redo_status || 'first_time' })); r = x?.nilai ?? x; } catch (e) { r = { error: e.message }; } const p = barisTulis(L, 'MechanicPoints').filter(x => x.points !== 'points').map(x => +x.points); return { ok: r?.success, p, err: r?.error?.message || r?.error }; };
const dekat = (a, b) => Math.abs(a - b) < 0.011;
// Pengaman poin tim: kode TAYANG, VARIAN (rumus ID lama + pengaman), BARU (keduanya). Jam beku seperti Worker.
const acak = Math.random, [,,, akarB, akarV] = process.argv;
const setujuAudit = (v, id) => { const w = wo0(id), { L, G, token } = siap(v, { atur: pasang(id) }); let r; try { const x = lay.hasilRun(G.fungsiWeb.handleSuperintendentApprove({ token, wo_id: id, notes: '', safety_incident: String(w.safety_incident).toLowerCase() === 'true', mtbf_status: w.mtbf_redo_status || 'first_time' })); r = x?.nilai ?? x; } catch (e) { r = { error: e.message }; }
  const p = barisTulis(L, 'MechanicPoints').filter(x => x.points !== 'points'); const a = barisTulis(L, 'AuditLogs').filter(x => x.action === 'poin_tim_tidak_lengkap');
  return { ok: r?.success, p: p.map(x => x.mechanic_id), ids: p.map(x => x.id), audit: a.map(x => x.details) }; };
const MODE = { 'angka berpasangan kembar': () => { let n = 0; return () => (Math.floor(n++ / 2) * 0.0731) % 1; }, 'acak selalu sama': () => () => 0.4242 };
for (const [, id, no] of contoh) {
  console.log(no);
  for (const v of ['tayang', 'varian', 'baru']) for (const [mode, buat] of Object.entries(MODE)) {
    const AsliDate = globalThis.Date, BEKU = AsliDate.now();
    globalThis.Date = class extends AsliDate { constructor(...x) { if (x.length) super(...x); else super(BEKU); } static now() { return BEKU; } };
    Math.random = buat(); let r; try { r = setujuAudit(v, id); } finally { Math.random = acak; globalThis.Date = AsliDate; }
    console.log(`   ${v.padEnd(7)} ${mode.padEnd(28)} ${r.p.length} baris ${JSON.stringify(r.p)} | ID unik ${new Set(r.ids).size} | catatan audit: ${r.audit.length ? r.audit.join(' ') : '-'}`);
  }
}
