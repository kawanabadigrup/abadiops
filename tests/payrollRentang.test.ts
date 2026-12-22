import { afterEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import * as modRumah from '../workers/bersama/gas-rumah.js';
import * as modLayanan from '../workers/bersama/gas-layanan.js';
import * as modHost from '../workers/bersama/gas-host.js';
import PROFIL from '../workers/bersama/profil-rumah.js';

/**
 * EXPORT PAYROLL HANYA MEMUAT PERIODENYA (21 Des 2026).
 *
 * Export payroll KMB TRA kehabisan memori karena memuat seluruh riwayat. Sekarang Worker meminta satu periode lewat RPC
 * cermin_baca_payroll. Yang dijaga di sini: rentang tidak boleh lebih sempit daripada periode yang dihitung kode GAS,
 * dan sheet yang dimuat sebagian tidak boleh pernah disimpan.
 */
const { buatWorkerRumah, rentangPayroll, periodeTermuat } = modRumah as any;
const { buatLayanan } = modLayanan as any;
const { buatHost } = modHost as any;
const P = PROFIL as any;

afterEach(() => { vi.unstubAllGlobals(); });

describe('rentangPayroll', () => {
  const KMB = 'run:generatePayrollReport', SUM = 'run:handleGeneratePayrollReport';

  it('mengikuti tanggal potong tiap rumah, dengan dua hari sela di kedua ujung', () => {
    const r = (rumah: string, th: number, bl: number) => rentangPayroll(P[rumah], KMB, ['month', th, bl, null, null, 'all', 't']);
    expect(r('kmbtra', 2026, 12)).toMatchObject({ rpc: 'cermin_baca_payroll', dari: '2026-11-14', sampai: '2026-12-17' });
    expect(r('kmbbupr', 2027, 1)).toMatchObject({ dari: '2026-12-14', sampai: '2027-01-17' });
    expect(r('kmbprojek', 2026, 12)).toMatchObject({ dari: '2026-11-24', sampai: '2026-12-27' });
    expect(rentangPayroll(P.sum, SUM, [{ filter_type: 'month', year: 2026, month: 11 }])).toMatchObject({ dari: '2026-10-30', sampai: '2026-12-02' });
  });

  it('memakai tanggal pilihan pengguna untuk filter rentang, dan null untuk masukan yang tidak dikenal', () => {
    expect(rentangPayroll(P.kmbtra, KMB, ['range', null, null, '2026-11-20', '2026-12-05', 'all', 't'])).toEqual({ rpc: 'cermin_baca_payroll', dari: '2026-11-18', sampai: '2026-12-07' });
    expect(rentangPayroll(P.sum, SUM, [{ filter_type: 'range', start_date: '2026-10-28', end_date: '2026-11-03' }])).toMatchObject({ dari: '2026-10-26', sampai: '2026-11-05' });
    expect(rentangPayroll(P.kmbtra, KMB, ['range', null, null, '2026-12-05', '2026-11-20'])).toBeNull();
    expect(rentangPayroll(P.kmbtra, KMB, ['range', null, null, '5 Des', '7 Des'])).toBeNull();
    expect(rentangPayroll(P.kmbtra, KMB, ['month', 2026, 13])).toBeNull();
    expect(rentangPayroll(P.kmbtra, 'run:handleCreateWO', ['month', 2026, 12])).toBeNull();
  });

  it('rentang longgarnya mencakup tanggal potong berapa pun', () => {
    const { longgar } = rentangPayroll(P.kmbtra, KMB, ['month', 2026, 12]);
    expect(longgar).toEqual({ rpc: 'cermin_baca_payroll', dari: '2026-10-30', sampai: '2027-01-02' });
  });
});

describe('periodeTermuat', () => {
  const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];

  it('menerima label kode GAS untuk semua bulan', () => {
    for (let b = 1; b <= 12; b++) {
      const lalu = b === 1 ? 12 : b - 1;
      const label = b === 1 ? '16 Des 2026 – 15 Jan 2027' : `16 ${BLN[lalu - 1]} – 15 ${BLN[b - 1]} 2027`;
      expect(periodeTermuat(label, rentangPayroll(P.kmbtra, 'run:generatePayrollReport', ['month', 2027, b])), label).toBe(true);
      const sum = `${BLN[b - 1]} 2027`;
      expect(periodeTermuat(sum, rentangPayroll(P.sum, 'run:handleGeneratePayrollReport', [{ filter_type: 'month', year: 2027, month: b }])), sum).toBe(true);
    }
  });

  it('menolak periode di luar rentang dan tulisan yang tidak dikenal', () => {
    const r = { dari: '2026-11-14', sampai: '2026-12-17' };
    expect(periodeTermuat('26 Nov – 25 Des 2026', r)).toBe(false);
    expect(periodeTermuat('10 Nov – 9 Des 2026', r)).toBe(false);
    expect(periodeTermuat('16 Nov – 15 Des 2025', r)).toBe(false);
    for (const x of ['', null, undefined, '16/11 – 15/12', 'Desember']) expect(periodeTermuat(x, r)).toBe(false);
  });
});

