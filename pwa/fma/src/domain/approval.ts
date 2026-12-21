import { formatRibuan, hitungCekHm, type CekHmResult } from './kalkulasi';
import type {
  FmaRole,
  FuelWarehouse,
  HeavyUnit,
  IssueEvent,
  IssueEventAction,
  IssueEventSnapshot,
  IssueStatus,
  OutboxIssue,
  UserProfile,
} from '../types/fma';

export const STATUS_LABELS: Record<IssueStatus, string> = {
  belum_terkirim: 'Belum terkirim',
  menunggu: 'Menunggu approval',
  disetujui: 'Disetujui',
  masuk_accurate: 'Masuk Accurate',
  ditolak: 'Ditolak',
  gagal: 'Gagal kirim',
  dibatalkan: 'Dibatalkan',
};

export function isSupervisorFuelRole(role: FmaRole): boolean {
  return role === 'pengawas_fuel' || role === 'admin';
}

/** FR-25: data yang sudah masuk Accurate terkunci dari koreksi, tolak, dan batal. */
export function isIssueLocked(issue: OutboxIssue): boolean {
  return issue.status === 'masuk_accurate';
}

/** L9: hanya isian menunggu tanpa peringatan anomali yang boleh dicentang setujui massal. */
export function canBulkApprove(issue: OutboxIssue): boolean {
  return issue.status === 'menunggu' && issue.warnings.length === 0;
}

export function canReviewIssue(issue: OutboxIssue, role: FmaRole): boolean {
  if (!isSupervisorFuelRole(role) || isIssueLocked(issue)) return false;
  return issue.status === 'menunggu' || issue.status === 'disetujui' || issue.status === 'gagal';
}

export function canCancelIssue(issue: OutboxIssue, user: UserProfile): boolean {
  if (isIssueLocked(issue)) return false;
  if (issue.status === 'dibatalkan' || issue.status === 'ditolak') return false;
  return isSupervisorFuelRole(user.role) || issue.createdByUsername === user.username;
}

function getWibParts(iso: string): { year: string; month: string; day: string } {
  const parsed = Date.parse(iso);
  const baseMs = Number.isNaN(parsed) ? Date.now() : parsed;
  const wibDate = new Date(baseMs + 7 * 3600 * 1000);
  return {
    year: String(wibDate.getUTCFullYear()),
    month: String(wibDate.getUTCMonth() + 1).padStart(2, '0'),
    day: String(wibDate.getUTCDate()).padStart(2, '0'),
  };
}

export function buildIssueCode(filledAtIso: string, seqNum: number): string {
  const { year, month, day } = getWibParts(filledAtIso);
  const seq = String(Math.max(1, Math.round(seqNum))).padStart(3, '0');
  return `FMA-${year}${month}${day}-${seq}`;
}

export function createIssueEvent(params: {
  actor: Pick<UserProfile, 'username' | 'name' | 'role'>;
  action: IssueEventAction;
  at: string;
  reason?: string;
  before?: IssueEventSnapshot;
  after?: IssueEventSnapshot;
}): IssueEvent {
  const suffix = Math.random().toString(36).slice(2, 7);
  return {
    id: `evt-${Date.now()}-${suffix}`,
    at: params.at,
    actorUsername: params.actor.username,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    action: params.action,
    reason: params.reason,
    before: params.before,
    after: params.after,
  };
}

/**
 * Menghitung ulang HM naik, L/jam, dan peringatan anomali saat koreksi di L10
 * dengan membandingkan terhadap HM sebelum transaksi ini (hmPrev & hmPrevAt).
 */
export function hitungCekKoreksi(
  issue: OutboxIssue,
  unit: HeavyUnit,
  liter: number,
  hm: number,
  warehouse: FuelWarehouse,
  nowMs = Date.now()
): CekHmResult {
  const virtualUnit: HeavyUnit = {
    ...unit,
    lastHm: issue.hmPrev,
    lastFilledAt: issue.hmPrevAt,
  };
  const availableStock =
    warehouse.id === issue.warehouseId ? warehouse.stock + issue.liter : warehouse.stock;

  return hitungCekHm({
    unit: virtualUnit,
    liter: Math.round(liter),
    hm: Math.round(hm),
    filledAtIso: issue.filledAt,
    sourceName: warehouse.code,
    sourceStock: availableStock,
    nowMs,
  });
}

