import { canBulkApprove } from './approval';
import { formatDesimalId, formatRibuan } from './kalkulasi';
import type { FuelWarehouse, HeavyUnit, OutboxIssue } from '../types/fma';

export const MIN_FILLS_7D_FOR_ESTIMATE = 4;
export const LOW_STOCK_THRESHOLD = 0.3;

export function isActiveFuelIssue(issue: OutboxIssue): boolean {
  return issue.status !== 'ditolak' && issue.status !== 'dibatalkan';
}

export function isSameLocalDay(isoA: string, nowMs: number): boolean {
  const msA = Date.parse(isoA);
  if (Number.isNaN(msA)) return false;
  const dateA = new Date(msA);
  const dateNow = new Date(nowMs);
  return (
    dateA.getFullYear() === dateNow.getFullYear() &&
    dateA.getMonth() === dateNow.getMonth() &&
    dateA.getDate() === dateNow.getDate()
  );
}

export interface WarehouseMonitorStat {
  warehouse: FuelWarehouse;
  pct: number;
  isLowStock: boolean;
  keluarHariIni: number;
  avgDailyOut: number;
  estDaysLeft: number | null;
}

export interface UnitMonitorStat {
  unit: HeavyUnit;
  fills7Days: number;
  hasEnoughData: boolean;
  totalLiter7Days: number;
  avgLph: number | null;
  isLphAbnormal: boolean;
  estimatedTankLiter: number | null;
  estimatedTankPct: number | null;
  isLowTank: boolean;
  lastFilledAt: string;
}

export type AttentionKind =
  | 'stok_rendah'
  | 'approval_peringatan'
  | 'gagal_accurate'
  | 'belum_terkirim'
  | 'lph_abnormal';

export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  severity: 'danger' | 'warning';
  title: string;
  detail: string;
  issueId?: string;
}

export interface MonitorSummary {
  keluarHariIni: number;
  transaksiHariIni: number;
  rataRataHarian7Hari: number;
  warehouseStats: WarehouseMonitorStat[];
  unitStats: UnitMonitorStat[];
  attentionItems: AttentionItem[];
}

export interface BerandaSummary {
  menungguTotal: number;
  menungguBersih: number;
  menungguPeringatan: number;
  gagalAccurate: number;
  belumTerkirim: number;
  keluarHariIni: number;
  transaksiHariIni: number;
  masukAccurateHariIni: number;
  warehouseStats: WarehouseMonitorStat[];
  priorityIssues: OutboxIssue[];
}

function getRecentWindowIssues(activeIssues: OutboxIssue[], nowMs: number, windowDays: number): OutboxIssue[] {
  const windowStart = nowMs - windowDays * 24 * 3600 * 1000;
  return activeIssues.filter((issue) => {
    const ms = Date.parse(issue.filledAt);
    return !Number.isNaN(ms) && ms >= windowStart;
  });
}

function computeWarehouseStats(
  warehouses: FuelWarehouse[],
  todayActive: OutboxIssue[],
  windowActive: OutboxIssue[],
  windowDays: number
): WarehouseMonitorStat[] {
  return warehouses.map((wh) => {
    const pct = wh.capacity > 0 ? wh.stock / wh.capacity : 0;
    const isLowStock = pct < LOW_STOCK_THRESHOLD;
    const keluarHariIni = todayActive
      .filter((i) => i.warehouseId === wh.id)
      .reduce((sum, i) => sum + i.liter, 0);
    const totalWindow = windowActive
      .filter((i) => i.warehouseId === wh.id)
      .reduce((sum, i) => sum + i.liter, 0);
    const avgDailyOut = Number((totalWindow / windowDays).toFixed(1));
    const estDaysLeft = avgDailyOut > 0 ? Number((wh.stock / avgDailyOut).toFixed(1)) : null;

    return {
      warehouse: wh,
      pct,
      isLowStock,
      keluarHariIni,
      avgDailyOut,
      estDaysLeft,
    };
  });
}

