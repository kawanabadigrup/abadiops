import { describe, expect, it } from 'vitest';
import {
  applyBulkApprove,
  applyCancel,
  applyCorrection,
  applyReject,
  applyRetryAccurate,
  applySingleApprove,
  buildIssueCode,
  canBulkApprove,
  canCancelIssue,
  isIssueLocked,
} from './approval';
import type { FuelWarehouse, HeavyUnit, OutboxIssue, UserProfile } from '../types/fma';

const FUELMAN: UserProfile = {
  username: 'budi.fuel',
  name: 'Budi Santoso',
  role: 'fuelman',
  defaultWarehouseId: 'FT-01',
  requiresPassword: false,
};

const PRODUKSI: UserProfile = {
  username: 'andi.prod',
  name: 'Andi Wijaya',
  role: 'pengawas_produksi',
  defaultWarehouseId: 'FT-01',
  requiresPassword: false,
};

const PENGAWAS_FUEL: UserProfile = {
  username: 'hendra.spv',
  name: 'Hendra Pratama',
  role: 'pengawas_fuel',
  defaultWarehouseId: 'FT-01',
  requiresPassword: true,
};

const UNIT_EX02: HeavyUnit = {
  id: 'EX02',
  code: 'EX02',
  kind: 'Excavator',
  group: 'EXCA',
  lastHm: 12363,
  lastFilledAt: '2026-12-16T08:00:00.000Z',
  isFirstAfterMaster: false,
  tankCapacity: 600,
  minLph: 20,
  maxLph: 30,
  quickLiters: [220, 280, 340],
};

const WH_FT01: FuelWarehouse = {
  id: 'FT-01',
  code: 'FT-01',
  name: 'Fuel Truck 01',
  kind: 'fuel_truck',
  capacity: 5000,
  stock: 3000,
};

const WH_TU01: FuelWarehouse = {
  id: 'TU-01',
  code: 'TU-01',
  name: 'Tangki Utama 01',
  kind: 'tangki_utama',
  capacity: 20000,
  stock: 14000,
};

function makeIssue(overrides: Partial<OutboxIssue> = {}): OutboxIssue {
  return {
    id: 'issue-1',
    code: 'FMA-20261216-001',
    unitId: 'EX02',
    unitCode: 'EX02',
    unitKind: 'Excavator',
    warehouseId: 'FT-01',
    warehouseCode: 'FT-01',
    liter: 250,
    hm: 12368,
    filledAt: '2026-12-16T08:00:00.000Z',
    notes: '',
    createdByUsername: FUELMAN.username,
    createdByName: FUELMAN.name,
    createdByRole: FUELMAN.role,
    createdAt: '2026-12-16T08:01:00.000Z',
    deviceId: 'dev-1',
    status: 'menunggu',
    hmPrev: 12358,
    hmPrevAt: '2026-12-15T22:00:00.000Z',
    hmNaik: 10,
    lPerJam: 25,
    warnings: [],
    events: [],
    ...overrides,
  };
}

