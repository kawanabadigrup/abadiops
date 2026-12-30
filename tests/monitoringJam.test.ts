import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buatLayanan } from '../workers/bersama/gas-layanan.js';
import { sisipkanKeHtml } from '../workers/bersama/gas-web.js';
import {
  daftarPeriodePayroll,
  hitungJamKerjaWo,
  hitungJamMonitoringDariGas,
  hitungJamMonitoringDariLayanan,
  kunciShiftLokal,
  sisipkanJamMonitoringHtml,
} from '../workers/bersama/monitoring-jam.js';
import workerKmbProjek from '../workers/kmbprojek/src/index.js';

const windows: Window[] = [];

function buatJendela(html: string) {
  const browser = new Window();
  windows.push(browser);
  browser.document.documentElement.innerHTML = html;
  return browser;
}

function ekstrakSkripMonitoring(html: string): string {
  const idx = html.indexOf('window.__MON_HOURS__');
  if (idx === -1) throw new Error('Skrip monitoring tidak ditemukan di HTML');
  const start = html.lastIndexOf('<script>', idx);
  const end = html.indexOf('</script>', idx);
  if (start === -1 || end === -1) throw new Error('Tag <script> monitoring tidak lengkap');
  return html.slice(start + '<script>'.length, end);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  for (const w of windows) w.close();
  windows.length = 0;
});

