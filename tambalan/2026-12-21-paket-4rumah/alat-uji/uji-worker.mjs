// Jalur Worker utuh (default export .fetch) dengan Supabase TIRUAN di memori: berapa putaran muat untuk create_wo Others, dan apa yang akan disimpan.
// Data acuan (sheet Config) dibaca READ ONLY; semua fetch keluar diganti tiruan, jadi tidak ada yang bisa tertulis.
// Pakai: node uji-worker.mjs <kmbtra|sum|kmbprojek|kmbbupr> <akar kode> <label>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url'; import { registerHooks } from 'node:module';
registerHooks({ load(u, c, n) { return u.startsWith('file:') && u.endsWith('.json') ? { format: 'module', shortCircuit: true, source: 'export default ' + fs.readFileSync(fileURLToPath(u), 'utf8') } : n(u, c); } });
import postgres from 'file:///C:/dev/abadiops/node_modules/postgres/src/index.js';
const [,, rumah, akar, label] = process.argv, [dir, sk] = { kmbtra: ['kmb', 'kmb'], sum: ['sum', 'sum'], kmbprojek: ['kmbprojek', 'kmb_projek'], kmbbupr: ['kmbbupr', 'kmbbupr'] }[rumah];
const env0 = Object.fromEntries(fs.readFileSync('C:/dev/rahasia/abadiops.env', 'utf8').split(/\r?\n/).filter(l => /^[A-Za-z_][A-Za-z0-9_]*=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const BESAR = ['WorkOrders_Archive', 'WorkOrders', 'WorkOrderTeam', 'MechanicPoints', 'Approvals', 'ScoringSnapshots', 'AuditLogs', 'ProcessedOps'];
const sql = postgres(env0.DATABASE_URL_GEDUNG1_POOLER, { prepare: false, max: 1, idle_timeout: 3 }); let D;
await sql.begin('read only', async tx => { await tx.unsafe(`set local statement_timeout='20s'`);
  D = (await tx.unsafe('select public.cermin_baca($1,$2::text[]) c', [sk, BESAR]))[0].c;
  for (const x of await tx.unsafe(`select sheet, headers from ${sk}.cermin_header where sheet = any($1)`, [BESAR])) D.sheets[x.sheet] = { headers: x.headers, tanggal: x.headers.map(() => false), rows: [], sinkron_at: null }; });
await sql.end();
const tb = (n, o) => D.sheets[n].rows.push(D.sheets[n].headers.map(h => h in o ? o[h] : ''));
const tok = (sk === 'kmb' ? 'kmb' : sk) + '-ujilokal' + Date.now(), em = 'uji.claude.l1.lokal@test.local';
tb('Config_Mechanics', { mechanic_id: 'UJI-L1', mechanic_name: 'Uji', email: em, role: 'supervisor', is_active: true, section: '' }); tb('ApiTokens', { token: tok, mechanic_id: 'UJI-L1', email: em, is_active: true });
const h = D.sheets.Config_Mechanics.headers, mek = D.sheets.Config_Mechanics.rows.map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))).find(m => m.role === 'mechanic' && String(m.is_active).toLowerCase() === 'true').mechanic_id;
let baca = [], tulis = null; const semua = Object.keys(D.sheets);
globalThis.fetch = async (u, init) => { u = String(u); const b = JSON.parse(String(init?.body || '{}'));
  if (u.includes('/rpc/cermin_tulis')) { tulis = b.p_perubahan; return new Response('{"ok":true}', { status: 200 }); }
  if (!u.startsWith('https://supa.uji/')) throw new Error('fetch keluar dicegah: ' + u.slice(0, 40));
  const minta = Array.isArray(b.p_hanya) ? b.p_hanya : semua.filter(s => !(b.p_tidak_dimuat || []).includes(s)); if (minta.length) baca.push(minta.filter(s => D.sheets[s]));
  const sheets = {}; for (const s of minta) if (D.sheets[s]) sheets[s] = D.sheets[s]; for (const s of semua) if (!sheets[s] && !Array.isArray(b.p_hanya)) sheets[s] = { tidak_dimuat: true };
  return new Response(JSON.stringify({ meta: D.meta || {}, semua_sheet: semua, sheets }), { status: 200 }); };
const w = (await import(pathToFileURL(path.resolve(akar, `workers/${dir}/src/index.js`)).href)).default;
const env = { RUMAH: rumah, GAS_URL: '', SUPABASE_URL: 'https://supa.uji', SUPABASE_SERVICE_ROLE_KEY: 'svc-uji', PINTU: { fetch: async () => new Response(JSON.stringify({ success: true, switches: { [rumah]: 'supabase' } })) }, ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
const seksi = { kmbtra: 'field', sum: undefined, kmbprojek: 'maintenance', kmbbupr: 'maintenance' }[rumah], ctx = { waitUntil() {} };
for (const [nama, data] of [['Others dari HP (dingin)', { others_unit_factor: label === 'asli' ? 1 : undefined }], ['Others dari HP (hangat)', { others_unit_factor: label === 'asli' ? 1 : undefined }]]) {
  baca = []; tulis = null; const t = Date.now();
  const r = await w.fetch(new Request('https://rumah.uji/api', { method: 'POST', body: JSON.stringify({ token: tok, action: 'create_wo', op_id: 'uji-' + t, data: { section: seksi, work_condition: 'normal', location: seksi || 'workshop', component_id: 'COM-OTHERS', others_description: 'UJI LOKAL', others_base_points: 10, others_target_hours: 2, keterangan: '', team: [{ mechanic_id: mek }], ...data } }) }), env, ctx);
  const j = await r.text(), wo = tulis?.WorkOrders, hd = D.sheets.WorkOrders.headers, isi = wo ? JSON.stringify(wo.tulis) : '', i = hd.indexOf('manual_unit_factor');
  const cari = x => Array.isArray(x) ? (x.length >= hd.length - 3 && x.includes('UJI LOKAL') ? x : x.map(cari).find(Boolean)) : x && typeof x === 'object' ? Object.values(x).map(cari).find(Boolean) : null; const b = wo && cari(wo.tulis);
  console.log(`${rumah.padEnd(9)} ${label.padEnd(5)} ${nama} | putaran ${r.headers.get('X-Abadi-Coba')} | faktor tersimpan ${b ? b[i] : '(lihat) ' + isi.slice(0, 160)} | ${r.headers.get('X-Abadi-Tulis')} | ${/"success":true/.test(j) ? 'sukses' : j.slice(0, 200)} | muat per putaran ${JSON.stringify(baca.map(x => x.length))}${label === 'baru' && nama.includes('dingin') ? ' ' + JSON.stringify(baca.slice(-1)[0]) : ''}`);
}
process.exit(0);
