import { describe, expect, it } from 'vitest';
import {
  daftarPeriodePayroll,
  hitungJamKerjaWo,
  hitungJamMonitoringDariGas,
  sisipkanJamMonitoringHtml,
} from '../workers/bersama/monitoring-jam.js';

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

  it('membuat daftar periode payroll lintas tahun sesuai cut-off rumah (WIB)', () => {
    const acuanMs = Date.parse('2026-12-28T05:00:00Z'); // 28 Des 2026 12:00 WIB

    const p26 = daftarPeriodePayroll(26, 3, acuanMs);
    expect(p26.map((p) => p.label)).toEqual([
      '26 Des 2026 – 25 Jan 2027',
      '26 Nov – 25 Des 2026',
      '26 Okt – 25 Nov 2026',
    ]);
    expect(p26[0].kunci).toBe('2027-01');

    const p16 = daftarPeriodePayroll(16, 2, acuanMs);
    expect(p16.map((p) => p.label)).toEqual([
      '16 Des 2026 – 15 Jan 2027',
      '16 Nov – 15 Des 2026',
    ]);
  });

  it('mengagregasi jam & jumlah WO per mekanik dan per periode (mengabaikan cancelled/rejected/pmw)', () => {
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
    expect(hasil?.byPeriod['2027-01'].M1).toEqual({ hours: 3.5, count: 2 });
    expect(hasil?.byPeriod['2027-01'].M2).toEqual({ hours: 2, count: 1 });
    expect(hasil?.byPeriod['2026-12'].M1).toEqual({ hours: 3, count: 1 });
  });

  it('menyisipkan UI periode & badge jam hanya pada HTML yang memuat mechanicGrid', () => {
    const data = { cutoff: 26, periods: [{ kunci: '2027-01', label: '26 Des 2026 – 25 Jan 2027' }], byPeriod: {} };
    const htmlBiasa = '<html><body><div>Halo</div></body></html>';
    expect(sisipkanJamMonitoringHtml(htmlBiasa, data)).toBe(htmlBiasa);

    const htmlMon = '<html><body><div id="mechanicGrid"></div></body></html>';
    const out = sisipkanJamMonitoringHtml(htmlMon, data);
    expect(out).toContain('monPeriodBar');
    expect(out).toContain('window.__MON_HOURS__');
    expect(out).toContain('26 Des 2026 – 25 Jan 2027');
  });
});
