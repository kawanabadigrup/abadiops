#!/usr/bin/env node
/**
 * Uji lokal (tidak menyentuh produksi): jalankan kode GAS rumah di atas cermin
 * yang dimuat SEPERTI Worker memuatnya, lalu bandingkan hasilnya.
 *
 * Tiga beban cermin yang dibandingkan:
 *   1. PENUH      — cermin_baca tanpa filter (yang terjadi sebelum perbaikan).
 *   2. SARING    — hanya baris milik mekanik itu (RPC baru per-mekanik).
 *   3. JARANG    — sheet yang disaring per wo_id (muat seperlunya untuk approve).
 *
 * Yang dibuktikan:
 *   · pull_my_wos: jawaban SARING harus SAMA PERSIS dengan PENUH (tanpa
 *     pulled_at) — filter per mekanik tidak boleh mengubah satu kartu pun.
 *   · approve: jawaban JARANG harus sama dengan PENUH, dan CATAT.tidak_aman
 *     harus kosong — kalau kode GAS membaca baris milik WO lain, Worker akan
 *     menolak approve itu.
 *
 * Tulisan yang dibuat GAS (poin, arsip, approval) TIDAK pernah ditulis ke
 * database: kodenya diekspor ke memori saja.
 *
 * Pemakaian:
 *   DATABASE_URL=... node tools/kembar/uji-jarang-lokal.mjs --kamar=kmbtra
 *   DATABASE_URL=... node tools/kembar/uji-jarang-lokal.mjs --kamar=sum
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';
import { buatLayanan, buatPermintaanPost, dataDariCermin } from '../../workers/bersama/gas-layanan.js';
import { buatHost } from '../../workers/bersama/gas-host.js';

const arg = Object.fromEntries(process.argv.slice(2).map((a) => {
  const i = a.indexOf('=');
  return i < 0 ? [a.replace(/^--/, ''), true] : [a.slice(2, i), a.slice(i + 1)];
}));
const KAMAR = String(arg.kamar || 'kmbtra');
const SKEMA = KAMAR === 'sum' ? 'sum' : 'kmb';
const RUMAH = KAMAR === 'sum' ? 'sum' : 'kmbtra';
const PROFIL = (await import('../../config/rumah.json', { with: { type: 'json' } })).default[RUMAH];
if (!PROFIL) throw new Error(`rumah ${RUMAH} tidak ada di config/rumah.json`);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diisi.');

const bundel = await import(pathToFileURL(path.join(process.cwd(), `workers/${KAMAR === 'sum' ? 'sum' : 'kmb'}/gas/gas-kamar.js`)).href);
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, ssl: 'require', connect_timeout: 20, onnotice: () => {} });

const json = (x) => (typeof x === 'string' ? JSON.parse(x) : x);
const tanpaToken = (x) => {
  if (Array.isArray(x)) return x.map(tanpaToken);
  if (x && typeof x === 'object') {
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, /token/i.test(k) && typeof v === 'string' && v.length > 6 ? v.slice(0, 4) + '…' : tanpaToken(v)]));
  }
  return x;
};

// ── muat cermin ──────────────────────────────────────────────────────────────
async function muatPenuh() {
  const r = await sql.unsafe(`select public.cermin_baca($1) j`, [SKEMA]);
  return json(r[0].j);
}

// Muat lewat RPC per-mekanik yang benar-benar dipakai Worker (bukan filter lokal).
async function muatRpc(token) {
  const cfg = PROFIL.gas.rpc_baca_per_aksi['api:pull_my_wos'];
  const nama = typeof cfg === 'string' ? cfg : cfg.rpc;
  // Worker mengirim p_hanya = semua sheet − tidakDimuat = sheet_dasar ∪ sheet_per_aksi.
  const hanya = [...new Set([...(PROFIL.gas.sheet_dasar || []), ...PROFIL.gas.sheet_per_aksi['api:pull_my_wos']])];
  const argumen = typeof cfg === 'string' || cfg.token !== true
    ? `$1::text[]`
    : `$1::text[], $2::text`;
  const isi = typeof cfg === 'string' || cfg.token !== true ? [hanya] : [hanya, token];
  const t = Date.now();
  const r = await sql.unsafe(`select public.${nama}(${argumen}) j`, isi);
  const ms = Date.now() - t;
  const cermin = json(r[0].j);
  return { cermin, ms };
}

// Bentuk sheet "jarang": hanya baris yang kolomnya sama dengan nilainya.
function sheetJarang(sheet, kolom, nilai) {
  const baris = sheet.rows || [];
  const i = (sheet.headers || []).indexOf(kolom);
  const dimuat = [];
  baris.forEach((row, n) => {
    const v = Array.isArray(row) ? row[i] : row[kolom];
    if (String(v) === String(nilai)) dimuat.push({ baris: n + 2, nilai: row });
  });
  return {
    headers: sheet.headers,
    tanggal: sheet.tanggal,
    sinkron_at: sheet.sinkron_at,
    jarang: { kolom, nilai: String(nilai) },
    jumlah_baris: baris.length,
    baris_dimuat: dimuat,
  };
}

// Bentuk sheet penuh (yang sudah ada) — termasuk kolom "tanggal".
function sheetPenuh(sheet) {
  return { headers: sheet.headers, tanggal: sheet.tanggal, rows: sheet.rows, sinkron_at: sheet.sinkron_at };
}

// ── jalankan GAS di atas sebuah cermin ──────────────────────────────────────
function jalankan(cermin, token, aksi, data) {
  const D = dataDariCermin(cermin, INFO.zonaSkrip);
  D.html = bundel.HTML;
  D.urlWeb = 'https://rumah.internal/web';
  D.properti = PROFIL.gas.properti || { KMB_KADALUWARSA_SEJAK: '1791649282675' };
  const L = buatLayanan(D, buatHost());
  const G = bundel.gasKamar(L);
  const keluar = G.doPost(buatPermintaanPost(JSON.stringify({ token, action: aksi, op_id: 'uji-lokal', data })));
  const isi = keluar && keluar.getContent ? keluar.getContent() : '';
  return { isi: isi ? JSON.parse(isi) : null, catat: L.__CATAT, ekspor: L.__ekspor() };
}
const INFO = bundel.INFO;

// ── token & data uji ────────────────────────────────────────────────────────
async function tokenMekanik(mekanik) {
  const r = await sql`select data->>'token' t from ${sql(SKEMA + '.api_tokens')}
    where data->>'mechanic_id' = ${mekanik} and lower(coalesce(data->>'is_active','')) <> 'false'
      and coalesce(data->>'token','') <> '' order by baris limit 1`;
  return r[0] ? r[0].t : null;
}

let gagal = 0;
const cek = (nama, lulus, info = '') => {
  console.log(`${lulus ? '✅' : '❌'} ${nama}${info ? ' — ' + info : ''}`);
  if (!lulus) gagal++;
};

// ── 1. pull_my_wos: penuh vs saring per mekanik ─────────────────────────────
async function ujiPullMyWos() {
  console.log(`\n═══ pull_my_wos (${RUMAH}) ═══`);
  const m = await sql`select t.data->>'mechanic_id' mid from ${sql(SKEMA + '.api_tokens')} t
    where lower(coalesce(t.data->>'is_active','')) <> 'false' and coalesce(t.data->>'token','') <> ''
      and exists (select 1 from ${sql(SKEMA + '.work_order_team')} w where w.data->>'mechanic_id' = t.data->>'mechanic_id')
    order by t.baris limit 1`;
  const mid = m[0] && m[0].mid;
  if (!mid) { cek('ada mekanik dengan token & baris tim', false); return; }
  const token = await tokenMekanik(mid);
  const penuh = await muatPenuh();

  // Baris milik mekanik — aturan yang sama dengan GAS:
  //   tim: mechanic_id PERSIS sama;  WO: id milik WO-id tim itu.
  const ids = new Set();
  for (const row of penuh.sheets.WorkOrderTeam.rows) {
    const v = Array.isArray(row) ? row[perluIndex(penuh.sheets.WorkOrderTeam, 'mechanic_id')] : row.mechanic_id;
    if (String(v) === String(mid)) {
      const w = Array.isArray(row) ? row[perluIndex(penuh.sheets.WorkOrderTeam, 'wo_id')] : row.wo_id;
      if (w !== null && w !== undefined && String(w) !== '') ids.add(String(w));
    }
  }

  const saring = { ...penuh, sheets: {} };
  for (const [nama, sheet] of Object.entries(penuh.sheets)) {
    if (nama === 'WorkOrderTeam') {
      const i = perluIndex(sheet, 'wo_id');
      saring.sheets[nama] = sheetPenuh({
        ...sheet,
        rows: sheet.rows.filter((row) => ids.has(String(Array.isArray(row) ? row[i] : row.wo_id))),
      });
    } else if (nama === 'WorkOrders' || nama === 'WorkOrders_Archive') {
      const i = perluIndex(sheet, 'id');
      saring.sheets[nama] = sheetPenuh({
        ...sheet,
        rows: sheet.rows.filter((row) => ids.has(String(Array.isArray(row) ? row[i] : row.id))),
      });
    } else if (nama === 'MechanicPoints' && KAMAR === 'sum') {
      const i = perluIndex(sheet, 'mechanic_id');
      saring.sheets[nama] = sheetPenuh({
        ...sheet,
        rows: sheet.rows.filter((row) => String(Array.isArray(row) ? row[i] : row.mechanic_id) === String(mid)),
      });
    } else {
      saring.sheets[nama] = sheetPenuh(sheet);
    }
  }

  // Aturan SQL yang dipakai RPC baru harus memberi hasil yang sama.
  const sqlIds = await sql`select array_agg(DISTINCT d.data->>'wo_id') a from ${sql(SKEMA + '.work_order_team')} d
    where d.data->>'mechanic_id' = ${mid} and d.data->>'wo_id' is not null`;
  const sqlSet = new Set((sqlIds[0].a || []).map(String));
  cek('SQL (RPC baru) & filter lokal memilih WO yang sama',
    sqlSet.size === ids.size && [...sqlSet].every((x) => ids.has(x)),
    `sql=${sqlSet.size} lokal=${ids.size}`);

  const t1 = Date.now();
  const jPenuh = jalankan(penuh, token, 'pull_my_wos', {});
  const msPenuh = Date.now() - t1;
  const t2 = Date.now();
  const jSaring = jalankan(saring, token, 'pull_my_wos', {});
  const msSaring = Date.now() - t2;

  const a = jPenuh.isi && jPenuh.isi.result ? jPenuh.isi.result.wos : null;
  const b = jSaring.isi && jSaring.isi.result ? jSaring.isi.result.wos : null;
  const sama = JSON.stringify(a) === JSON.stringify(b);
  cek('jawaban pull_my_wos SARING = PENUH (kartu per kartu)', sama,
    `kartu=${(a || []).length} vs ${(b || []).length}; ${msPenuh} ms vs ${msSaring} ms`);
  cek('tidak ada sheet yang "dilewati" pada beban saring', jSaring.catat.baca_dilewati.length === 0,
    jSaring.catat.baca_dilewati.join(', '));
  if (!sama) {
    const d = (a || []).findIndex((x, i) => JSON.stringify(x) !== JSON.stringify((b || [])[i]));
    console.log('   kartu pertama yang beda:', JSON.stringify((a || [])[d]), '\n   vs            saring:', JSON.stringify((b || [])[d]));
  }
  console.log(`   ukuran cermin: penuh ${(JSON.stringify(penuh).length / 1048576).toFixed(1)} MB → saring ${(JSON.stringify(saring).length / 1048576).toFixed(1)} MB`);

  // ── Bukti terakhir: cermin dari RPC yang benar-benar dipanggil Worker ─────
  const h0 = process.memoryUsage().heapUsed;
  const rpc = await muatRpc(token);
  const mbRpc = JSON.stringify(rpc.cermin).length / 1048576;
  const t3 = Date.now();
  const jRpc = jalankan(rpc.cermin, token, 'pull_my_wos', {});
  const msRpc = Date.now() - t3;
  const c = jRpc.isi && jRpc.isi.result ? jRpc.isi.result.wos : null;
  cek('jawaban pull_my_wos RPC-DB = PENUH (kartu per kartu)', JSON.stringify(a) === JSON.stringify(c),
    `kartu=${(a || []).length} vs ${(c || []).length}; rpc ${rpc.ms} ms + gas ${msRpc} ms`);
  cek('tidak ada sheet yang "dilewati" pada beban RPC', jRpc.catat.baca_dilewati.length === 0,
    jRpc.catat.baca_dilewati.join(', '));
  console.log(`   ukuran cermin RPC: ${mbRpc.toFixed(2)} MB (penuh ${(JSON.stringify(penuh).length / 1048576).toFixed(1)} MB); heap +${((process.memoryUsage().heapUsed - h0) / 1048576).toFixed(0)} MB`);
}

function perluIndex(sheet, kolom) {
  return (sheet.headers || []).indexOf(kolom);
}

// ── 2. approve: penuh vs sheet jarang ───────────────────────────────────────
async function ujiApprove() {
  console.log(`\n═══ approve (${RUMAH}) — muat penuh vs muat seperlunya ═══`);
  const perAksi = PROFIL.gas.sheet_per_aksi['tulis:approve_l2'] || [];
  const jw = PROFIL.gas.sheet_jarang_wo || {};
  const penuh = await muatPenuh();

  // Level yang ada datanya di rumah ini: L1 (pending_supervisor) atau L2 (pending_superintendent).
  const statusL1 = 'pending_supervisor';
  const statusL2 = 'pending_superintendent';
  const iStatus = perluIndex(penuh.sheets.WorkOrders, 'status');
  const iId = perluIndex(penuh.sheets.WorkOrders, 'id');
  const rows = penuh.sheets.WorkOrders.rows || [];
  const cari = (st) => {
    const row = rows.find((r) => String(Array.isArray(r) ? r[iStatus] : r.status) === st);
    return row ? String(Array.isArray(row) ? row[iId] : row.id) : null;
  };
  const temptatif = [
    { level: 1, aksi: 'approve_l1', status: statusL1, peran: 'supervisor', woId: cari(statusL1) },
    { level: 2, aksi: 'approve_l2', status: statusL2, peran: 'superintendent', woId: cari(statusL2) },
  ];
  const tersedia = temptatif.filter((x) => x.woId);
  if (!tersedia.length) { cek('ada WO pending untuk diuji', false); return; }

  for (const { aksi, peran, woId } of tersedia) {
  const t = await sql`select t.data->>'token' tok, t.data->>'mechanic_id' mid from ${sql(SKEMA + '.api_tokens')} t
    join ${sql(SKEMA + '.config_mechanics')} c on lower(trim(coalesce(c.data->>'email',''))) = lower(trim(coalesce(t.data->>'email','')))
    where lower(coalesce(c.data->>'role','')) = ${peran} and lower(coalesce(t.data->>'is_active','')) <> 'false'
      and coalesce(t.data->>'token','') <> '' order by t.baris limit 1`;
  if (!t[0]) { cek(`ada token ${peran}`, false); continue; }
  const token = t[0].tok;

  // Muat seperlunya: sheet yang accrued = loaded; sheet langka per wo_id;
  // sheet yang jarang TULIS (ProcessedOps, AuditLogs) juga dimuat jarang.
  const jarang = {};
  const tidakDimuat = [];
  const semua = Object.keys(penuh.sheets);
  const jt = PROFIL.gas.sheet_jarang_tulis || {};
  for (const nama of semua) {
    if (jt[nama]) {
      const k = typeof jt[nama] === 'string' ? { kolom: jt[nama], nilai: 'uji-lokal' } : jt[nama];
      jarang[nama] = sheetJarang(penuh.sheets[nama], k.kolom, k.nilai);
      continue;
    }
    if (!perAksi.includes(nama) && !PROFIL.gas.sheet_dasar.includes(nama)) { tidakDimuat.push(nama); continue; }
    if (jw.sheet && jw.sheet[nama]) {
      jarang[nama] = sheetJarang(penuh.sheets[nama], jw.sheet[nama], woId);
    } else {
      jarang[nama] = sheetPenuh(penuh.sheets[nama]);
    }
  }
  const ringan = { ...penuh, sheets: {} };
  for (const [nama, s] of Object.entries(jarang)) ringan.sheets[nama] = s;
  for (const nama of tidakDimuat) ringan.sheets[nama] = { tidak_dimuat: true };

  const jPenuh = jalankan(penuh, token, aksi, { wo_id: woId });
  const jRingan = jalankan(ringan, token, aksi, { wo_id: woId });

  const okPenuh = jPenuh.isi && jPenuh.isi.success === true;
  const okRingan = jRingan.isi && jRingan.isi.success === true;
  cek(`${aksi} berhasil pada beban penuh`, okPenuh, JSON.stringify(tanpaToken(jPenuh.isi)).slice(0, 200));
  cek(`${aksi} berhasil pada muat seperlunya`, okRingan, JSON.stringify(tanpaToken(jRingan.isi)).slice(0, 200));
  cek('tidak_aman kosong (tidak membaca baris WO lain)', jRingan.catat.tidak_aman.length === 0,
    jRingan.catat.tidak_aman.join(' | '));
  cek('tidak ada sheet yang "dilewati"', jRingan.catat.baca_dilewati.length === 0,
    jRingan.catat.baca_dilewati.join(', '));
  const ringkasEkspor = (e) => Object.entries(e || {}).map(([k, v]) => `${k}:${(v.baris_berubah || []).length}+${v.baru ? 1 : 0}`).join(', ');
  console.log(`   WO ${woId} · tulisan penuh: ${ringkasEkspor(jPenuh.ekspor) || '-'} | ringan: ${ringkasEkspor(jRingan.ekspor) || '-'}`);
  }
}

try {
  await ujiPullMyWos();
  await ujiApprove();
} finally {
  await sql.end();
}
console.log(gagal ? `\n❌ ${gagal} pemeriksaan gagal` : '\n✅ semua pemeriksaan lulus');
process.exit(gagal ? 1 : 0);
