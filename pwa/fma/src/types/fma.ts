export type FmaRole =
  | 'fuelman'
  | 'pengawas_produksi'
  | 'pengawas_hrga'
  | 'pengawas_fuel'
  | 'admin';

export type UnitGroup = 'EXCA' | 'DOZER' | 'DT' | 'SUPPORT';

export type IssueStatus =
  | 'belum_terkirim'
  | 'menunggu'
  | 'disetujui'
  | 'masuk_accurate'
  | 'ditolak'
  | 'gagal'
  | 'dibatalkan';

export type WarningCode =
  | 'hm_mundur'
  | 'hm_tidak_naik'
  | 'hm_terlalu_cepat'
  | 'hm_terlalu_jauh'
  | 'lph_diluar_batas'
  | 'melebihi_tangki'
  | 'melebihi_stok'
  | 'waktu_masa_depan';

export interface FuelWarning {
  code: WarningCode;
  severity: 'danger' | 'warning';
  title: string;
  message: string;
}

export interface UserProfile {
  username: string;
  name: string;
  role: FmaRole;
  defaultWarehouseId: string;
  requiresPassword: boolean;
}

export interface FuelWarehouse {
  id: string;
  code: string;
  name: string;
  kind: 'tangki_utama' | 'fuel_truck';
  capacity: number;
  stock: number;
}

export interface HeavyUnit {
  id: string;
  code: string;
  kind: string;
  group: UnitGroup;
  lastHm: number;
  lastFilledAt: string; // ISO string
  isFirstAfterMaster: boolean;
  tankCapacity: number;
  minLph: number;
  maxLph: number;
  quickLiters: [number, number, number];
}

export interface FuelIssueDraft {
  unit: HeavyUnit;
  warehouse: FuelWarehouse;
  liter: number;
  hm: number;
  filledAt: string;
  notes: string;
}

export interface IssueEventSnapshot {
  liter?: number;
  hm?: number;
  warehouseCode?: string;
  notes?: string;
}

export type IssueEventAction =
  | 'dibuat'
  | 'dikirim'
  | 'dikoreksi'
  | 'disetujui'
  | 'ditolak'
  | 'dibatalkan'
  | 'masuk_accurate'
  | 'gagal_accurate'
  | 'kirim_ulang';

export interface IssueEvent {
  id: string;
  at: string;
  actorUsername: string;
  actorName: string;
  actorRole: FmaRole;
  action: IssueEventAction;
  reason?: string;
  before?: IssueEventSnapshot;
  after?: IssueEventSnapshot;
}

export interface RefillPrefill {
  unitId: string;
  warehouseId: string;
  nonce: number;
}

export interface OutboxIssue {
  id: string; // UUID
  code?: string;
  unitId: string;
  unitCode: string;
  unitKind: string;
  warehouseId: string;
  warehouseCode: string;
  liter: number;
  hm: number;
  filledAt: string;
  notes: string;
  createdByUsername: string;
  createdByName: string;
  createdByRole: FmaRole;
  createdAt: string;
  deviceId: string;
  status: IssueStatus;
  hmPrev: number;
  hmPrevAt: string;
  hmNaik: number;
  lPerJam: number | null;
  warnings: FuelWarning[];
  syncError?: string;
  originalLiter?: number;
  originalHm?: number;
  originalWarehouseId?: string;
  originalWarehouseCode?: string;
  correctedAt?: string;
  correctedByName?: string;
  correctionReason?: string;
  reviewedAt?: string;
  reviewedByName?: string;
  rejectReason?: string;
  cancelReason?: string;
  accurateRefNo?: string;
  accurateSyncedAt?: string;
  accurateNotes?: string;
  events?: IssueEvent[];
}
