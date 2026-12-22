// Approve L2 KMB TRA lewat jalur Worker UTUH (sheet poin dimuat sebagian / jarang), Supabase TIRUAN di memori.
// Data asli dibaca READ ONLY (config utuh + contoh 4.000 baris terbaru tiap sheet besar). Pakai: node uji-approve-worker.mjs <akar> <label>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url'; import { registerHooks } from 'node:module';
registerHooks({ load(u, c, n) { return u.startsWith('file:') && u.endsWith('.json') ? { format: 'module', shortCircuit: true, source: 'export default ' + fs.readFileSync(fileURLToPath(u), 'utf8') } : n(u, c); } });
import postgres from 'file:///C:/dev/abadiops/node_modules/postgres/src/index.js';
const [,, akar, label] = process.argv, SK = 'kmb';
const env0 = Object.fromEntries(fs.readFileSync('C:/dev/rahasia/abadiops.env', 'utf8').split(/\r?\n/).filter(l => /^[A-Za-z_][A-Za-z0-9_]*=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const BESAR = { WorkOrders_Archive: 'work_orders_archive', WorkOrders: 'work_orders', WorkOrderTeam: 'work_order_team', MechanicPoints: 'mechanic_points', Approvals: 'approvals', ScoringSnapshots: 'scoring_snapshots', AuditLogs: 'audit_logs', ProcessedOps: 'processed_ops' };
const sql = postgres(env0.DATABASE_URL_GEDUNG1_POOLER, { prepare: false, max: 1, idle_timeout: 3 }); let D, woid;
await sql.begin('read only', async tx => { await tx.unsafe(`set local statement_timeout='20s'`);
  D = (await tx.unsafe('select public.cermin_baca($1,$2::text[]) c', [SK, Object.keys(BESAR)]))[0].c;
  woid = (await tx.unsafe(`select w.data->>'id' id from kmb.work_orders_archive w where w.data->>'status'='approved' and w.data->>'superintendent_approved_at' >= '2026-12-10' and coalesce(w.data->>'override_team_supervisor','') = '' and (select count(*) from kmb.work_order_team t where t.data->>'wo_id' = w.data->>'id') = 3 order by w.baris desc limit 1`))[0].id;
  for (const x of await tx.unsafe(`select sheet, headers, tipe from kmb.cermin_header where sheet = any($1)`, [Object.keys(BESAR)])) {
    const t = BESAR[x.sheet]; const rows = x.sheet === 'AuditLogs' || x.sheet === 'ProcessedOps' ? [] : (await tx.unsafe(`select nilai from (select baris, nilai from kmb.${t} order by baris desc limit 4000) s order by baris`)).map(r => r.nilai);
    const milikWo = ['WorkOrderTeam', 'WorkOrders_Archive'].includes(x.sheet) ? (await tx.unsafe(`select nilai from kmb.${t} where data->>${x.sheet === 'WorkOrders_Archive' ? "'id'" : "'wo_id'"} = $1`, [woid])).map(r => r.nilai) : [];
    D.sheets[x.sheet] = { headers: x.headers, tipe: x.tipe, tanggal: x.headers.map(h => String((x.tipe || {})[h] || '').includes('tanggal')), rows, sinkron_at: '2026-12-22T00:00:00Z', milikWo };
  } });
await sql.end();
const S = D.sheets, H = n => S[n].headers, idx = (n, h) => H(n).lastIndexOf(h);
// WO uji: salinan WO arsip, dikembalikan ke pending_superintendent di WorkOrders; poin/approval/snapshot lamanya dibuang.
const ar = S.WorkOrders_Archive.milikWo[0]; const wo = Object.fromEntries(H('WorkOrders_Archive').map((h, i) => [h, ar[i]]));
Object.assign(wo, { status: 'pending_superintendent', final_points: '', approved_by_superintendent: '', superintendent_approved_at: '' });
S.WorkOrders.rows.push(H('WorkOrders').map(h => h in wo ? wo[h] : ''));
S.WorkOrders_Archive.rows = S.WorkOrders_Archive.rows.filter(r => r[idx('WorkOrders_Archive', 'id')] !== woid);
for (const n of ['MechanicPoints', 'Approvals', 'ScoringSnapshots']) S[n].rows = S[n].rows.filter(r => r[idx(n, 'wo_id')] !== woid);
S.WorkOrderTeam.rows = S.WorkOrderTeam.rows.filter(r => r[idx('WorkOrderTeam', 'wo_id')] !== woid).concat(S.WorkOrderTeam.milikWo);
const tim = S.WorkOrderTeam.milikWo.map(r => r[idx('WorkOrderTeam', 'mechanic_id')]);
const tb = (n, o) => S[n].rows.push(H(n).map(h => h in o ? o[h] : ''));
tb('Config_Mechanics', { mechanic_id: 'UJI-L2', mechanic_name: 'Uji L2', email: 'uji.claude.l2.lokal@test.local', role: 'superintendent', is_active: true, section: '' });
tb('ApiTokens', { token: 'kmb-ujilokal-l2', mechanic_id: 'UJI-L2', email: 'uji.claude.l2.lokal@test.local', is_active: true });
const semua = Object.keys(S); let panggil = [], tulis = null;
globalThis.fetch = async (u, init) => { u = String(u); const b = JSON.parse(String(init?.body || '{}'));
  if (!u.startsWith('https://supa.uji/')) throw new Error('fetch keluar dicegah');
  if (u.endsWith('/cermin_tulis')) { tulis = b.p_perubahan; return new Response('{"ok":true}', { status: 200 }); }
  if (!u.endsWith('/cermin_baca')) return new Response('{}', { status: 404 });
  const jar = b.p_jarang || {}, minta = Array.isArray(b.p_hanya) ? b.p_hanya : semua.filter(s => !(b.p_tidak_dimuat || []).includes(s));
  panggil.push({ penuh: minta.filter(s => !(s in jar) && BESAR[s]), jarang: Object.keys(jar) });
  const sheets = {};
  for (const s of minta) { const x = S[s]; if (!x) continue;
    if (jar[s]) { const k = x.headers.lastIndexOf(jar[s].kolom); sheets[s] = { headers: x.headers, tipe: x.tipe || {}, tanggal: x.tanggal, sinkron_at: x.sinkron_at, jarang: jar[s], jumlah_baris: x.rows.length, baris_dimuat: x.rows.map((r, i) => ({ baris: i + 2, nilai: r })).filter(o => String(o.nilai[k]) === String(jar[s].nilai)) }; }
    else sheets[s] = { headers: x.headers, tipe: x.tipe || {}, tanggal: x.tanggal, rows: x.rows, sinkron_at: x.sinkron_at }; }
  if (!Array.isArray(b.p_hanya)) for (const s of semua) if (!sheets[s]) sheets[s] = { tidak_dimuat: true };
  return new Response(JSON.stringify({ meta: D.meta || {}, semua_sheet: semua, sheets }), { status: 200 }); };
const w = (await import(pathToFileURL(path.resolve(akar, 'workers/kmb/src/index.js')).href)).default;
const env = { RUMAH: 'kmbtra', GAS_URL: '', SUPABASE_URL: 'https://supa.uji', SUPABASE_SERVICE_ROLE_KEY: 'x', PINTU: { fetch: async () => new Response(JSON.stringify({ success: true, switches: { kmbtra: 'supabase' } })) }, ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
const r = await w.fetch(new Request('https://k.uji/api', { method: 'POST', body: JSON.stringify({ token: 'kmb-ujilokal-l2', action: 'approve_l2', op_id: 'uji-' + Date.now(), data: { wo_id: woid, notes: '', safety_incident: false, mtbf_status: 'first_time' } }) }), env, { waitUntil() {} });
const j = await r.text(); const mp = tulis?.MechanicPoints; const hd = H('MechanicPoints');
const baru = (mp?.tulis || []).map(x => x.nilai).filter(v => v[hd.indexOf('wo_id')] === woid);
const penuhMp = panggil.some(p => p.penuh.includes('MechanicPoints'));
console.log(`${label.padEnd(6)} ${wo.wo_number} tim ${tim.join(',')} | ${/"success":true/.test(j) ? 'sukses' : j.slice(0, 160)} | putaran ${r.headers.get('X-Abadi-Coba')} | poin tertulis ${baru.length}: ${baru.map(v => v[hd.indexOf('mechanic_id')] + '=' + v[hd.indexOf('points')]).join(', ')} | MechanicPoints dimuat ${penuhMp ? 'UTUH (berat!)' : 'sebagian (jarang)'} | tulis: ${r.headers.get('X-Abadi-Tulis')}`);
process.exit(0);
