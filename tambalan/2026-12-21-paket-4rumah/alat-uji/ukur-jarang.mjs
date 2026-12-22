// Ukur CPU & memori approve L2 lewat jalur Worker utuh (Supabase tiruan di memori), kode lama vs baru.
// node --expose-gc ukur-approve.mjs <kmbtra|kmbprojek|kmbbupr> <akar> <label>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url'; import { registerHooks } from 'node:module';
registerHooks({ load(u, c, n) { return u.startsWith('file:') && u.endsWith('.json') ? { format: 'module', shortCircuit: true, source: 'export default ' + fs.readFileSync(fileURLToPath(u), 'utf8') } : n(u, c); } });
import postgres from 'file:///C:/dev/abadiops/node_modules/postgres/src/index.js';
const [,, rumah, akar, label] = process.argv; const TAHAP = process.env.TAHAP || 'l2'; const [dir, SK] = { kmbtra: ['kmb', 'kmb'], kmbprojek: ['kmbprojek', 'kmb_projek'], kmbbupr: ['kmbbupr', 'kmbbupr'] }[rumah];
const env0 = Object.fromEntries(fs.readFileSync('C:/dev/rahasia/abadiops.env', 'utf8').split(/\r?\n/).filter(l => /^[A-Za-z_][A-Za-z0-9_]*=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const BESAR = { WorkOrders_Archive: 'work_orders_archive', WorkOrders: 'work_orders', WorkOrderTeam: 'work_order_team', MechanicPoints: 'mechanic_points', Approvals: 'approvals', ScoringSnapshots: 'scoring_snapshots', AuditLogs: 'audit_logs', ProcessedOps: 'processed_ops' };
const BATAS = rumah === 'kmbtra' ? 'limit 4000' : '';   // TRA: contoh 4.000 baris terbaru + jumlah baris asli untuk sheet jarang
const sql = postgres(env0.DATABASE_URL_GEDUNG1_POOLER, { prepare: false, max: 1, idle_timeout: 3 }); let D, wos;
await sql.begin('read only', async tx => { await tx.unsafe(`set local statement_timeout='30s'`);
  D = (await tx.unsafe('select public.cermin_baca($1,$2::text[]) c', [SK, Object.keys(BESAR)]))[0].c;
  wos = (await tx.unsafe(`select w.data->>'id' id from ${SK}.work_orders_archive w where w.data->>'status'='approved' and w.data->>'superintendent_approved_at' >= '2026-12-01' and coalesce(w.data->>'override_team_supervisor','') = '' and coalesce(w.data->>'override_team_superintendent','') = '' and (select count(*) from ${SK}.work_order_team t where t.data->>'wo_id' = w.data->>'id') >= 2 order by w.baris desc limit 11`)).map(r => r.id);
  for (const x of await tx.unsafe(`select sheet, headers, tipe, jumlah_baris from ${SK}.cermin_header where sheet = any($1)`, [Object.keys(BESAR)])) {
    const t = BESAR[x.sheet]; const kecil = x.sheet === 'AuditLogs' || x.sheet === 'ProcessedOps';
    const rows = kecil ? [] : (await tx.unsafe(`select nilai from (select baris, nilai from ${SK}.${t} order by baris desc ${BATAS}) s order by baris`)).map(r => r.nilai);
    const milik = ['WorkOrderTeam', 'WorkOrders_Archive'].includes(x.sheet) ? (await tx.unsafe(`select nilai from ${SK}.${t} where data->>${x.sheet === 'WorkOrders_Archive' ? "'id'" : "'wo_id'"} = any($1)`, [wos])).map(r => r.nilai) : [];
    D.sheets[x.sheet] = { headers: x.headers, tipe: x.tipe, tanggal: x.headers.map(h => String((x.tipe || {})[h] || '').includes('tanggal')), rows, sinkron_at: '2026-12-22T00:00:00Z', milik, jumlahAsli: x.jumlah_baris };
  } });
await sql.end();
const S = D.sheets, H = n => S[n].headers, idx = (n, h) => H(n).lastIndexOf(h);
for (const woid of wos) {
  const ar = S.WorkOrders_Archive.milik.find(r => r[idx('WorkOrders_Archive', 'id')] === woid); const wo = Object.fromEntries(H('WorkOrders_Archive').map((h, i) => [h, ar[i]]));
  Object.assign(wo, TAHAP === 'l1' ? { status: 'pending_supervisor', final_points: '', approved_by_supervisor: '', supervisor_approved_at: '', approved_by_superintendent: '', superintendent_approved_at: '' } : { status: 'pending_superintendent', final_points: '', approved_by_superintendent: '', superintendent_approved_at: '' });
  S.WorkOrders.rows.push(H('WorkOrders').map(h => h in wo ? wo[h] : ''));
  S.WorkOrders_Archive.rows = S.WorkOrders_Archive.rows.filter(r => r[idx('WorkOrders_Archive', 'id')] !== woid);
  for (const n of ['MechanicPoints', 'Approvals', 'ScoringSnapshots']) S[n].rows = S[n].rows.filter(r => r[idx(n, 'wo_id')] !== woid);
  S.WorkOrderTeam.rows = S.WorkOrderTeam.rows.filter(r => r[idx('WorkOrderTeam', 'wo_id')] !== woid).concat(S.WorkOrderTeam.milik.filter(r => r[idx('WorkOrderTeam', 'wo_id')] === woid));
}
const tb = (n, o) => S[n].rows.push(H(n).map(h => h in o ? o[h] : ''));
const tok = SK + '-ujilokal-' + TAHAP;
tb('Config_Mechanics', { mechanic_id: 'UJI-' + TAHAP, mechanic_name: 'Uji ' + TAHAP, email: 'uji.claude.' + TAHAP + '.lokal@test.local', role: TAHAP === 'l1' ? 'supervisor' : 'superintendent', is_active: true, section: '' });
tb('ApiTokens', { token: tok, mechanic_id: 'UJI-' + TAHAP, email: 'uji.claude.' + TAHAP + '.lokal@test.local', is_active: true });
const semua = Object.keys(S); let cpuStub = 0, tulis = null, panggil = [], panggilJarang = new Set();
globalThis.fetch = async (u, init) => { const c0 = process.cpuUsage(); try { u = String(u); const b = JSON.parse(String(init?.body || '{}'));
  if (!u.startsWith('https://supa.uji/')) throw new Error('fetch keluar dicegah');
  if (u.endsWith('/cermin_tulis')) { tulis = b.p_perubahan; return new Response('{"ok":true}', { status: 200 }); }
  if (!u.endsWith('/cermin_baca')) return new Response('{}', { status: 404 });
  const jar = b.p_jarang || {}, minta = Array.isArray(b.p_hanya) ? b.p_hanya : semua.filter(s => !(b.p_tidak_dimuat || []).includes(s));
  panggil.push(minta.filter(s => !(s in jar) && BESAR[s])); globalThis.__mintaAkhir = [...new Set([...(globalThis.__mintaAkhir || []), ...minta])]; const sheets = {};
  for (const s of minta) { const x = S[s]; if (!x) continue;
    if (jar[s]) { const k = x.headers.lastIndexOf(jar[s].kolom); const n = Math.max(x.rows.length, rumah === 'kmbtra' ? (x.jumlahAsli || 0) : 0); panggilJarang.add(s); sheets[s] = { headers: x.headers, tipe: x.tipe || {}, tanggal: x.tanggal, sinkron_at: x.sinkron_at, jarang: jar[s], jumlah_baris: n, baris_dimuat: x.rows.map((r, i) => ({ baris: i + 2, nilai: r })).filter(o => String(o.nilai[k]) === String(jar[s].nilai)) }; }
    else sheets[s] = { headers: x.headers, tipe: x.tipe || {}, tanggal: x.tanggal, rows: x.rows, sinkron_at: x.sinkron_at }; }
  if (!Array.isArray(b.p_hanya)) for (const s of semua) if (!sheets[s]) sheets[s] = { tidak_dimuat: true };
  return new Response(JSON.stringify({ meta: D.meta || {}, semua_sheet: semua, sheets }), { status: 200 });
} finally { const c = process.cpuUsage(c0); cpuStub += (c.user + c.system) / 1000; } };
const w = (await import(pathToFileURL(path.resolve(akar, `workers/${dir}/src/index.js`)).href)).default;
const env = { RUMAH: rumah, GAS_URL: '', SUPABASE_URL: 'https://supa.uji', SUPABASE_SERVICE_ROLE_KEY: 'x', PINTU: { fetch: async () => new Response(JSON.stringify({ success: true, switches: { [rumah]: 'supabase' } })) }, ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
const hasil = [];
for (let k = 0; k < wos.length; k++) {
  tulis = null; panggil = []; panggilJarang = new Set(); globalThis.__jejak = []; globalThis.__mintaAkhir = []; cpuStub = 0; globalThis.gc(); const m0 = process.memoryUsage().heapUsed; let puncak = m0; const tm = setInterval(() => { puncak = Math.max(puncak, process.memoryUsage().heapUsed); }, 2);
  const c0 = process.cpuUsage(), t0 = performance.now();
  const isiWeb = { token: tok, wo_id: wos[k], notes: '', safety_incident: false, mtbf_status: 'first_time' };
  const r = process.env.JALUR === 'web'
    ? await w.fetch(new Request('https://k.uji/web/run', { method: 'POST', headers: { 'X-Tanpa-Lintas': '1' }, body: JSON.stringify({ fn: TAHAP === 'l1' ? 'handleSupervisorApprove' : 'handleSuperintendentApprove', args: [isiWeb] }) }), env, { waitUntil() {} })
    : await w.fetch(new Request('https://k.uji/api', { method: 'POST', body: JSON.stringify({ token: tok, action: 'approve_' + TAHAP, op_id: 'uji-' + k + Date.now(), data: { wo_id: wos[k], notes: '', safety_incident: false, mtbf_status: 'first_time' } }) }), env, { waitUntil() {} });
  const j = await r.text(); clearInterval(tm); const c = process.cpuUsage(c0), cpu = (c.user + c.system) / 1000 - cpuStub;
  const hd = H('MechanicPoints'), poin = (tulis?.MechanicPoints?.tulis || []).filter(x => x.nilai[hd.indexOf('wo_id')] === wos[k]).length;
  const tim = S.WorkOrderTeam.rows.filter(rr => rr[idx('WorkOrderTeam', 'wo_id')] === wos[k]).length;
  if (process.env.DUMP) { const WAKTU = /(_at|^timestamp|^created|^updated|tanggal|waktu)$/i; const out = {};
    for (const [s, x] of Object.entries(tulis || {})) for (const row of (x.tulis || [])) { const d = row.data || {}; if (d.wo_id !== wos[k] && d.id !== wos[k]) continue;
      const n = {}; for (const [kk, v] of Object.entries(d)) if (kk !== 'id' && !WAKTU.test(kk) && !(typeof v === 'string' && /^MP-|^AP-|^SS-|^AL-|^APR-|^SNAP-/.test(v))) n[kk] = v; (out[s] = out[s] || []).push(JSON.stringify(n)); }
    for (const s in out) out[s].sort(); (globalThis.__dump = globalThis.__dump || {})[wos[k]] = out; }
  hasil.push({ k, cpu, wall: performance.now() - t0, mem: (puncak - m0) / 1048576, poin, tim, ok: /"success":true|"ok":true/.test(j), putaran: r.headers.get('X-Abadi-Coba'), mpPenuh: panggil.some(p => p.includes('MechanicPoints')), penuh: [...new Set(panggil.flat())], jarang: [...panggilJarang], jejak: [...new Set(globalThis.__jejak)], tulisRingkas: r.headers.get('X-Abadi-Tulis'), mintaAkhir: (globalThis.__mintaAkhir || []).filter(s => s !== 'ApiTokens' && s !== 'Config_Mechanics'), jawab: j.slice(0, 160) });
}
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, JSON.stringify(globalThis.__dump, null, 1));
for (const h of hasil.slice(0, 2)) {
  console.log(`${rumah} ${label} ${TAHAP} WO#${h.k}: ${h.ok ? 'sukses' : 'GAGAL ' + h.jawab} | putaran ${h.putaran} | CPU ${h.cpu.toFixed(0)} ms | poin ${h.poin}/${h.tim} | dimuat utuh: ${h.penuh.join(',') || '-'} | dimuat sebagian: ${h.jarang.join(',') || '-'} | tulis ${h.tulisRingkas}`);
  console.log('     daftar sheet: ' + JSON.stringify(h.mintaAkhir));
  const kunci = new Set(); for (const x of h.jejak) { if (!/tidak dimuat|mengenai|dicari|kolom baru/.test(x)) continue; const k = x.replace(/file:\/\/\/[^ ]*gas-kamar\.js:(\d+):\d+/g, 'baris$1').split(' < ').slice(0, 6).join(' < '); if (kunci.has(k)) continue; kunci.add(k); console.log('     ! ' + k.slice(0, 300)); }
}
process.exit(0);
