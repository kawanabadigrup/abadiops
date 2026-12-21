import { describe, expect, it } from 'vitest';
import { formatRibuan, gabungHmPrefix, hitungCekHm } from './kalkulasi';
import type { HeavyUnit } from '../types/fma';

const BASE_UNIT: HeavyUnit = {
  id: 'DT01',
  code: 'DT01',
  kind: 'Dump Truck',
  group: 'DT',
  lastHm: 8051,
  lastFilledAt: '2026-12-16T00:00:00.000Z',
  isFirstAfterMaster: false,
  tankCapacity: 350,
  minLph: 12,
  maxLph: 18,
  quickLiters: [120, 150, 190],
};

describe('formatRibuan & gabungHmPrefix', () => {
  it('memformat ribuan tanpa koma untuk HM', () => {
    expect(formatRibuan(12358)).toBe('12.358');
    expect(formatRibuan(8051)).toBe('8.051');
  });

  it('menggabungkan angka depan HM terakhir dengan angka belakang', () => {
    expect(gabungHmPrefix(12358, '65')).toBe(12365);
    expect(gabungHmPrefix(8051, '060')).toBe(8060);
    // Ketikan lebih panjang dari HM terakhir dibaca sebagai HM penuh
    expect(gabungHmPrefix(9999, '10002')).toBe(10002);
    expect(gabungHmPrefix(8051, '')).toBeNull();
  });
});

describe('hitungCekHm — 8 skenario peringatan anomali', () => {
  it('normal tanpa peringatan (hijau)', () => {
    const res = hitungCekHm({
      unit: BASE_UNIT,
      liter: 150,
      hm: 8061,
      filledAtIso: '2026-12-16T12:00:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 2000,
      nowMs: Date.parse('2026-12-16T12:00:00.000Z'),
    });
    expect(res.hmNaik).toBe(10);
    expect(res.lPerJam).toBe(15);
    expect(res.warnings).toHaveLength(0);
    expect(res.hintColor).toBe('green');
  });

  it('1. mendeteksi HM mundur', () => {
    const res = hitungCekHm({
      unit: BASE_UNIT,
      liter: 150,
      hm: 8040,
      filledAtIso: '2026-12-16T12:00:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 2000,
      nowMs: Date.parse('2026-12-16T12:00:00.000Z'),
    });
    expect(res.warnings.map((w) => w.code)).toContain('hm_mundur');
    expect(res.hintColor).toBe('red');
  });

  it('2. mendeteksi HM tidak naik', () => {
    const res = hitungCekHm({
      unit: BASE_UNIT,
      liter: 150,
      hm: 8051,
      filledAtIso: '2026-12-16T12:00:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 2000,
      nowMs: Date.parse('2026-12-16T12:00:00.000Z'),
    });
    expect(res.warnings.map((w) => w.code)).toContain('hm_tidak_naik');
  });

  it('3. mendeteksi HM naik lebih cepat dari waktu', () => {
    const res = hitungCekHm({
      unit: BASE_UNIT,
      liter: 300,
      hm: 8071, // naik 20 jam padahal baru 6 jam
      filledAtIso: '2026-12-16T06:00:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 2000,
      nowMs: Date.parse('2026-12-16T06:00:00.000Z'),
    });
    expect(res.warnings.map((w) => w.code)).toContain('hm_terlalu_cepat');
  });

  it('4. mendeteksi HM naik terlalu jauh (> 200 jam pada isian pertama)', () => {
    const res = hitungCekHm({
      unit: { ...BASE_UNIT, isFirstAfterMaster: true },
      liter: 300,
      hm: 8301,
      filledAtIso: '2026-12-30T00:00:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 2000,
      nowMs: Date.parse('2026-12-30T00:00:00.000Z'),
    });
    expect(res.warnings.map((w) => w.code)).toContain('hm_terlalu_jauh');
  });

  it('5. mendeteksi pemakaian L/jam di luar batas', () => {
    const res = hitungCekHm({
      unit: BASE_UNIT,
      liter: 40, // 40 / 10 = 4 L/jam (< 12)
      hm: 8061,
      filledAtIso: '2026-12-16T12:00:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 2000,
      nowMs: Date.parse('2026-12-16T12:00:00.000Z'),
    });
    expect(res.warnings.map((w) => w.code)).toContain('lph_diluar_batas');
  });

  it('6. mendeteksi liter melebihi kapasitas tangki', () => {
    const res = hitungCekHm({
      unit: BASE_UNIT,
      liter: 400, // kapasitas 350
      hm: 8076,
      filledAtIso: '2026-12-17T02:00:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 2000,
      nowMs: Date.parse('2026-12-17T02:00:00.000Z'),
    });
    expect(res.warnings.map((w) => w.code)).toContain('melebihi_tangki');
  });

  it('7. mendeteksi liter melebihi stok sumber', () => {
    const res = hitungCekHm({
      unit: BASE_UNIT,
      liter: 150,
      hm: 8061,
      filledAtIso: '2026-12-16T12:00:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 100,
      nowMs: Date.parse('2026-12-16T12:00:00.000Z'),
    });
    expect(res.warnings.map((w) => w.code)).toContain('melebihi_stok');
  });

  it('8. mendeteksi waktu isi di masa depan (> 10 menit)', () => {
    const res = hitungCekHm({
      unit: BASE_UNIT,
      liter: 150,
      hm: 8061,
      filledAtIso: '2026-12-16T12:30:00.000Z',
      sourceName: 'FT-01',
      sourceStock: 2000,
      nowMs: Date.parse('2026-12-16T12:00:00.000Z'),
    });
    expect(res.warnings.map((w) => w.code)).toContain('waktu_masa_depan');
  });
});