describe('Worker rumah: export payroll', () => {
  const SEMUA = ['ApiTokens', 'Config_Mechanics', 'WorkOrders', 'WorkOrders_Archive', 'MechanicPoints'];
  // Kode GAS tiruan: jumlahkan poin WO yang tanggalnya di dalam periode (tanggal potong milik GAS, bukan profil).
  function siapkan({ potongGas = 16, rpcAda = true, menulis = false } = {}) {
    const wo = ['2026-10-20', '2026-11-05', '2026-11-20', '2026-12-10', '2026-12-20'].map((t, i) => [`w${i}`, `${t}T05:00:00.000Z`]);
    const isi: Record<string, any> = {
      ApiTokens: { headers: ['id'], rows: [] }, Config_Mechanics: { headers: ['id'], rows: [] }, WorkOrders: { headers: ['id', 'tgl'], rows: [] },
      WorkOrders_Archive: { headers: ['id', 'tgl'], rows: wo }, MechanicPoints: { headers: ['wo_id', 'points'], rows: wo.map((w, i) => [w[0], 10 ** i]) },
    };
    const panggilan: any[] = []; const tulis: any[] = [];
    const lembar = (s: string, rows = isi[s].rows) => ({ headers: isi[s].headers, tanggal: isi[s].headers.map((h: string) => h === 'tgl'), rows: rows.map((r: any[]) => [...r]), sinkron_at: '2026-12-21T00:00:00Z' });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body)); const fn = String(url).split('/').pop();
      if (fn === 'cermin_tulis') { tulis.push(b.p_perubahan); return new Response('{}', { status: 200 }); }
      if (fn === 'cermin_baca_payroll') {
        panggilan.push({ fn, dari: b.p_dari, sampai: b.p_sampai });
        if (!rpcAda) return new Response('{"code":"PGRST202"}', { status: 404 });
        const masuk = wo.filter((w) => w[1]!.slice(0, 10) >= b.p_dari && w[1]!.slice(0, 10) <= b.p_sampai).map((w) => w[0]);
        const sheets = Object.fromEntries(b.p_hanya.map((s: string) => [s, lembar(s, ['WorkOrders_Archive', 'MechanicPoints'].includes(s) ? isi[s].rows.filter((r: any[]) => masuk.includes(r[0])) : undefined)]));
        return new Response(JSON.stringify({ meta: {}, semua_sheet: SEMUA, sebagian: ['WorkOrders_Archive', 'MechanicPoints'], sheets }), { status: 200 });
      }
      const minta = b.p_hanya || SEMUA.filter((s) => !(b.p_tidak_dimuat || []).includes(s));
      if (minta.length) panggilan.push({ fn, minta });
      return new Response(JSON.stringify({ meta: {}, semua_sheet: SEMUA, sheets: Object.fromEntries(minta.filter((s: string) => isi[s]).map((s: string) => [s, lembar(s)])) }), { status: 200 });
    }));
    const bundel = {
      INFO: { versi: 1, zonaSkrip: 'Asia/Jakarta', fungsiWeb: ['generatePayrollReport'] }, HTML: {},
      gasKamar: (L: any) => ({ fungsiWeb: { generatePayrollReport: (_: string, th: number, bl: number) => {
        const D = L.Date; const mulai = new D(th, bl - 2, potongGas); const akhir = new D(th, bl - 1, potongGas - 1, 23, 59, 59);
        const ss = L.SpreadsheetApp.getActiveSpreadsheet(); const baca = (s: string) => ss.getSheetByName(s).getDataRange().getValues().slice(1);
        const dalam = baca('WorkOrders_Archive').filter((r: any[]) => r[1] >= mulai && r[1] <= akhir).map((r: any[]) => r[0]);
        const total = baca('MechanicPoints').filter((r: any[]) => dalam.includes(r[0])).reduce((s: number, r: any[]) => s + r[1], 0);
        if (menulis) ss.getSheetByName('MechanicPoints').appendRow(['baru', 1]);
        const B = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        return { success: true, data: { total, period: `${potongGas} ${B[bl - 2]} – ${potongGas - 1} ${B[bl - 1]} ${th}` } };
      } } }),
    };
    const env: any = { RUMAH: 'kmbtra', GAS_URL: '', SUPABASE_URL: 'https://supa.uji', SUPABASE_SERVICE_ROLE_KEY: 'x',
      PINTU: { fetch: async () => new Response(JSON.stringify({ success: true, switches: { kmbtra: 'supabase' } })) } };
    const jalan = async () => (await (buatWorkerRumah(bundel) as any).fetch(new Request('https://k.uji/web/run', { method: 'POST', headers: { 'X-Tanpa-Lintas': '1' },
      body: JSON.stringify({ fn: 'generatePayrollReport', args: ['month', 2026, 12, null, null, 'all', 'token-uji'] }) }), env, { waitUntil() {} })).json();
    return { jalan, panggilan, tulis };
  }

  it('memuat satu periode saja dan hasilnya benar', async () => {
    const u = siapkan();
    expect((await u.jalan()).hasil.data.total).toBe(1100);          // 20 Nov + 10 Des
    expect(u.panggilan.filter((x) => x.fn === 'cermin_baca_payroll').at(-1)).toMatchObject({ dari: '2026-11-14', sampai: '2026-12-17' });
    expect(u.panggilan.some((x) => x.fn === 'cermin_baca')).toBe(false);
  });

  it('tanggal potong GAS berbeda dari profil: dimuat ulang lebih lebar, tidak ada poin yang hilang', async () => {
    const u = siapkan({ potongGas: 5 });                             // GAS: 5 Nov – 4 Des; profil: 16
    expect((await u.jalan()).hasil.data.total).toBe(110);           // 5 Nov + 20 Nov
    expect(u.panggilan.at(-1)).toMatchObject({ fn: 'cermin_baca_payroll', dari: '2026-10-30', sampai: '2027-01-02' });
  });

  it('RPC belum terpasang: jatuh ke pemuatan utuh dengan hasil yang sama', async () => {
    const u = siapkan({ rpcAda: false });
    expect((await u.jalan()).hasil.data.total).toBe(1100);
    expect(u.panggilan.at(-1).fn).toBe('cermin_baca');
  });

  it('tidak pernah menyimpan sheet yang hanya dimuat sebagian', async () => {
    const u = siapkan({ menulis: true });
    expect((await u.jalan()).hasil.data.total).toBe(1100);
    expect(u.panggilan.at(-1).fn).toBe('cermin_baca');               // diulang dengan memuat utuh
    expect(u.tulis).toHaveLength(1);
    expect(u.tulis[0].MechanicPoints.tulis.map((x: any) => x.baris ?? x[0])).toEqual([7]);   // baris ke-7: sesudah kelima baris lama
  });
});