export function hitungRingkasanMonitor(
  units: HeavyUnit[],
  warehouses: FuelWarehouse[],
  issues: OutboxIssue[],
  nowMs = Date.now(),
  windowDays = 7
): MonitorSummary {
  const safeDays = Math.max(1, windowDays);
  const activeIssues = issues.filter(isActiveFuelIssue);
  const todayActive = activeIssues.filter((i) => isSameLocalDay(i.filledAt, nowMs));
  const lastWindowActive = getRecentWindowIssues(activeIssues, nowMs, safeDays);

  const keluarHariIni = todayActive.reduce((sum, i) => sum + i.liter, 0);
  const transaksiHariIni = todayActive.length;
  const totalLiterWindow = lastWindowActive.reduce((sum, i) => sum + i.liter, 0);
  const rataRataHarian7Hari = Math.round(totalLiterWindow / safeDays);

  const warehouseStats = computeWarehouseStats(warehouses, todayActive, lastWindowActive, safeDays);

  const unitStats: UnitMonitorStat[] = units.map((unit) => {
    const unitIssuesWindow = lastWindowActive
      .filter((i) => i.unitId === unit.id)
      .sort((a, b) => Date.parse(b.filledAt) - Date.parse(a.filledAt));

    const fills7Days = unitIssuesWindow.length;
    const hasEnoughData = fills7Days >= MIN_FILLS_7D_FOR_ESTIMATE;
    const totalLiter7Days = unitIssuesWindow.reduce((sum, i) => sum + i.liter, 0);

    const validLphs = unitIssuesWindow
      .map((i) => i.lPerJam)
      .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);
    const avgLph =
      validLphs.length > 0
        ? Number((validLphs.reduce((sum, v) => sum + v, 0) / validLphs.length).toFixed(1))
        : null;
    const isLphAbnormal = avgLph !== null && (avgLph < unit.minLph || avgLph > unit.maxLph);

    const lastFilledAt = unitIssuesWindow[0]?.filledAt ?? unit.lastFilledAt;
    const lastFilledMs = Date.parse(lastFilledAt);

    let estimatedTankLiter: number | null = null;
    let estimatedTankPct: number | null = null;
    let isLowTank = false;

    if (hasEnoughData) {
      const avgDailyLiter = totalLiter7Days / safeDays;
      const hoursSinceLastFill = Number.isNaN(lastFilledMs)
        ? 0
        : Math.max(0, (nowMs - lastFilledMs) / 3600000);
      const rawRemaining = unit.tankCapacity - (avgDailyLiter / 24) * hoursSinceLastFill;
      estimatedTankLiter = Math.max(0, Math.min(unit.tankCapacity, Math.round(rawRemaining)));
      estimatedTankPct =
        unit.tankCapacity > 0 ? Math.round((estimatedTankLiter / unit.tankCapacity) * 100) : 0;
      isLowTank = estimatedTankPct < 30;
    }

    return {
      unit,
      fills7Days,
      hasEnoughData,
      totalLiter7Days,
      avgLph,
      isLphAbnormal,
      estimatedTankLiter,
      estimatedTankPct,
      isLowTank,
      lastFilledAt,
    };
  });

  const attentionItems: AttentionItem[] = [];

  for (const whStat of warehouseStats) {
    if (whStat.isLowStock) {
      const pctLabel = Math.round(whStat.pct * 100);
      attentionItems.push({
        id: `att-wh-${whStat.warehouse.id}`,
        kind: 'stok_rendah',
        severity: whStat.pct < 0.15 ? 'danger' : 'warning',
        title: `Stok ${whStat.warehouse.code} menipis (${pctLabel}%)`,
        detail: `Sisa ${formatRibuan(whStat.warehouse.stock)} L dari kapasitas ${formatRibuan(whStat.warehouse.capacity)} L.`,
      });
    }
  }

  for (const issue of issues) {
    if (issue.status === 'gagal') {
      attentionItems.push({
        id: `att-fail-${issue.id}`,
        kind: 'gagal_accurate',
        severity: 'danger',
        title: `Gagal kirim Accurate: ${issue.unitCode} (${formatRibuan(issue.liter)} L)`,
        detail: issue.syncError || 'Periksa koneksi Accurate dan kirim ulang.',
        issueId: issue.id,
      });
    } else if (issue.status === 'menunggu' && issue.warnings.length > 0) {
      const hasDanger = issue.warnings.some((w) => w.severity === 'danger');
      attentionItems.push({
        id: `att-warn-${issue.id}`,
        kind: 'approval_peringatan',
        severity: hasDanger ? 'danger' : 'warning',
        title: `Perlu periksa ${issue.unitCode}: ${issue.warnings[0].title}`,
        detail: `${formatRibuan(issue.liter)} L · HM ${formatRibuan(issue.hm)} · Pengisi ${issue.createdByName}`,
        issueId: issue.id,
      });
    } else if (issue.status === 'belum_terkirim') {
      attentionItems.push({
        id: `att-outbox-${issue.id}`,
        kind: 'belum_terkirim',
        severity: 'warning',
        title: `Belum terkirim di HP: ${issue.unitCode} (${formatRibuan(issue.liter)} L)`,
        detail: `Pengisi ${issue.createdByName} · Menunggu sinyal atau kirim manual.`,
        issueId: issue.id,
      });
    }
  }

  for (const uStat of unitStats) {
    if (uStat.isLphAbnormal && uStat.avgLph !== null) {
      attentionItems.push({
        id: `att-lph-${uStat.unit.id}`,
        kind: 'lph_abnormal',
        severity: 'warning',
        title: `Konsumsi ${uStat.unit.code} di luar batas wajar`,
        detail: `Rata-rata ${formatDesimalId(uStat.avgLph)} L/jam (wajar ${uStat.unit.minLph}–${uStat.unit.maxLph} L/jam).`,
      });
    }
  }

  return {
    keluarHariIni,
    transaksiHariIni,
    rataRataHarian7Hari,
    warehouseStats,
    unitStats,
    attentionItems,
  };
}

export function hitungRingkasanBeranda(
  warehouses: FuelWarehouse[],
  issues: OutboxIssue[],
  nowMs = Date.now()
): BerandaSummary {
  const activeIssues = issues.filter(isActiveFuelIssue);
  const todayActive = activeIssues.filter((i) => isSameLocalDay(i.filledAt, nowMs));
  const last7dActive = getRecentWindowIssues(activeIssues, nowMs, 7);

  const menungguItems = issues.filter((i) => i.status === 'menunggu');
  const menungguBersih = menungguItems.filter(canBulkApprove).length;
  const menungguPeringatan = menungguItems.length - menungguBersih;

  const priorityIssues = issues
    .filter((i) => i.status === 'gagal' || (i.status === 'menunggu' && i.warnings.length > 0))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 5);

  return {
    menungguTotal: menungguItems.length,
    menungguBersih,
    menungguPeringatan,
    gagalAccurate: issues.filter((i) => i.status === 'gagal').length,
    belumTerkirim: issues.filter((i) => i.status === 'belum_terkirim').length,
    keluarHariIni: todayActive.reduce((sum, i) => sum + i.liter, 0),
    transaksiHariIni: todayActive.length,
    masukAccurateHariIni: todayActive.filter((i) => i.status === 'masuk_accurate').length,
    warehouseStats: computeWarehouseStats(warehouses, todayActive, last7dActive, 7),
    priorityIssues,
  };
}
