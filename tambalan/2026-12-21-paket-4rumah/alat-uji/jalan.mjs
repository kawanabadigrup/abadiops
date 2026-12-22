// Klien: jalankan export payroll lewat default export Worker (fetch ke server tiruan). Keluaran: ukuran memori, putaran, ringkasan, dan (opsional) xlsx.
// Pakai: node [--max-old-space-size=N] jalan.mjs <rumah> <akar> <tahun> <bulan> [simpan.xlsx] [dari sampai]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url'; import { registerHooks } from 'node:module'; import v8 from 'node:v8';
registerHooks({ load(u, c, n) { return u.startsWith('file:') && u.endsWith('.json') ? { format: 'module', shortCircuit: true, source: 'export default ' + fs.readFileSync(fileURLToPath(u), 'utf8') } : n(u, c); } });
const [,, rumah, akar, th, bl, simpan, dari, sampai] = process.argv, [dir] = { kmbtra: ['kmb'], sum: ['sum'], kmbprojek: ['kmbprojek'], kmbbupr: ['kmbbupr'] }[rumah], PORT = process.env.PORT_S || 55440;
const tok = { kmbtra: 'kmb', sum: 'sum', kmbprojek: 'kmb_projek', kmbbupr: 'kmbbupr' }[rumah] + '-ujilokal';
const w = (await import(pathToFileURL(path.resolve(akar, `workers/${dir}/src/index.js`)).href)).default; const dasar = (globalThis.gc?.(), process.memoryUsage());
let panggil = [], asliF = globalThis.fetch; globalThis.fetch = async (u, i) => { u = String(u); if (!u.startsWith(`http://127.0.0.1:${PORT}/`)) throw new Error('fetch keluar dicegah ' + u.slice(0, 60)); const b = JSON.parse(i.body); const r = await asliF(u, i); panggil.push(u.split('/').pop() + (u.endsWith('tulis') ? ':' + Object.keys(b.p_perubahan) : '')); return r; };
const env = { RUMAH: rumah, GAS_URL: '', SUPABASE_URL: `http://127.0.0.1:${PORT}`, SUPABASE_SERVICE_ROLE_KEY: 'svc', PINTU: { fetch: async () => new Response(JSON.stringify({ success: true, switches: { [rumah]: 'supabase' } })) }, ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
const args = rumah === 'sum' ? [{ filter_type: dari ? 'range' : 'month', year: +th, month: +bl, start_date: dari || null, end_date: sampai || null, token: tok }] : [dari ? 'range' : 'month', +th, +bl, dari || null, sampai || null, 'all', tok];
let puncak = 0; const cek = () => { const m = process.memoryUsage(); puncak = Math.max(puncak, m.heapUsed + m.external); }; const tm = setInterval(cek, 5);
const cpu0 = process.cpuUsage(), t = Date.now(); const fn = rumah === 'sum' ? 'handleGeneratePayrollReport' : 'generatePayrollReport';
const kali = Number(process.env.KALI || 1); let r, j;
for (let k = 0; k < kali; k++) { r = await w.fetch(new Request('https://rumah.uji/web/run', { method: 'POST', headers: { 'X-Tanpa-Lintas': '1' }, body: JSON.stringify({ fn, args }) }), env, { waitUntil() {} }); j = await r.json(); cek(); }
clearInterval(tm); const c = process.cpuUsage(cpu0), h = j.hasil, d = h?.data;
if (simpan && d?.file_b64) fs.writeFileSync(simpan, Buffer.from(d.file_b64, 'base64'));
const dst = panggil.reduce((o, x) => (o[x] = (o[x] || 0) + 1, o), {});
console.log(`${rumah.padEnd(9)} ${path.basename(akar).padEnd(7)} ${th}-${bl}${dari ? ' ' + dari + '..' + sampai : ''} | ${d ? `Rp ${d.summary.total_idr} · ${d.summary.total_mechanics} org · ${d.summary.total_wos} · ${d.summary.total_points}` : 'GAGAL ' + JSON.stringify(j).slice(0, 200)} | puncak ${(puncak / 1048576).toFixed(0)} MB (kode ${((dasar.heapUsed + dasar.external) / 1048576).toFixed(0)}) | CPU ${((c.user + c.system) / 1e6).toFixed(1)} dtk, total ${((Date.now() - t) / 1000).toFixed(1)} | ${JSON.stringify(dst)}`);
process.exit(0);
