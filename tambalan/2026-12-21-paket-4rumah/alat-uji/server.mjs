// Supabase tiruan: /rest/v1/rpc/<fungsi> -> PostgreSQL sementara 127.0.0.1:55439. cermin_tulis TIDAK dijalankan, hanya dicatat.
import http from 'node:http'; import postgres from 'file:///C:/dev/abadiops/node_modules/postgres/src/index.js';
const L = postgres('postgres://uji@127.0.0.1:55439/postgres', { max: 4, onnotice() {} }); const TANPA = new Set((process.env.TANPA || '').split(',').filter(Boolean));
http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; const f = q.url.split('/').pop(); const j = JSON.parse(b || '{}');
  try {
    if (f === 'log') { r.end('ok'); return; }
    if (TANPA.has(f)) { r.statusCode = 404; r.end('{"code":"PGRST202"}'); return; }
    if (f === 'cermin_tulis') { r.setHeader('X-Tulis', Object.keys(j.p_perubahan).join(',')); r.end('{"ok":true}'); return; }
    let t;
    if (f === 'cermin_baca') t = (await L`select public.cermin_baca(${j.p_skema}, ${j.p_tidak_dimuat || []}, ${L.json(j.p_jarang || {})}, ${j.p_hanya ?? null})::text t`)[0].t;
    else if (f === 'cermin_baca_payroll') t = (await L`select public.cermin_baca_payroll(${j.p_skema}, ${j.p_hanya}, ${j.p_dari}, ${j.p_sampai})::text t`)[0].t;
    else { r.statusCode = 404; r.end('{"code":"PGRST202"}'); return; }
    r.setHeader('Content-Type', 'application/json'); r.end(t);
  } catch (e) { r.statusCode = 400; r.end(JSON.stringify({ message: e.message })); }
}).listen(Number(process.argv[2] || 55440), '127.0.0.1', () => console.log('siap'));
