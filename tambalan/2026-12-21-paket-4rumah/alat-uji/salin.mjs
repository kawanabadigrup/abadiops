// Salin cermin 4 rumah ke PostgreSQL sementara (127.0.0.1:55439). Produksi: READ ONLY, berurutan per 4.000 baris.
// ApiTokens, PushSubs, ProcessedOps, AuditLogs: hanya header (tanpa baris). Email disamarkan sebelum ditulis ke disk.
import fs from 'node:fs'; import crypto from 'node:crypto'; import postgres from 'file:///C:/dev/abadiops/node_modules/postgres/src/index.js';
const env = Object.fromEntries(fs.readFileSync('C:/dev/rahasia/abadiops.env', 'utf8').split(/\r?\n/).filter(l => /^[A-Za-z_][A-Za-z0-9_]*=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const P = postgres(env.DATABASE_URL_GEDUNG1_POOLER, { prepare: false, max: 1, idle_timeout: 5 }), L = postgres('postgres://uji@127.0.0.1:55439/postgres', { max: 1, onnotice() {} });
const peta = new Map(); const samar = t => t.replace(/([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+)/g, (m) => { const k = m.toLowerCase(); if (!peta.has(k)) peta.set(k, 'u' + crypto.createHash('sha256').update(k).digest('hex').slice(0, 10) + (/test|dummy|demo|uji/.test(k) ? '.test' : '') + '@x.id'); return peta.get(k); });
const KOSONG = new Set(['ApiTokens', 'PushSubs', 'ProcessedOps', 'AuditLogs']); const t0 = Date.now();
for (const s of process.argv.slice(2)) {
  await L.unsafe(`drop schema if exists ${s} cascade; create schema ${s}; create table ${s}.cermin_header(sheet text, tabel text, headers text[], tipe jsonb, jumlah_baris integer, sidik text, sinkron_at timestamptz); create table ${s}.cermin_meta(kunci text, nilai text, diubah_at timestamptz default now())`);
  const H = await P.begin('read only', tx => tx.unsafe(`select sheet, tabel, headers, tipe, jumlah_baris, sinkron_at::text sa from ${s}.cermin_header order by sheet`));
  const M = await P.begin('read only', tx => tx.unsafe(`select kunci from ${s}.cermin_meta`)); for (const m of M) await L`insert into ${L(s)}.cermin_meta(kunci,nilai) values(${m.kunci}, 'x')`;
  let n = 0;
  for (const h of H) {
    await L`insert into ${L(s)}.cermin_header values(${h.sheet}, ${h.tabel}, ${h.headers}, ${L.json(h.tipe)}, ${h.jumlah_baris}, '', ${h.sa})`;
    await L.unsafe(`create table ${s}."${h.tabel}"(baris integer primary key, nilai jsonb, data jsonb)`);
    if (KOSONG.has(h.sheet)) continue;
    for (let a = -1; ;) { const r = await P.begin('read only', async tx => { await tx.unsafe(`set local statement_timeout='20s'`); return tx.unsafe(`select baris, nilai::text v from ${s}."${h.tabel}" where baris > $1 order by baris limit 4000`, [a]); });
      if (!r.length) break; a = r[r.length - 1].baris; n += r.length;
      await L.unsafe(`insert into ${s}."${h.tabel}"(baris, nilai, data) select x.b, x.v::jsonb, (select jsonb_object_agg(h, coalesce(x.v::jsonb -> (i-1)::int, '""'::jsonb)) from unnest($3::text[]) with ordinality u(h,i)) from unnest($1::int[], $2::text[]) x(b,v)`, [r.map(x => x.baris), r.map(x => samar(x.v)), h.headers]);
      if (r.length < 4000) break; }
  }
  for (const [t, k] of [['work_orders_archive', 'id'], ['mechanic_points', 'wo_id'], ['approvals', 'wo_id'], ['scoring_snapshots', 'wo_id'], ['work_order_team', 'wo_id']]) await L.unsafe(`create index on ${s}.${t} ((data->>'${k}'))`);
  await L.unsafe(`analyze`); console.log(s, H.length, 'sheet', n, 'baris', Math.round((Date.now() - t0) / 1000) + ' dtk');
}
await P.end(); await L.end();