describe('gas-layanan: pemformat tanggal yang dipakai ulang', () => {
  it('sama persis dengan toLocale*String bawaan', () => {
    const L = buatLayanan({ zonaSkrip: 'Asia/Jakarta', sheets: {}, dilewati: [] }, buatHost());
    const waktu = ['2026-11-15T17:00:00.000Z', '2026-12-31T16:59:59.999Z', '2026-12-31T17:00:00.000Z', '2027-02-28T03:04:05.000Z'];
    const pilihan: any[] = [undefined, {}, { day: '2-digit', month: 'short', year: 'numeric' }, { weekday: 'long', day: 'numeric', month: 'long' }, { hour: '2-digit', minute: '2-digit' },
      { hour: '2-digit', minute: '2-digit', hour12: false, day: 'numeric' }, { timeZone: 'Asia/Makassar', year: 'numeric' }, { hour12: false }];
    for (const w of waktu) for (const o of pilihan) for (const l of ['id-ID', 'en-US', undefined]) for (const f of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'] as const) {
      for (let k = 0; k < 2; k++) expect(new L.Date(w)[f](l, o), `${w} ${l} ${JSON.stringify(o)} ${f}`).toBe((new Date(w) as any)[f](l, { timeZone: 'Asia/Jakarta', ...o }));
    }
    expect(new L.Date('2026-12-21T03:00:00.000Z').toLocaleDateString('id-ID', { dateStyle: 'medium' })).toBe(new Date('2026-12-21T03:00:00.000Z').toLocaleDateString('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' }));
    expect(new L.Date(NaN).toLocaleDateString('id-ID', { day: 'numeric' })).toBe('Invalid Date');
  });
});

describe('xlsx: dimampatkan sambil disusun', () => {
  it('lembar yang jauh lebih besar dari satu potongan tetap terbaca utuh', async () => {
    const L = buatLayanan({ zonaSkrip: 'Asia/Jakarta', sheets: {}, dilewati: [] }, buatHost());
    const ss = L.SpreadsheetApp.create('besar'); const sh = ss.getActiveSheet(); const n = 12000;
    const isi = Array.from({ length: n }, (_, i) => [i, `WO-×${i} é漢`, i / 7, i % 2 === 0]);
    sh.getRange(1, 1, n, 4).setValues(isi);
    const id = ss.getId();
    const b64 = L.Utilities.base64Encode(L.UrlFetchApp.fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx&id=${id}`, {}).getBlob().getBytes());
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(b64, 'base64') as any);
    const ws = wb.worksheets[0]!;
    expect(ws.rowCount).toBe(n);
    for (const i of [0, 1, 4999, 7777, n - 1]) expect([1, 2, 3, 4].map((k) => ws.getCell(i + 1, k).value)).toEqual(isi[i]);
  });
});