describe('monitoring-jam: Working Hours per periode payroll', () => {
  it('menghitung jam kerja dari start_time - end_time dan fallback ke actual_hours', () => {
    expect(
      hitungJamKerjaWo({
        start_time: '2026-12-27T01:00:00Z',
        end_time: '2026-12-27T03:30:00Z',
        actual_hours: 1,
      })
    ).toBeCloseTo(2.5, 5);

    expect(hitungJamKerjaWo({ start_time: '', end_time: '', actual_hours: 1.75 })).toBe(1.75);
    expect(
      hitungJamKerjaWo({
        start_time: '2026-12-27T05:00:00Z',
        end_time: '2026-12-27T03:00:00Z',
        actual_hours: 0,
      })
    ).toBe(0);
    expect(hitungJamKerjaWo({ start_time: 'bukan-tanggal', end_time: 'bukan-tanggal', actual_hours: -2 })).toBe(0);
  });

  it('membuat daftar periode payroll lintas tahun sesuai cut-off rumah (WIB & WITA)', () => {
    const acuanMs = Date.parse('2026-12-28T05:00:00Z'); // 28 Des 2026 12:00 WIB / 13:00 WITA

    const p26 = daftarPeriodePayroll(26, 3, acuanMs, 'Asia/Jakarta');
    expect(p26.map((p) => p.label)).toEqual([
      '26 Des 2026 – 25 Jan 2027',
      '26 Nov – 25 Des 2026',
      '26 Okt – 25 Nov 2026',
    ]);
    expect(p26[0].kunci).toBe('2027-01');

    const p16 = daftarPeriodePayroll(16, 2, acuanMs, 'Asia/Jakarta');
    expect(p16.map((p) => p.label)).toEqual([
      '16 Des 2026 – 15 Jan 2027',
      '16 Nov – 15 Des 2026',
    ]);

    const p1 = daftarPeriodePayroll(1, 3, acuanMs, 'Asia/Makassar');
    expect(p1.map((p) => p.label)).toEqual([
      '1 Des – 31 Des 2026',
      '1 Nov – 30 Nov 2026',
      '1 Okt – 31 Okt 2026',
    ]);
    expect(p1[0].kunci).toBe('2026-12');
    // 1 Des 2026 00:00 WITA = 30 Nov 2026 16:00 UTC
    expect(new Date(p1[0].mulaiMs).toISOString()).toBe('2026-11-30T16:00:00.000Z');
  });

  it('mengagregasi jam & jumlah WO per mekanik dari layanan GAS (kompatibilitas lama)', () => {
    const acuanMs = Date.parse('2026-12-28T05:00:00Z');
    const mockG = {
      PAYROLL_CUTOFF_TANGGAL: 26,
      readAllWorkOrdersBothSheets: () => [
        {
          id: 'wo-1',
          status: 'approved',
          start_time: '2026-12-27T01:00:00Z',
          end_time: '2026-12-27T03:00:00Z', // 2 jam
          superintendent_approved_at: '2026-12-27T04:00:00Z',
        },
        {
          id: 'wo-2',
          status: 'pending_supervisor',
          start_time: '2026-12-28T00:00:00Z',
          end_time: '2026-12-28T01:30:00Z', // 1.5 jam
        },
        {
          id: 'wo-3',
          status: 'approved',
          start_time: '2026-12-10T01:00:00Z',
          end_time: '2026-12-10T04:00:00Z', // 3 jam (periode Nov-Des)
          superintendent_approved_at: '2026-12-10T05:00:00Z',
        },
        {
          id: 'wo-skip-1',
          status: 'cancelled',
          start_time: '2026-12-27T00:00:00Z',
          end_time: '2026-12-27T05:00:00Z',
        },
        {
          id: 'wo-skip-2',
          status: 'pending_mechanic_work',
          start_time: '2026-12-27T00:00:00Z',
          end_time: '2026-12-27T05:00:00Z',
        },
      ],
      queryRows: () => [
        { wo_id: 'wo-1', mechanic_id: 'M1' },
        { wo_id: 'wo-1', mechanic_id: 'M2' },
        { wo_id: 'wo-2', mechanic_id: 'M1' },
        { wo_id: 'wo-3', mechanic_id: 'M1' },
        { wo_id: 'wo-skip-1', mechanic_id: 'M1' },
        { wo_id: 'wo-skip-2', mechanic_id: 'M1' },
      ],
    };

    const hasil = hitungJamMonitoringDariGas(mockG, { acuanMs, jumlah: 2 });
    expect(hasil).not.toBeNull();
    expect(hasil?.cutoff).toBe(26);
    expect(hasil?.byPeriod['2027-01'].M1).toEqual({ hours: 3.5, count: 2, shifts: 2, avgPerShift: 1.75 });
    expect(hasil?.byPeriod['2027-01'].M2).toEqual({ hours: 2, count: 1, shifts: 1, avgPerShift: 2 });
    expect(hasil?.byPeriod['2026-12'].M1).toEqual({ hours: 3, count: 1, shifts: 1, avgPerShift: 3 });
    expect(hasil?.summaryByPeriod['2027-01']).toEqual({ totalHours: 5.5, totalCount: 3, totalShifts: 3, avgPerShift: 1.83 });
    expect(hasil?.summaryByPeriod['2026-12']).toEqual({ totalHours: 3, totalCount: 1, totalShifts: 1, avgPerShift: 3 });
  });

  it('mengelompokkan shift siang (07:00-18:59) dan shift malam lintas tengah malam (19:00-06:59)', () => {
    const wib = 7 * 3600 * 1000;
    // 2026-12-27 08:00 WIB -> S1
    expect(kunciShiftLokal(Date.parse('2026-12-27T01:00:00Z'), wib)).toBe('2026-12-27#S1');
    // 2026-12-27 18:30 WIB -> S1
    expect(kunciShiftLokal(Date.parse('2026-12-27T11:30:00Z'), wib)).toBe('2026-12-27#S1');
    // 2026-12-27 22:00 WIB -> S2 tanggal 27
    expect(kunciShiftLokal(Date.parse('2026-12-27T15:00:00Z'), wib)).toBe('2026-12-27#S2');
    // 2026-12-28 02:00 WIB -> tetap S2 tanggal 27 (lintas tengah malam)
    expect(kunciShiftLokal(Date.parse('2026-12-27T19:00:00Z'), wib)).toBe('2026-12-27#S2');
  });

  it('membaca langsung dari layanan buatLayanan (dedup arsip, mulaiBerlakuMs, tanpa token/email di nameToId)', () => {
    const acuanMs = Date.parse('2026-12-28T05:00:00Z');
    const L = (buatLayanan as any)({
      zonaSkrip: 'Asia/Jakarta',
      sheets: {
        Config_Mechanics: {
          headers: ['mechanic_id', 'mechanic_name', 'email', 'role', 'section', 'is_active'],
          tanggal: [false, false, false, false, false, false],
          rows: [
            ['VES-007', 'BAYU AJI', 'bayu@contoh.test', 'mechanic', 'vessel', true],
            ['MNT-009', 'ALAN AROHIM', 'alan@contoh.test', 'mechanic', 'maintenance', true],
          ],
        },
        WorkOrders: {
          headers: ['id', 'status', 'start_time', 'end_time', 'actual_hours', 'submitted_at', 'superintendent_approved_at'],
          tanggal: [false, false, true, true, false, true, true],
          rows: [
            ['wo-a', 'approved', '2026-12-27T01:00:00.000Z', '2026-12-27T03:00:00.000Z', 2, '2026-12-27T03:05:00.000Z', '2026-12-27T04:00:00.000Z'],
            ['wo-lama', 'approved', '2026-08-10T01:00:00.000Z', '2026-08-10T05:00:00.000Z', 4, '2026-08-10T05:05:00.000Z', '2026-08-10T06:00:00.000Z'],
          ],
        },
        WorkOrders_Archive: {
          headers: ['id', 'status', 'start_time', 'end_time', 'actual_hours', 'submitted_at', 'superintendent_approved_at'],
          tanggal: [false, false, true, true, false, true, true],
          rows: [
            // Duplikat id dengan WorkOrders: wajib dihitung sekali saja
            ['wo-a', 'approved', '2026-12-27T01:00:00.000Z', '2026-12-27T03:00:00.000Z', 2, '2026-12-27T03:05:00.000Z', '2026-12-27T04:00:00.000Z'],
            ['wo-b', 'approved', '2026-12-12T01:00:00.000Z', '2026-12-12T04:30:00.000Z', 3.5, '2026-12-12T04:35:00.000Z', '2026-12-12T05:00:00.000Z'],
          ],
        },
        WorkOrderTeam: {
          headers: ['id', 'wo_id', 'mechanic_id', 'percentage'],
          tanggal: [false, false, false, false],
          rows: [
            ['t1', 'wo-a', 'VES-007', 100],
            ['t2', 'wo-a', 'VES-007', 100], // duplikat anggota dalam WO sama
            ['t3', 'wo-b', 'VES-007', 50],
            ['t4', 'wo-b', 'MNT-009', 50],
            ['t5', 'wo-lama', 'VES-007', 100],
          ],
        },
      },
    });

    const hasil = hitungJamMonitoringDariLayanan(L, {
      cutoff: 26,
      zonaWaktu: 'Asia/Jakarta',
      jumlah: 6,
      acuanMs,
      mulaiBerlakuMs: Date.parse('2026-08-15T17:00:00Z'),
    });

    expect(hasil).not.toBeNull();
    expect(hasil?.periods).toHaveLength(6);
    expect(hasil?.byPeriod['2027-01']['VES-007']).toEqual({ hours: 2, count: 1, shifts: 1, avgPerShift: 2 });
    expect(hasil?.byPeriod['2026-12']['VES-007']).toEqual({ hours: 3.5, count: 1, shifts: 1, avgPerShift: 3.5 });
    expect(hasil?.byPeriod['2026-12']['MNT-009']).toEqual({ hours: 3.5, count: 1, shifts: 1, avgPerShift: 3.5 });
    expect(hasil?.byPeriod['2026-08']).toEqual({});
    expect(hasil?.nameToId).toEqual({
      'bayu aji': 'VES-007',
      'alan arohim': 'MNT-009',
    });
    expect(JSON.stringify(hasil)).not.toContain('bayu@contoh.test');
    expect(JSON.stringify(hasil)).not.toContain('alan@contoh.test');
  });

  it('menyisipkan UI periode & badge jam hanya pada HTML yang memuat mechanicGrid', () => {
    const data = {
      cutoff: 26,
      zonaWaktu: 'Asia/Jakarta',
      periods: [{ kunci: '2027-01', label: '26 Des 2026 – 25 Jan 2027' }],
      byPeriod: {},
      nameToId: {},
    };
    const htmlBiasa = '<html><body><div>Halo</div></body></html>';
    expect(sisipkanJamMonitoringHtml(htmlBiasa, data)).toBe(htmlBiasa);

    const htmlMon = '<html><body><div id="mechanicGrid"></div></body></html>';
    const out = sisipkanJamMonitoringHtml(htmlMon, data);
    expect(out).toContain('monPeriodBar');
    expect(out).toContain('window.__MON_HOURS__');
    expect(out).toContain('26 Des 2026 – 25 Jan 2027');
  });

  it('mendukung struktur kartu Monitoring SUM (.mechanic-card + .mon-mini + nameToId)', () => {
    const data = {
      cutoff: 1,
      zonaWaktu: 'Asia/Makassar',
      periods: [
        { kunci: '2026-12', label: '1 Des – 31 Des 2026' },
        { kunci: '2026-11', label: '1 Nov – 30 Nov 2026' },
      ],
      byPeriod: {
        '2026-12': { 'SUM-01': { hours: 4.5, count: 2, shifts: 2, avgPerShift: 2.25 } },
        '2026-11': { 'SUM-01': { hours: 1, count: 1, shifts: 1, avgPerShift: 1 } },
      },
      summaryByPeriod: {
        '2026-12': { totalHours: 4.5, totalCount: 2, totalShifts: 2, avgPerShift: 2.25 },
        '2026-11': { totalHours: 1, totalCount: 1, totalShifts: 1, avgPerShift: 1 },
      },
      nameToId: { 'budi santoso': 'SUM-01' },
    };
    const htmlSum = [
      '<html><head></head><body>',
      '<div class="mechanic-grid" id="mechanicGrid">',
      '<a class="mechanic-card"><div class="mechanic-card-info">',
      '<div class="mechanic-card-name">BUDI SANTOSO</div>',
      '<div class="mon-mini">Belum kerja <b>0</b></div>',
      '</div></a>',
      '</div></body></html>',
    ].join('');

    const out = sisipkanJamMonitoringHtml(htmlSum, data);
    const browser = buatJendela(out);
    browser.eval(ekstrakSkripMonitoring(out));

    const sel = browser.document.getElementById('monPeriodSelect') as unknown as HTMLSelectElement;
    expect(sel).not.toBeNull();
    expect(sel.options).toHaveLength(2);
    expect(browser.document.getElementById('monSummaryTotal')?.textContent).toBe('⏱️ Total: 4,5 jam');
    expect(browser.document.getElementById('monSummaryAvg')?.textContent).toBe('📊 Rata-rata: 2,3 jam/shift');
    expect(browser.document.querySelector('.mon-hours-mini')?.textContent).toBe('⏱️ 4,5 jam (2 WO)');
    expect(browser.document.querySelector('.mon-avg-mini')?.textContent).toBe('📊 2,3 jam/shift (2 shift)');

    sel.value = '2026-11';
    sel.dispatchEvent(new browser.Event('change'));
    expect(browser.document.getElementById('monSummaryTotal')?.textContent).toBe('⏱️ Total: 1 jam');
    expect(browser.document.getElementById('monSummaryAvg')?.textContent).toBe('📊 Rata-rata: 1 jam/shift');
    expect(browser.document.querySelector('.mon-hours-mini')?.textContent).toBe('⏱️ 1 jam (1 WO)');
    expect(browser.document.querySelector('.mon-avg-mini')?.textContent).toBe('📊 1 jam/shift (1 shift)');
  });

  it('menyembunyikan tautan Teknis, Koreksi HM, dan Koreksi KM di halaman Monitoring (.navbar tanpa .nav-menu)', () => {
    const htmlMon = [
      '<html><head></head><body>',
      '<nav class="navbar">',
      '<div class="nav-brand">Mechanic Activity Report</div>',
      '<a href="/web?page=mechanic" class="nav-link active">Monitoring</a>',
      '<a href="/web?page=teknis" class="nav-link">Teknis</a>',
      '<a href="/web?page=hm" class="nav-link">Koreksi HM</a>',
      '<a href="/web?page=km" class="nav-link">Koreksi KM</a>',
      '</nav>',
      '<div id="mechanicGrid"></div>',
      '</body></html>',
    ].join('');

    const out = sisipkanKeHtml(htmlMon);
    expect(out).toContain('id="abadi-approval-responsive"');
    expect(out).toContain('.navbar a[href*="?page=teknis"]');
    expect(out).toContain('.navbar a[href*="?page=hm"]');
    expect(out).toContain('.navbar a[href*="?page=km"]');
    expect(out).toContain('.nav-menu a[href*="?page=teknis"]');
    expect(out).toContain('.nav-menu a[href*="?page=hm"]');
    expect(out).toContain('.nav-menu a[href*="?page=km"]');
    expect(out).toContain('a.nav-link[href*="?page=teknis"]');
    expect(out).toContain('a.nav-link[href*="?page=hm"]');
    expect(out).toContain('a.nav-link[href*="?page=km"]');
    expect(out).toContain('display:none!important');
  });

  it('end-to-end Worker kmbprojek: /web?page=mechanic menampilkan working hours per periode payroll & menyembunyikan Teknis/HM/KM', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T05:00:00Z'));

    const env: any = {
      RUMAH: 'kmbprojek',
      GAS_URL: '',
      SUPABASE_URL: 'https://supa.uji',
      SUPABASE_SERVICE_ROLE_KEY: 'svc-uji',
      PINTU: { fetch: async () => new Response(JSON.stringify({ success: true, switches: { kmbprojek: 'supabase' } })) },
      ASSETS: { fetch: async () => new Response('404', { status: 404 }) },
    };

    const sheetsData: Record<string, { headers: string[]; tanggal?: boolean[]; rows: any[][] }> = {
      ApiTokens: {
        headers: ['token', 'email', 'is_active', 'created_at', 'mechanic_id'],
        tanggal: [false, false, false, true, false],
        rows: [
          ['tok-mgr-uji', 'mgr@kmbp.test', true, '2026-12-01T00:00:00Z', 'MGR-01'],
          ['tok-m1-uji', 'm1@kmbp.test', true, '2026-12-01T00:00:00Z', 'VES-007'],
          ['tok-m2-uji', 'm2@kmbp.test', true, '2026-12-01T00:00:00Z', 'MNT-009'],
        ],
      },
      Config_Mechanics: {
        headers: ['mechanic_id', 'mechanic_name', 'email', 'role', 'section', 'is_active'],
        rows: [
          ['MGR-01', 'Frans Uji', 'mgr@kmbp.test', 'superintendent', '', true],
          ['VES-007', 'BAYU AJI', 'm1@kmbp.test', 'mechanic', 'vessel', true],
          ['MNT-009', 'ALAN AROHIM', 'm2@kmbp.test', 'mechanic', 'maintenance', true],
        ],
      },
      WorkOrders: {
        headers: ['id', 'wo_number', 'status', 'start_time', 'end_time', 'actual_hours', 'submitted_at', 'created_at', 'superintendent_approved_at'],
        tanggal: [false, false, false, true, true, false, true, true, true],
        rows: [
          ['wo-p1', 'WO-20261227-001', 'approved', '2026-12-27T01:00:00.000Z', '2026-12-27T03:30:00.000Z', 2.5, '2026-12-27T03:35:00.000Z', '2026-12-27T00:50:00.000Z', '2026-12-27T04:00:00.000Z'],
          ['wo-p1-wait', 'WO-20261228-002', 'pending_supervisor', '2026-12-28T00:00:00.000Z', '2026-12-28T01:00:00.000Z', 1, '2026-12-28T01:05:00.000Z', '2026-12-27T23:55:00.000Z', ''],
        ],
      },
      WorkOrders_Archive: {
        headers: ['id', 'wo_number', 'status', 'start_time', 'end_time', 'actual_hours', 'submitted_at', 'created_at', 'superintendent_approved_at'],
        tanggal: [false, false, false, true, true, false, true, true, true],
        rows: [
          ['wo-p2', 'WO-20261210-003', 'approved', '2026-12-10T01:00:00.000Z', '2026-12-10T04:00:00.000Z', 3, '2026-12-10T04:05:00.000Z', '2026-12-10T00:50:00.000Z', '2026-12-10T05:00:00.000Z'],
        ],
      },
      WorkOrderTeam: {
        headers: ['id', 'wo_id', 'mechanic_id', 'percentage'],
        rows: [
          ['wt-1', 'wo-p1', 'VES-007', 100],
          ['wt-2', 'wo-p1-wait', 'VES-007', 100],
          ['wt-3', 'wo-p2', 'MNT-009', 100],
        ],
      },
      Config_BaseSettings: { headers: ['key', 'value'], rows: [] },
      Config_Units: { headers: ['unit_id', 'unit_name', 'unit_factor', 'is_active'], rows: [] },
      Config_Components: { headers: ['component_no', 'component_name', 'category', 'base_points', 'target_hours'], rows: [] },
      Approvals: { headers: ['id', 'wo_id', 'stage', 'decision'], rows: [] },
      Overrides: { headers: ['id', 'wo_id'], rows: [] },
      PointLedger: { headers: ['id', 'wo_id'], rows: [] },
      Sessions: { headers: ['id', 'wo_id'], rows: [] },
    };
    const allSheets = Object.keys(sheetsData);

    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/rpc/cermin_tulis')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (!String(url).includes('/rpc/cermin_baca')) throw new Error('Fetch tak terduga: ' + url);
      const body = JSON.parse(String(init?.body || '{}'));
      const sheets: any = {};
      const reqList = Array.isArray(body.p_hanya)
        ? body.p_hanya
        : allSheets.filter((n) => !(body.p_tidak_dimuat || []).includes(n));
      for (const s of reqList) {
        const d = sheetsData[s] || { headers: ['id'], rows: [] };
        sheets[s] = {
          headers: d.headers,
          tanggal: d.tanggal || d.headers.map(() => false),
          rows: d.rows,
          sinkron_at: '2026-12-28T05:00:00Z',
        };
      }
      if (!Array.isArray(body.p_hanya)) {
        for (const t of body.p_tidak_dimuat || []) sheets[t] = { tidak_dimuat: true };
      }
      return new Response(JSON.stringify({ meta: {}, semua_sheet: allSheets, sheets }), { status: 200 });
    }));

    const res = await workerKmbProjek.fetch(
      new Request('https://kmbprojek.abadiops.com/web?page=mechanic&token=tok-mgr-uji'),
      env,
      {} as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('id="mechanicGrid"');
    expect(html).toContain('window.__MON_HOURS__');
    expect(html).toContain('monPeriodBar');
    expect(html).toContain('.navbar a[href*="?page=teknis"]');
    expect(html).toContain('.navbar a[href*="?page=hm"]');
    expect(html).toContain('.navbar a[href*="?page=km"]');
    expect(html).not.toContain('m1@kmbp.test');

    // Jalankan skrip sisipan monitoring di happy-dom pada HTML hasil Worker asli
    const browser = buatJendela(html);
    browser.eval(ekstrakSkripMonitoring(html));

    const sel = browser.document.getElementById('monPeriodSelect') as unknown as HTMLSelectElement;
    expect(sel).not.toBeNull();
    expect(sel.options).toHaveLength(6);
    expect(sel.options[0].textContent).toBe('26 Des 2026 – 25 Jan 2027 (berjalan)');
    expect(sel.options[1].textContent).toBe('26 Nov – 25 Des 2026');

    const getCardBadge = (nama: string) => {
      const card = browser.document.querySelector(`#mechanicGrid .mon-card[data-name="${nama}"]`);
      return card?.querySelector('.cnt.c-hours')?.textContent || '';
    };

    // Periode berjalan (26 Des 2026 – 25 Jan 2027): BAYU AJI = 2.5 + 1 = 3,5 jam (2 WO), 2 shift -> 1,8 jam/shift
    expect(getCardBadge('bayu aji')).toBe('⏱️ 3,5 jam (2 WO)');
    expect(getCardBadge('alan arohim')).toBe('⏱️ 0 jam (0 WO)');
    expect(browser.document.querySelector('#mechanicGrid .mon-card[data-name="bayu aji"] .cnt.c-avg')?.textContent).toBe(
      '📊 1,8 jam/shift (2 shift)'
    );
    expect(browser.document.getElementById('monSummaryTotal')?.textContent).toBe('⏱️ Total: 3,5 jam');
    expect(browser.document.getElementById('monSummaryAvg')?.textContent).toBe('📊 Rata-rata: 1,8 jam/shift');

    // Ganti ke periode sebelumnya (26 Nov – 25 Des 2026)
    sel.value = '2026-12';
    sel.dispatchEvent(new browser.Event('change'));
    expect(getCardBadge('bayu aji')).toBe('⏱️ 0 jam (0 WO)');
    expect(getCardBadge('alan arohim')).toBe('⏱️ 3 jam (1 WO)');
    expect(browser.document.querySelector('#mechanicGrid .mon-card[data-name="alan arohim"] .cnt.c-avg')?.textContent).toBe(
      '📊 3 jam/shift (1 shift)'
    );
    expect(browser.document.getElementById('monSummaryTotal')?.textContent).toBe('⏱️ Total: 3 jam');
    expect(browser.document.getElementById('monSummaryAvg')?.textContent).toBe('📊 Rata-rata: 3 jam/shift');

    // Pastikan selector CSS penyembunyi menu cocok dengan link di <nav class="navbar">
    const hiddenRule =
      '.navbar a[href*="?page=teknis"],.navbar a[href*="&page=teknis"],.navbar a[href*="?page=hm"],.navbar a[href*="&page=hm"],.navbar a[href*="?page=km"],.navbar a[href*="&page=km"]';
    const hiddenLinks = Array.from(browser.document.querySelectorAll(hiddenRule)).map((el) =>
      (el.textContent || '').trim()
    );
    expect(hiddenLinks).toContain('Koreksi HM');
    expect(hiddenLinks).toContain('Koreksi KM');
  });
});