function assertSupervisor(actor: UserProfile, actionLabel: string): void {
  if (!isSupervisorFuelRole(actor.role)) {
    throw new Error(`Hanya Pengawas Fuel atau Admin yang dapat ${actionLabel}.`);
  }
}

function assertReason(reason: string, actionLabel: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < 3) {
    throw new Error(`Alasan ${actionLabel} wajib diisi (minimal 3 karakter).`);
  }
  return trimmed;
}

export function applySingleApprove(
  issue: OutboxIssue,
  actor: UserProfile,
  nowIso = new Date().toISOString()
): OutboxIssue {
  assertSupervisor(actor, 'menyetujui pengisian');
  if (isIssueLocked(issue)) {
    throw new Error('Data yang sudah masuk Accurate terkunci dan tidak dapat diubah.');
  }
  if (issue.status !== 'menunggu') {
    throw new Error('Hanya isian berstatus menunggu approval yang dapat disetujui.');
  }

  const nextEvents = [
    ...(issue.events ?? []),
    createIssueEvent({
      actor,
      action: 'disetujui',
      at: nowIso,
    }),
  ];

  return {
    ...issue,
    status: 'disetujui',
    reviewedAt: nowIso,
    reviewedByName: actor.name,
    syncError: undefined,
    events: nextEvents,
  };
}

export interface BulkApproveResult {
  updated: OutboxIssue[];
  approvedIds: string[];
  skippedIds: string[];
}

export function applyBulkApprove(
  issues: OutboxIssue[],
  selectedIds: string[],
  actor: UserProfile,
  nowIso = new Date().toISOString()
): BulkApproveResult {
  assertSupervisor(actor, 'menyetujui massal');
  const selectedSet = new Set(selectedIds);
  const approvedIds: string[] = [];
  const skippedIds: string[] = [];

  const updated = issues.map((item) => {
    if (!selectedSet.has(item.id)) return item;
    if (!canBulkApprove(item)) {
      skippedIds.push(item.id);
      return item;
    }
    approvedIds.push(item.id);
    return applySingleApprove(item, actor, nowIso);
  });

  return { updated, approvedIds, skippedIds };
}

export interface CorrectionParams {
  unit: HeavyUnit;
  warehouse: FuelWarehouse;
  liter: number;
  hm: number;
  notes?: string;
  reason: string;
  approveAfter?: boolean;
  nowMs?: number;
}

export function applyCorrection(
  issue: OutboxIssue,
  params: CorrectionParams,
  actor: UserProfile,
  nowIso = new Date().toISOString()
): OutboxIssue {
  assertSupervisor(actor, 'mengoreksi pengisian');
  if (isIssueLocked(issue)) {
    throw new Error('Data yang sudah masuk Accurate terkunci dan tidak dapat dikoreksi.');
  }
  if (issue.status === 'ditolak' || issue.status === 'dibatalkan') {
    throw new Error('Pengisian yang sudah ditolak atau dibatalkan tidak dapat dikoreksi.');
  }

  const cleanReason = assertReason(params.reason, 'koreksi');
  const cleanLiter = Math.round(params.liter);
  const cleanHm = Math.round(params.hm);
  const cleanNotes = (params.notes ?? issue.notes).trim();

  if (!Number.isFinite(cleanLiter) || cleanLiter <= 0) {
    throw new Error('Jumlah liter koreksi harus lebih dari 0.');
  }
  if (!Number.isFinite(cleanHm) || cleanHm < 0) {
    throw new Error('Angka HM koreksi tidak valid.');
  }

  const cek = hitungCekKoreksi(
    issue,
    params.unit,
    cleanLiter,
    cleanHm,
    params.warehouse,
    params.nowMs
  );

  const approveAfter = params.approveAfter ?? true;
  const nextEvents: IssueEvent[] = [
    ...(issue.events ?? []),
    createIssueEvent({
      actor,
      action: 'dikoreksi',
      at: nowIso,
      reason: cleanReason,
      before: {
        liter: issue.liter,
        hm: issue.hm,
        warehouseCode: issue.warehouseCode,
        notes: issue.notes,
      },
      after: {
        liter: cleanLiter,
        hm: cleanHm,
        warehouseCode: params.warehouse.code,
        notes: cleanNotes,
      },
    }),
  ];

  let nextStatus = issue.status;
  let reviewedAt = issue.reviewedAt;
  let reviewedByName = issue.reviewedByName;

  if (approveAfter) {
    nextStatus = 'disetujui';
    reviewedAt = nowIso;
    reviewedByName = actor.name;
    if (issue.status !== 'disetujui') {
      nextEvents.push(
        createIssueEvent({
          actor,
          action: 'disetujui',
          at: nowIso,
        })
      );
    }
  }

  return {
    ...issue,
    warehouseId: params.warehouse.id,
    warehouseCode: params.warehouse.code,
    liter: cleanLiter,
    hm: cleanHm,
    notes: cleanNotes,
    hmNaik: cek.hmNaik,
    lPerJam: cek.lPerJam,
    warnings: cek.warnings,
    status: nextStatus,
    syncError: undefined,
    originalLiter: issue.originalLiter ?? issue.liter,
    originalHm: issue.originalHm ?? issue.hm,
    originalWarehouseId: issue.originalWarehouseId ?? issue.warehouseId,
    originalWarehouseCode: issue.originalWarehouseCode ?? issue.warehouseCode,
    correctedAt: nowIso,
    correctedByName: actor.name,
    correctionReason: cleanReason,
    reviewedAt,
    reviewedByName,
    events: nextEvents,
  };
}

