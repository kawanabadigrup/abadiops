import { DUMMY_UNITS, DUMMY_USERS, DUMMY_WAREHOUSES } from './dummy';
import { buildIssueCode, createIssueEvent } from '../domain/approval';
import { formatRibuan, hitungCekHm } from '../domain/kalkulasi';
import type { FuelWarehouse, HeavyUnit, IssueEvent, OutboxIssue, UserProfile } from '../types/fma';

const userByUsername = (username: string): UserProfile => {
  const found = DUMMY_USERS.find((u) => u.username === username);
  if (!found) throw new Error(`User dummy tidak ditemukan: ${username}`);
  return found;
};

const unitById = (id: string): HeavyUnit => {
  const found = DUMMY_UNITS.find((u) => u.id === id);
  if (!found) throw new Error(`Unit dummy tidak ditemukan: ${id}`);
  return found;
};

const whById = (id: string): FuelWarehouse => {
  const found = DUMMY_WAREHOUSES.find((w) => w.id === id);
  if (!found) throw new Error(`Gudang dummy tidak ditemukan: ${id}`);
  return found;
};

function makeSeedIssue(params: {
  id: string;
  seq: number;
  unitId: string;
  warehouseId: string;
  liter: number;
  hm: number;
  hmPrev: number;
  prevHoursBeforeFill: number;
  filledAtMs: number;
  actorUsername: string;
  status: OutboxIssue['status'];
  notes?: string;
  syncError?: string;
  rejectReason?: string;
  correction?: {
    originalLiter: number;
    originalHm: number;
    reason: string;
    byUsername: string;
  };
  accurateRefNo?: string;
}): OutboxIssue {
  const unit = unitById(params.unitId);
  const warehouse = whById(params.warehouseId);
  const actor = userByUsername(params.actorUsername);
  const filledAt = new Date(params.filledAtMs).toISOString();
  const prevAt = new Date(params.filledAtMs - params.prevHoursBeforeFill * 3600000).toISOString();
  const createdAt = new Date(params.filledAtMs + 60000).toISOString();
  const code = buildIssueCode(filledAt, params.seq);

  const cek = hitungCekHm({
    unit: {
      ...unit,
      lastHm: params.hmPrev,
      lastFilledAt: prevAt,
      isFirstAfterMaster: false,
    },
    liter: params.liter,
    hm: params.hm,
    filledAtIso: filledAt,
    sourceName: warehouse.code,
    sourceStock: warehouse.stock + 500, // stok saat transaksi terjadi
    nowMs: params.filledAtMs,
  });

  const events: IssueEvent[] = [
    createIssueEvent({
      actor,
      action: 'dibuat',
      at: createdAt,
    }),
  ];

  if (params.status !== 'belum_terkirim') {
    events.push(
      createIssueEvent({
        actor,
        action: 'dikirim',
        at: new Date(params.filledAtMs + 90000).toISOString(),
      })
    );
  }

  let correctedAt: string | undefined;
  let correctedByName: string | undefined;
  let correctionReason: string | undefined;
  let originalLiter: number | undefined;
  let originalHm: number | undefined;
  let originalWarehouseId: string | undefined;
  let originalWarehouseCode: string | undefined;

  if (params.correction) {
    const corrector = userByUsername(params.correction.byUsername);
    correctedAt = new Date(params.filledAtMs + 30 * 60000).toISOString();
    correctedByName = corrector.name;
    correctionReason = params.correction.reason;
    originalLiter = params.correction.originalLiter;
    originalHm = params.correction.originalHm;
    originalWarehouseId = warehouse.id;
    originalWarehouseCode = warehouse.code;
    events.push(
      createIssueEvent({
        actor: corrector,
        action: 'dikoreksi',
        at: correctedAt,
        reason: params.correction.reason,
        before: {
          liter: params.correction.originalLiter,
          hm: params.correction.originalHm,
          warehouseCode: warehouse.code,
        },
        after: {
          liter: params.liter,
          hm: params.hm,
          warehouseCode: warehouse.code,
        },
      })
    );
  }

  const spv = userByUsername('hendra.spv');
  let reviewedAt: string | undefined;
  let reviewedByName: string | undefined;

  if (params.status === 'disetujui' || params.status === 'masuk_accurate' || params.status === 'gagal') {
    reviewedAt = new Date(params.filledAtMs + 40 * 60000).toISOString();
    reviewedByName = actor.role === 'pengawas_fuel' || actor.role === 'admin' ? actor.name : spv.name;
    events.push(
      createIssueEvent({
        actor: actor.role === 'pengawas_fuel' || actor.role === 'admin' ? actor : spv,
        action: 'disetujui',
        at: reviewedAt,
      })
    );
  }

  if (params.status === 'ditolak') {
    reviewedAt = new Date(params.filledAtMs + 45 * 60000).toISOString();
    reviewedByName = spv.name;
    events.push(
      createIssueEvent({
        actor: spv,
        action: 'ditolak',
        at: reviewedAt,
        reason: params.rejectReason,
      })
    );
  }

  let accurateSyncedAt: string | undefined;
  let accurateNotes: string | undefined;
  if (params.status === 'masuk_accurate') {
    accurateSyncedAt = new Date(params.filledAtMs + 45 * 60000).toISOString();
    accurateNotes = `HM ${formatRibuan(params.hm)} - ${unit.code} - ${code}`;
    events.push(
      createIssueEvent({
        actor: spv,
        action: 'masuk_accurate',
        at: accurateSyncedAt,
        reason: params.accurateRefNo ? `Ref ${params.accurateRefNo}` : undefined,
      })
    );
  }

  if (params.status === 'gagal') {
    events.push(
      createIssueEvent({
        actor: spv,
        action: 'gagal_accurate',
        at: new Date(params.filledAtMs + 42 * 60000).toISOString(),
        reason: params.syncError,
      })
    );
  }

  return {
    id: params.id,
    code,
    unitId: unit.id,
    unitCode: unit.code,
    unitKind: unit.kind,
    warehouseId: warehouse.id,
    warehouseCode: warehouse.code,
    liter: params.liter,
    hm: params.hm,
    filledAt,
    notes: params.notes ?? '',
    createdByUsername: actor.username,
    createdByName: actor.name,
    createdByRole: actor.role,
    createdAt,
    deviceId: 'demo-device-01',
    status: params.status,
    hmPrev: cek.hmPrev,
    hmPrevAt: prevAt,
    hmNaik: cek.hmNaik,
    lPerJam: cek.lPerJam,
    warnings: cek.warnings,
    syncError: params.syncError,
    originalLiter,
    originalHm,
    originalWarehouseId,
    originalWarehouseCode,
    correctedAt,
    correctedByName,
    correctionReason,
    reviewedAt,
    reviewedByName,
    rejectReason: params.rejectReason,
    accurateRefNo: params.accurateRefNo,
    accurateSyncedAt,
    accurateNotes,
    events,
  };
}