describe('approval rules (L6, L9, L10, FR-25)', () => {
  it('buildIssueCode memformat kode WIB tanpa koma', () => {
    expect(buildIssueCode('2026-12-16T08:00:00.000Z', 7)).toBe('FMA-20261216-007');
  });

  it('L9: isian berperingatan tidak boleh dicentang untuk setujui massal dan dilewati oleh applyBulkApprove', () => {
    const clean = makeIssue({ id: 'clean-1', warnings: [] });
    const warned = makeIssue({
      id: 'warn-1',
      warnings: [
        {
          code: 'lph_diluar_batas',
          severity: 'warning',
          title: 'Pemakaian di luar batas',
          message: '68,0 L per jam',
        },
      ],
    });
    const accurate = makeIssue({ id: 'acc-1', status: 'masuk_accurate' });

    expect(canBulkApprove(clean)).toBe(true);
    expect(canBulkApprove(warned)).toBe(false);
    expect(canBulkApprove(accurate)).toBe(false);

    const res = applyBulkApprove([clean, warned, accurate], ['clean-1', 'warn-1', 'acc-1'], PENGAWAS_FUEL);
    expect(res.approvedIds).toEqual(['clean-1']);
    expect(res.skippedIds).toEqual(['warn-1', 'acc-1']);
    expect(res.updated.find((i) => i.id === 'clean-1')?.status).toBe('disetujui');
    expect(res.updated.find((i) => i.id === 'warn-1')?.status).toBe('menunggu');
    expect(res.updated.find((i) => i.id === 'acc-1')?.status).toBe('masuk_accurate');
  });

  it('menolak setujui massal atau tunggal bila aktor bukan pengawas fuel / admin', () => {
    const clean = makeIssue({ id: 'clean-1' });
    expect(() => applySingleApprove(clean, FUELMAN)).toThrow(/Pengawas Fuel/i);
    expect(() => applyBulkApprove([clean], ['clean-1'], PRODUKSI)).toThrow(/Pengawas Fuel/i);
  });

  it('L10: koreksi mewajibkan alasan, menyimpan nilai asli pertama, dan menghitung ulang L/jam + HM', () => {
    const warned = makeIssue({
      id: 'warn-1',
      liter: 340,
      hm: 12363,
      hmPrev: 12358,
      hmPrevAt: '2026-12-16T00:00:00.000Z',
      filledAt: '2026-12-16T10:00:00.000Z',
      hmNaik: 5,
      lPerJam: 68,
      warnings: [
        {
          code: 'lph_diluar_batas',
          severity: 'warning',
          title: 'Pemakaian di luar batas',
          message: '68,0 L per jam',
        },
      ],
    });

    expect(() =>
      applyCorrection(
        warned,
        { unit: UNIT_EX02, warehouse: WH_FT01, liter: 250, hm: 12368, reason: '  ' },
        PENGAWAS_FUEL
      )
    ).toThrow(/Alasan koreksi wajib/i);

    const corrected1 = applyCorrection(
      warned,
      {
        unit: UNIT_EX02,
        warehouse: WH_TU01,
        liter: 250,
        hm: 12368.4, // harus dibulatkan menjadi 12368
        notes: 'Sudah dicek ke operator',
        reason: 'Salah ketik angka HM belakang (63 seharusnya 68)',
        approveAfter: true,
        nowMs: Date.parse('2026-12-16T10:05:00.000Z'),
      },
      PENGAWAS_FUEL
    );

    expect(corrected1.originalLiter).toBe(340);
    expect(corrected1.originalHm).toBe(12363);
    expect(corrected1.originalWarehouseCode).toBe('FT-01');
    expect(corrected1.liter).toBe(250);
    expect(corrected1.hm).toBe(12368);
    expect(corrected1.warehouseCode).toBe('TU-01');
    expect(corrected1.hmNaik).toBe(10);
    expect(corrected1.lPerJam).toBe(25);
    expect(corrected1.warnings).toHaveLength(0);
    expect(corrected1.status).toBe('disetujui');
    expect(corrected1.events?.map((e) => e.action)).toEqual(['dikoreksi', 'disetujui']);

    // Koreksi kedua tetap mempertahankan nilai asli PERTAMA (340 L, HM 12363, FT-01)
    const corrected2 = applyCorrection(
      corrected1,
      {
        unit: UNIT_EX02,
        warehouse: WH_FT01,
        liter: 260,
        hm: 12368,
        reason: 'Penyesuaian ulang flowmeter',
        approveAfter: false,
        nowMs: Date.parse('2026-12-16T10:10:00.000Z'),
      },
      PENGAWAS_FUEL
    );

    expect(corrected2.originalLiter).toBe(340);
    expect(corrected2.originalHm).toBe(12363);
    expect(corrected2.originalWarehouseCode).toBe('FT-01');
    expect(corrected2.liter).toBe(260);
  });

  it('FR-25: transaksi masuk_accurate terkunci dari koreksi, tolak, dan pembatalan', () => {
    const locked = makeIssue({
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00412',
    });

    expect(isIssueLocked(locked)).toBe(true);
    expect(canCancelIssue(locked, PENGAWAS_FUEL)).toBe(false);
    expect(() =>
      applyCorrection(
        locked,
        { unit: UNIT_EX02, warehouse: WH_FT01, liter: 200, hm: 12368, reason: 'Coba ubah' },
        PENGAWAS_FUEL
      )
    ).toThrow(/terkunci/i);
    expect(() => applyReject(locked, 'Coba tolak', PENGAWAS_FUEL)).toThrow(/terkunci/i);
    expect(() => applyCancel(locked, 'Coba batal', PENGAWAS_FUEL)).toThrow(/terkunci/i);
  });

  it('L6 pembatalan & kirim ulang Accurate berjalan sesuai hak akses', () => {
    const ownIssue = makeIssue({ status: 'menunggu', createdByUsername: FUELMAN.username });
    expect(canCancelIssue(ownIssue, FUELMAN)).toBe(true);
    expect(canCancelIssue(ownIssue, PRODUKSI)).toBe(false);

    const canceled = applyCancel(ownIssue, 'Salah pencatatan unit', FUELMAN);
    expect(canceled.status).toBe('dibatalkan');
    expect(canceled.cancelReason).toBe('Salah pencatatan unit');

    const failed = makeIssue({
      status: 'gagal',
      hm: 12368,
      syncError: 'HTTP 504 Timeout',
    });
    const retried = applyRetryAccurate(failed, PENGAWAS_FUEL, '2026-12-16T09:00:00.000Z');
    expect(retried.status).toBe('masuk_accurate');
    expect(retried.syncError).toBeUndefined();
    expect(retried.accurateRefNo).toMatch(/^IA\.2026\.12\./);
    expect(retried.accurateNotes).toBe('HM 12.368 - EX02 - FMA-20261216-001');
    expect(retried.events?.map((e) => e.action)).toEqual(['kirim_ulang', 'masuk_accurate']);
  });
});