export function applyReject(
  issue: OutboxIssue,
  reason: string,
  actor: UserProfile,
  nowIso = new Date().toISOString()
): OutboxIssue {
  assertSupervisor(actor, 'menolak pengisian');
  if (isIssueLocked(issue)) {
    throw new Error('Data yang sudah masuk Accurate terkunci dan tidak dapat ditolak.');
  }
  if (issue.status === 'ditolak' || issue.status === 'dibatalkan') {
    throw new Error('Pengisian ini sudah ditutup sebelumnya.');
  }

  const cleanReason = assertReason(reason, 'penolakan');
  const nextEvents = [
    ...(issue.events ?? []),
    createIssueEvent({
      actor,
      action: 'ditolak',
      at: nowIso,
      reason: cleanReason,
    }),
  ];

  return {
    ...issue,
    status: 'ditolak',
    reviewedAt: nowIso,
    reviewedByName: actor.name,
    rejectReason: cleanReason,
    syncError: undefined,
    events: nextEvents,
  };
}

export function applyCancel(
  issue: OutboxIssue,
  reason: string,
  actor: UserProfile,
  nowIso = new Date().toISOString()
): OutboxIssue {
  if (isIssueLocked(issue)) {
    throw new Error('Data yang sudah masuk Accurate terkunci dan tidak dapat dibatalkan.');
  }
  if (!canCancelIssue(issue, actor)) {
    throw new Error('Anda tidak memiliki izin untuk membatalkan pengisian ini.');
  }

  const cleanReason = assertReason(reason, 'pembatalan');
  const nextEvents = [
    ...(issue.events ?? []),
    createIssueEvent({
      actor,
      action: 'dibatalkan',
      at: nowIso,
      reason: cleanReason,
    }),
  ];

  return {
    ...issue,
    status: 'dibatalkan',
    cancelReason: cleanReason,
    syncError: undefined,
    events: nextEvents,
  };
}

export function applyRetryAccurate(
  issue: OutboxIssue,
  actor: UserProfile,
  nowIso = new Date().toISOString()
): OutboxIssue {
  assertSupervisor(actor, 'mengirim ulang ke Accurate');
  if (issue.status !== 'gagal' && issue.status !== 'disetujui') {
    throw new Error('Hanya transaksi disetujui atau gagal kirim yang bisa dikirim ke Accurate.');
  }

  const { year, month } = getWibParts(nowIso);
  const seqTail = String((Date.parse(nowIso) || Date.now()) % 100000).padStart(5, '0');
  const refNo = `IA.${year}.${month}.${seqTail}`;
  const codeLabel = issue.code ?? issue.id.slice(0, 8).toUpperCase();
  const iaNotes = `HM ${formatRibuan(issue.hm)} - ${issue.unitCode} - ${codeLabel}`;

  const nextEvents = [...(issue.events ?? [])];
  if (issue.status === 'gagal') {
    nextEvents.push(
      createIssueEvent({
        actor,
        action: 'kirim_ulang',
        at: nowIso,
      })
    );
  }
  nextEvents.push(
    createIssueEvent({
      actor,
      action: 'masuk_accurate',
      at: nowIso,
      reason: `Ref ${refNo}`,
    })
  );

  return {
    ...issue,
    status: 'masuk_accurate',
    syncError: undefined,
    accurateRefNo: refNo,
    accurateSyncedAt: nowIso,
    accurateNotes: iaNotes,
    events: nextEvents,
  };
}