/**
 * Menghasilkan set transaksi demo 7 hari terakhir yang deterministik untuk menguji seluruh alur L5–L10.
 */
export function buildInitialDummyIssues(nowMs = Date.now()): OutboxIssue[] {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const startMs = startOfToday.getTime();

  // Pastikan seluruh timestamp "hari ini" selalu jatuh pada hari kalender yang sama dengan nowMs dan <= nowMs
  const todaySpanMs = Math.max(12 * 60000, nowMs - startMs - 2 * 60000);
  const todayAtFraction = (fraction: number) => Math.round(startMs + 60000 + todaySpanMs * fraction);
  const pastDayMs = (daysAgo: number, hour: number) =>
    startMs - daysAgo * 24 * 3600000 + hour * 3600000;

  return [
    // === HARI INI ===
    makeSeedIssue({
      id: 'demo-today-01',
      seq: 1,
      unitId: 'EX01',
      warehouseId: 'FT-01',
      liter: 250,
      hm: 8051,
      hmPrev: 8041,
      prevHoursBeforeFill: 10,
      filledAtMs: todayAtFraction(0.12),
      actorUsername: 'hendra.spv',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00412',
    }),
    makeSeedIssue({
      id: 'demo-today-02',
      seq: 2,
      unitId: 'DT01',
      warehouseId: 'FT-01',
      liter: 150,
      hm: 10205,
      hmPrev: 10195,
      prevHoursBeforeFill: 10,
      filledAtMs: todayAtFraction(0.22),
      actorUsername: 'admin.fma',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00413',
    }),
    makeSeedIssue({
      id: 'demo-today-03',
      seq: 3,
      unitId: 'GR01',
      warehouseId: 'TU-01',
      liter: 130,
      hm: 3350,
      hmPrev: 3340,
      prevHoursBeforeFill: 10,
      filledAtMs: todayAtFraction(0.32),
      actorUsername: 'budi.fuel',
      status: 'disetujui',
      notes: 'Pengisian shift pagi',
      correction: {
        originalLiter: 160,
        originalHm: 3345,
        reason: 'Salah ketik angka HM belakang dan flowmeter FT',
        byUsername: 'hendra.spv',
      },
    }),
    makeSeedIssue({
      id: 'demo-today-04',
      seq: 4,
      unitId: 'DZ02',
      warehouseId: 'FT-01',
      liter: 170,
      hm: 6422,
      hmPrev: 6412,
      prevHoursBeforeFill: 10,
      filledAtMs: todayAtFraction(0.42),
      actorUsername: 'hendra.spv',
      status: 'gagal',
      syncError: 'Timeout koneksi Accurate Online (HTTP 504)',
    }),
    makeSeedIssue({
      id: 'demo-today-05',
      seq: 5,
      unitId: 'DT03',
      warehouseId: 'FT-02',
      liter: 160,
      hm: 7850,
      hmPrev: 7840,
      prevHoursBeforeFill: 10,
      filledAtMs: todayAtFraction(0.5),
      actorUsername: 'budi.fuel',
      status: 'ditolak',
      rejectReason: 'Salah pilih unit, solar masuk ke DT04',
    }),
    // 3 isian menunggu TANPA peringatan (bisa dicentang massal di L9)
    makeSeedIssue({
      id: 'demo-today-06',
      seq: 6,
      unitId: 'EX01',
      warehouseId: 'FT-01',
      liter: 240,
      hm: 8061,
      hmPrev: 8051,
      prevHoursBeforeFill: 10,
      filledAtMs: todayAtFraction(0.62),
      actorUsername: 'budi.fuel',
      status: 'menunggu',
      notes: 'Shift 1 pit utara',
    }),
    makeSeedIssue({
      id: 'demo-today-07',
      seq: 7,
      unitId: 'DT01',
      warehouseId: 'FT-01',
      liter: 150,
      hm: 10215,
      hmPrev: 10205,
      prevHoursBeforeFill: 10,
      filledAtMs: todayAtFraction(0.7),
      actorUsername: 'andi.prod',
      status: 'menunggu',
    }),
    makeSeedIssue({
      id: 'demo-today-08',
      seq: 8,
      unitId: 'DZ01',
      warehouseId: 'FT-02',
      liter: 180,
      hm: 10005,
      hmPrev: 9995,
      prevHoursBeforeFill: 10,
      filledAtMs: todayAtFraction(0.76),
      actorUsername: 'budi.fuel',
      status: 'menunggu',
    }),
    // 2 isian menunggu DENGAN peringatan (wajib periksa satu per satu di L10)
    makeSeedIssue({
      id: 'demo-today-09',
      seq: 9,
      unitId: 'EX02',
      warehouseId: 'FT-01',
      liter: 340,
      hm: 12363,
      hmPrev: 12358,
      prevHoursBeforeFill: 8,
      filledAtMs: todayAtFraction(0.84),
      actorUsername: 'budi.fuel',
      status: 'menunggu',
      notes: 'Operator minta isi penuh',
    }),
    makeSeedIssue({
      id: 'demo-today-10',
      seq: 10,
      unitId: 'DT02',
      warehouseId: 'FT-02',
      liter: 380,
      hm: 10235,
      hmPrev: 10215,
      prevHoursBeforeFill: 20,
      filledAtMs: todayAtFraction(0.9),
      actorUsername: 'sari.hrga',
      status: 'menunggu',
    }),
    // 1 isian belum terkirim di outbox HP
    makeSeedIssue({
      id: 'demo-today-11',
      seq: 11,
      unitId: 'DT04',
      warehouseId: 'FT-01',
      liter: 140,
      hm: 5128,
      hmPrev: 5119,
      prevHoursBeforeFill: 9,
      filledAtMs: todayAtFraction(0.96),
      actorUsername: 'budi.fuel',
      status: 'belum_terkirim',
      notes: 'Area blank spot pit timur',
    }),

    // === HARI -1 s/d -6 (riwayat 7 hari untuk estimasi isi tangki di L7) ===
    // EX01: 4 riwayat tambahan -> total 6 dalam 7 hari (>= 4, cukup data)
    makeSeedIssue({
      id: 'demo-hist-ex01-1',
      seq: 21,
      unitId: 'EX01',
      warehouseId: 'FT-01',
      liter: 250,
      hm: 8041,
      hmPrev: 8031,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(1, 14),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00398',
    }),
    makeSeedIssue({
      id: 'demo-hist-ex01-2',
      seq: 22,
      unitId: 'EX01',
      warehouseId: 'FT-01',
      liter: 230,
      hm: 8031,
      hmPrev: 8022,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(2, 15),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00376',
    }),
    makeSeedIssue({
      id: 'demo-hist-ex01-3',
      seq: 23,
      unitId: 'EX01',
      warehouseId: 'TU-01',
      liter: 260,
      hm: 8022,
      hmPrev: 8012,
      prevHoursBeforeFill: 11,
      filledAtMs: pastDayMs(4, 10),
      actorUsername: 'andi.prod',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00344',
    }),

    // EX02: 3 riwayat tambahan -> total 4 dalam 7 hari (>= 4, cukup data)
    makeSeedIssue({
      id: 'demo-hist-ex02-1',
      seq: 24,
      unitId: 'EX02',
      warehouseId: 'FT-01',
      liter: 260,
      hm: 12358,
      hmPrev: 12348,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(1, 16),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00399',
    }),
    makeSeedIssue({
      id: 'demo-hist-ex02-2',
      seq: 25,
      unitId: 'EX02',
      warehouseId: 'FT-01',
      liter: 280,
      hm: 12348,
      hmPrev: 12338,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(3, 14),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00359',
    }),
    makeSeedIssue({
      id: 'demo-hist-ex02-3',
      seq: 26,
      unitId: 'EX02',
      warehouseId: 'TU-01',
      liter: 240,
      hm: 12338,
      hmPrev: 12329,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(5, 11),
      actorUsername: 'hendra.spv',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00319',
    }),

    // DT01: 3 riwayat tambahan -> total 5 dalam 7 hari (>= 4, cukup data)
    makeSeedIssue({
      id: 'demo-hist-dt01-1',
      seq: 27,
      unitId: 'DT01',
      warehouseId: 'FT-01',
      liter: 150,
      hm: 10195,
      hmPrev: 10185,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(1, 11),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00395',
    }),
    makeSeedIssue({
      id: 'demo-hist-dt01-2',
      seq: 28,
      unitId: 'DT01',
      warehouseId: 'FT-01',
      liter: 160,
      hm: 10185,
      hmPrev: 10175,
      prevHoursBeforeFill: 11,
      filledAtMs: pastDayMs(2, 11),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00371',
    }),
    makeSeedIssue({
      id: 'demo-hist-dt01-3',
      seq: 29,
      unitId: 'DT01',
      warehouseId: 'FT-02',
      liter: 140,
      hm: 10175,
      hmPrev: 10165,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(4, 15),
      actorUsername: 'andi.prod',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00340',
    }),

    // DZ01: 3 riwayat tambahan -> total 4 dalam 7 hari (>= 4, cukup data)
    makeSeedIssue({
      id: 'demo-hist-dz01-1',
      seq: 30,
      unitId: 'DZ01',
      warehouseId: 'FT-02',
      liter: 170,
      hm: 9995,
      hmPrev: 9985,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(1, 17),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00401',
    }),
    makeSeedIssue({
      id: 'demo-hist-dz01-2',
      seq: 31,
      unitId: 'DZ01',
      warehouseId: 'FT-02',
      liter: 160,
      hm: 9985,
      hmPrev: 9975,
      prevHoursBeforeFill: 10,
      filledAtMs: pastDayMs(3, 16),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00362',
    }),
    makeSeedIssue({
      id: 'demo-hist-dz01-3',
      seq: 32,
      unitId: 'DZ01',
      warehouseId: 'TU-01',
      liter: 180,
      hm: 9975,
      hmPrev: 9965,
      prevHoursBeforeFill: 11,
      filledAtMs: pastDayMs(6, 12),
      actorUsername: 'hendra.spv',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00302',
    }),

    // Unit dengan < 4 isian (untuk menampilkan "Belum cukup data" di L7)
    makeSeedIssue({
      id: 'demo-hist-lv01-1',
      seq: 33,
      unitId: 'LV01',
      warehouseId: 'TU-01',
      liter: 45,
      hm: 1890,
      hmPrev: 1882,
      prevHoursBeforeFill: 12,
      filledAtMs: pastDayMs(2, 9),
      actorUsername: 'sari.hrga',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00369',
    }),
    makeSeedIssue({
      id: 'demo-hist-tl01-1',
      seq: 34,
      unitId: 'TL01',
      warehouseId: 'FT-02',
      liter: 40,
      hm: 2450,
      hmPrev: 2438,
      prevHoursBeforeFill: 16,
      filledAtMs: pastDayMs(3, 17),
      actorUsername: 'budi.fuel',
      status: 'masuk_accurate',
      accurateRefNo: 'IA.2026.12.00365',
    }),
  ];
}
