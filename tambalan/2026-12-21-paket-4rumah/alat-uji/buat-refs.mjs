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
  dasar = (await tx.unsafe('select public.cermin_baca($1,$2::text[]) c', [sk, BESAR]))[0].c;
  for (const x of await tx.unsafe(`select sheet, headers from ${sk}.cermin_header where sheet = any($1)`, [BESAR])) dasar.sheets[x.sheet] = { headers: x.headers, tanggal: [], rows: [], sinkron_at: null };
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

const a = siap('baru', { siapa: L1 }); const j = teks(a.G.doPost(lay.buatPermintaanPost(JSON.stringify({ token: a.token, action: 'pull_create_refs', data: {} })))); fs.writeFileSync(`render/${rumah}-refs.json`, j); const o = JSON.parse(j); console.log(rumah, o.success, Object.keys(o.result || {}).join(','), Math.round(j.length / 1024) + ' KB');
{ const a2 = siap('baru', { siapa: L2 }), w = teks(a2.G.doGet(lay.buatPermintaanGet(`page=create&token=${a2.token}`))); fs.writeFileSync(`render/${rumah}-create-L2.html`, w.split(a2.token).join('TOKEN')); console.log(rumah, 'create L2', w.length, w.includes('preview-unit')); }
