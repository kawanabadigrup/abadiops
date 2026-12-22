import { build } from 'file:///C:/dev/abadiops/node_modules/esbuild/lib/main.js'; import fs from 'node:fs'; import path from 'node:path';
const D = { kmbtra: 'kmb', sum: 'sum', kmbprojek: 'kmbprojek', kmbbupr: 'kmbbupr' };
for (const [v, akar] of [['lama', '../ufo/asli'], ['baru', '../ufo/kerja2']]) for (const r of Object.keys(D)) {
  const src = path.resolve(akar, `workers/${D[r]}/src/index.js`); await build({ entryPoints: ['wd/entri.js'], outfile: `wd/${v}-${r}.js`, bundle: true, format: 'esm', platform: 'neutral', conditions: ['workerd'], external: ['node:*', 'cloudflare:*'], logLevel: 'error', plugins: [{ name: 'src', setup(b) { b.onResolve({ filter: /^RUMAH_SRC$/ }, () => ({ path: src })); } }] }); }
const P = { 'lama-kmbtra': 56001, 'baru-kmbtra': 56002, 'lama-sum': 56003, 'baru-sum': 56004, 'baru-kmbprojek': 56005, 'baru-kmbbupr': 56006, 'lama-kmbprojek': 56007, 'lama-kmbbupr': 56008 };
for (const [n, p] of Object.entries(P)) { const r = n.split('-')[1]; fs.writeFileSync(`wd/${n}.capnp`, `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = ( services = [ (name = "main", worker = .w), (name = "internet", network = (allow = ["public", "private"])) ], sockets = [ (name = "http", address = "127.0.0.1:${p}", http = (), service = "main") ] );
const w :Workerd.Worker = ( modules = [ (name = "${n}.js", esModule = embed "${n}.js") ], compatibilityDate = "2026-05-01", compatibilityFlags = ["nodejs_compat"],
  bindings = [ (name = "RUMAH", text = "${r}"), (name = "GAS_URL", text = ""), (name = "SUPABASE_URL", text = "http://127.0.0.1:55440"), (name = "SUPABASE_SERVICE_ROLE_KEY", text = "svc") ] );
`); }
console.log(fs.readdirSync('wd').filter(f => f.endsWith('.js')).map(f => f + ' ' + (fs.statSync('wd/' + f).size / 1048576).toFixed(1) + ' MB').join('\n'));
