import { describe, expect, it } from 'vitest';
import { DUMMY_UNITS, DUMMY_WAREHOUSES } from '../data/dummy';
import { buildInitialDummyIssues } from '../data/dummyIssues';
import {
  MIN_FILLS_7D_FOR_ESTIMATE,
  hitungRingkasanBeranda,
  hitungRingkasanMonitor,
  isSameLocalDay,
} from './monitor';
import type { OutboxIssue } from '../types/fma';

function makeFill(
  id: string,
  unitId: string,
  warehouseId: string,
  liter: number,
  filledAt: string,
  overrides: Partial<OutboxIssue> = {}
): OutboxIssue {
  const unit = DUMMY_UNITS.find((u) => u.id === unitId)!;
  return {
    id,
    unitId: unit.id,
    unitCode: unit.code,
    unitKind: unit.kind,
    warehouseId,
    warehouseCode: warehouseId,
    liter,
    hm: unit.lastHm + 10,
    filledAt,
    notes: '',
    createdByUsername: 'budi.fuel',
    createdByName: 'Budi Santoso',
    createdByRole: 'fuelman',
    createdAt: filledAt,
    deviceId: 'dev-1',
    status: 'masuk_accurate',
    hmPrev: unit.lastHm,
    hmPrevAt: filledAt,
    hmNaik: 10,
    lPerJam: liter / 10,
    warnings: [],
    ...overrides,
  };
}

describe('L7 Monitor BBM & L8 Beranda', () => {
  const nowMs = new Date(2026, 11, 16, 14, 0, 0).getTime(); // 16 Des 2026 14:00 lokal

  it('menghitung keluar hari ini tanpa transaksi ditolak/dibatalkan serta menandai stok < 30% oranye', () => {
    const todayIso = new Date(2026, 11, 16, 10, 0, 0).toISOString();
    const yesterdayIso = new Date(2026, 11, 15, 10, 0, 0).toISOString();

    const issues: OutboxIssue[] = [
      makeFill('1', 'EX01', 'FT-01', 250, todayIso, { status: 'menunggu' }),
      makeFill('2', 'DT01', 'FT-02', 150, todayIso, { status: 'masuk_accurate' }),
      makeFill('3', 'DT02', 'FT-01', 200, todayIso, { status: 'ditolak' }),
      makeFill('4', 'DT03', 'FT-01', 180, todayIso, { status: 'dibatalkan' }),
      makeFill('5', 'EX01', 'FT-01', 300, yesterdayIso, { status: 'masuk_accurate' }),
    ];

    const monitor = hitungRingkasanMonitor(DUMMY_UNITS, DUMMY_WAREHOUSES, issues, nowMs);

    expect(monitor.keluarHariIni).toBe(400); // 250 + 150 (ditolak & dibatalkan tidak dihitung)
    expect(monitor.transaksiHariIni).toBe(2);
    expect(monitor.rataRataHarian7Hari).toBe(Math.round((400 + 300) / 7));

    const ft01 = monitor.warehouseStats.find((w) => w.warehouse.id === 'FT-01')!;
    const ft02 = monitor.warehouseStats.find((w) => w.warehouse.id === 'FT-02')!;
    expect(ft01.isLowStock).toBe(false); // 3450/5000 = 69%
    expect(ft02.isLowStock).toBe(true); // 1120/5000 = 22.4% (< 30%)
  });

  it('menampilkan Belum cukup data bila isian unit < 4 dalam 7 hari, dan estimasi tangki bila >= 4', () => {
    const issues: OutboxIssue[] = [
      // EX01: 4 isian dalam 7 hari -> cukup data
      makeFill('e1', 'EX01', 'FT-01', 240, new Date(nowMs - 4 * 3600000).toISOString(), { lPerJam: 24 }),
      makeFill('e2', 'EX01', 'FT-01', 250, new Date(nowMs - 28 * 3600000).toISOString(), { lPerJam: 25 }),
      makeFill('e3', 'EX01', 'FT-01', 230, new Date(nowMs - 52 * 3600000).toISOString(), { lPerJam: 23 }),
      makeFill('e4', 'EX01', 'FT-01', 260, new Date(nowMs - 76 * 3600000).toISOString(), { lPerJam: 26 }),
      // DT01: hanya 3 isian -> belum cukup data
      makeFill('d1', 'DT01', 'FT-01', 150, new Date(nowMs - 5 * 3600000).toISOString(), { lPerJam: 15 }),
      makeFill('d2', 'DT01', 'FT-01', 150, new Date(nowMs - 30 * 3600000).toISOString(), { lPerJam: 15 }),
      makeFill('d3', 'DT01', 'FT-01', 150, new Date(nowMs - 60 * 3600000).toISOString(), { lPerJam: 15 }),
    ];

    const monitor = hitungRingkasanMonitor(DUMMY_UNITS, DUMMY_WAREHOUSES, issues, nowMs);
    const ex01 = monitor.unitStats.find((u) => u.unit.id === 'EX01')!;
    const dt01 = monitor.unitStats.find((u) => u.unit.id === 'DT01')!;

    expect(MIN_FILLS_7D_FOR_ESTIMATE).toBe(4);
    expect(ex01.fills7Days).toBe(4);
    expect(ex01.hasEnoughData).toBe(true);
    expect(ex01.estimatedTankLiter).not.toBeNull();
    expect(ex01.estimatedTankPct).not.toBeNull();

    expect(dt01.fills7Days).toBe(3);
    expect(dt01.hasEnoughData).toBe(false);
    expect(dt01.estimatedTankLiter).toBeNull();
    expect(dt01.estimatedTankPct).toBeNull();
  });

  it('dataset demo awal konsisten untuk seluruh skenario L5–L10', () => {
    const seeded = buildInitialDummyIssues(nowMs);
    const beranda = hitungRingkasanBeranda(DUMMY_WAREHOUSES, seeded, nowMs);
    const monitor = hitungRingkasanMonitor(DUMMY_UNITS, DUMMY_WAREHOUSES, seeded, nowMs);

    expect(beranda.menungguTotal).toBe(5);
    expect(beranda.menungguBersih).toBe(3);
    expect(beranda.menungguPeringatan).toBe(2);
    expect(beranda.gagalAccurate).toBe(1);
    expect(beranda.belumTerkirim).toBe(1);
    expect(beranda.priorityIssues.length).toBe(3); // 1 gagal + 2 menunggu berperingatan

    // Semua item demo-today-* harus berada di hari lokal yang sama dengan nowMs
    const todayItems = seeded.filter((i) => i.id.startsWith('demo-today-'));
    expect(todayItems.length).toBeGreaterThanOrEqual(10);
    expect(todayItems.every((i) => isSameLocalDay(i.filledAt, nowMs))).toBe(true);

    // Ada unit dengan >= 4 isian dan unit dengan < 4 isian
    expect(monitor.unitStats.some((u) => u.hasEnoughData)).toBe(true);
    expect(monitor.unitStats.some((u) => !u.hasEnoughData)).toBe(true);
    expect(monitor.attentionItems.some((a) => a.kind === 'stok_rendah')).toBe(true);
    expect(monitor.attentionItems.some((a) => a.kind === 'gagal_accurate')).toBe(true);
  });
});
