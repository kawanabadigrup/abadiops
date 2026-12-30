import type {
  FmaRole,
  FuelWarehouse,
  FuelWarning,
  HeavyUnit,
  IssueStatus,
  OutboxIssue,
  UnitGroup,
  UserProfile,
} from '../types/fma';

const TOKEN_STORAGE_KEY = 'fma_access_token';
const SESSION_STORAGE_KEY = 'fma_session_v1';

export interface StoredFmaSession {
  access_token: string;
  refresh_token: string | null;
  expires_at: number | null;
  profile: UserProfile;
}

export interface ApiHealthResponse {
  ok: boolean;
  service: string;
  site: string;
  hasSupabase: boolean;
  hasAccurate: boolean;
}

export interface ApiProfile {
  id: string;
  username: string;
  name: string;
  role: FmaRole;
  is_active?: boolean;
  default_warehouse_id?: string | null;
}

interface ApiUnit {
  id: string;
  code: string;
  kind?: string;
  display_group?: string;
  last_hm?: number | null;
  last_filled_at?: string | null;
  initial_hm?: number | null;
  initial_hm_at?: string | null;
  tank_capacity?: number | null;
  min_lph?: number | null;
  max_lph?: number | null;
}

interface ApiWarehouse {
  id: string;
  code: string;
  name: string;
  kind?: string;
  capacity?: number | null;
  accurate_stock_snapshot?: number | null;
  stock?: number | null;
}

interface ApiFuelIssue {
  id: string;
  client_uuid?: string;
  code?: string;
  unit_id: string;
  warehouse_id: string;
  liter: number | string;
  hm: number;
  hm_prev?: number | null;
  hm_prev_at?: string | null;
  hm_naik?: number | null;
  l_per_jam?: number | string | null;
  filled_at: string;
  notes?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  device_id?: string | null;
  status: string;
  sync_status?: string | null;
  sync_error?: string | null;
  warnings?: FuelWarning[];
  accurate_ia_no?: string | null;
  accurate_synced_at?: string | null;
  correction_reason?: string | null;
  reject_reason?: string | null;
  cancel_reason?: string | null;
}

export function getStoredSession(): StoredFmaSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredFmaSession;
    return parsed?.access_token && parsed?.profile?.username ? parsed : null;
  } catch {
    return null;
  }
}

export function setStoredSession(session: StoredFmaSession): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    localStorage.setItem(TOKEN_STORAGE_KEY, session.access_token);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getStoredToken(): string | null {
  const session = getStoredSession();
  if (session?.access_token) return session.access_token;
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredToken(): void {
  clearStoredSession();
}

let inFlightRefresh: Promise<{ access_token: string; profile: UserProfile } | null> | null = null;

export async function apiRefreshSession(): Promise<{ access_token: string; profile: UserProfile } | null> {
  if (inFlightRefresh) return inFlightRefresh;
  const current = getStoredSession();
  if (!current?.refresh_token) return null;

  inFlightRefresh = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: current.refresh_token }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.access_token || !data?.profile) {
        if (res.status === 401 || res.status === 403) {
          clearStoredSession();
        }
        return null;
      }
      const profile = mapApiProfileToUserProfile(data.profile);
      setStoredSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token || current.refresh_token,
        expires_at: data.expires_at ?? null,
        profile,
      });
      return { access_token: data.access_token, profile };
    } catch {
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  { requireAuth = true, _retried = false }: { requireAuth?: boolean; _retried?: boolean } = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (requireAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(path, { ...options, headers });
  if (requireAuth && res.status === 401 && !_retried && getStoredSession()?.refresh_token) {
    const refreshed = await apiRefreshSession();
    if (refreshed?.access_token) {
      return apiFetch<T>(path, options, { requireAuth, _retried: true });
    }
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || (data && data.ok === false)) {
    const message = data?.error || `Permintaan API gagal (${res.status}).`;
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function fetchApiHealth(): Promise<ApiHealthResponse | null> {
  try {
    const res = await fetch('/api/sehat', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as ApiHealthResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export function mapApiProfileToUserProfile(raw: ApiProfile): UserProfile {
  return {
    username: raw.username,
    name: raw.name,
    role: raw.role,
    defaultWarehouseId: raw.default_warehouse_id || '',
    requiresPassword: true,
  };
}

function defaultQuickLiters(group: UnitGroup): [number, number, number] {
  if (group === 'EXCA') return [120, 180, 240];
  if (group === 'DOZER') return [100, 150, 200];
  if (group === 'DT') return [100, 150, 200];
  return [40, 60, 80];
}

function mapUnit(raw: ApiUnit): HeavyUnit {
  const group: UnitGroup =
    raw.display_group === 'EXCA' ||
    raw.display_group === 'DOZER' ||
    raw.display_group === 'DT' ||
    raw.display_group === 'SUPPORT'
      ? raw.display_group
      : 'SUPPORT';
  return {
    id: raw.id,
    code: raw.code,
    kind: raw.kind || group,
    group,
    lastHm: Number(raw.last_hm ?? raw.initial_hm ?? 0),
    lastFilledAt: raw.last_filled_at || raw.initial_hm_at || new Date(0).toISOString(),
    isFirstAfterMaster: !raw.last_filled_at && !raw.initial_hm_at,
    tankCapacity: Number(raw.tank_capacity ?? 200),
    minLph: Number(raw.min_lph ?? 0),
    maxLph: Number(raw.max_lph ?? 100),
    quickLiters: defaultQuickLiters(group),
  };
}

function mapWarehouse(raw: ApiWarehouse): FuelWarehouse {
  const kind = raw.kind === 'tangki_utama' ? 'tangki_utama' : 'fuel_truck';
  const capacity = Number(raw.capacity ?? 0);
  const stock = Number(raw.accurate_stock_snapshot ?? raw.stock ?? 0);
  return {
    id: raw.id,
    code: raw.code,
    name: raw.name,
    kind,
    capacity,
    stock,
  };
}

function mapStatus(status: string, syncStatus?: string | null): IssueStatus {
  if (status === 'menunggu_l1' || status === 'menunggu_l2') return 'menunggu';
  if (status === 'disetujui') {
    if (syncStatus === 'synced') return 'masuk_accurate';
    if (syncStatus === 'failed') return 'gagal';
    return 'disetujui';
  }
  if (status === 'ditolak') return 'ditolak';
  if (status === 'dibatalkan') return 'dibatalkan';
  return 'menunggu';
}

function mapIssue(
  raw: ApiFuelIssue,
  unitById: Map<string, HeavyUnit>,
  whById: Map<string, FuelWarehouse>
): OutboxIssue {
  const unit = unitById.get(raw.unit_id);
  const wh = whById.get(raw.warehouse_id);
  return {
    id: raw.id,
    code: raw.code,
    unitId: raw.unit_id,
    unitCode: unit?.code || raw.unit_id,
    unitKind: unit?.kind || '-',
    warehouseId: raw.warehouse_id,
    warehouseCode: wh?.code || raw.warehouse_id,
    liter: Number(raw.liter),
    hm: Number(raw.hm),
    filledAt: raw.filled_at,
    notes: raw.notes || '',
    createdByUsername: raw.created_by || '',
    createdByName: raw.created_by || 'Pengguna FMA',
    createdByRole: 'fuelman',
    createdAt: raw.created_at || raw.filled_at,
    deviceId: raw.device_id || '',
    status: mapStatus(raw.status, raw.sync_status),
    hmPrev: Number(raw.hm_prev ?? 0),
    hmPrevAt: raw.hm_prev_at || raw.filled_at,
    hmNaik: Number(raw.hm_naik ?? 0),
    lPerJam: raw.l_per_jam !== null && raw.l_per_jam !== undefined ? Number(raw.l_per_jam) : null,
    warnings: Array.isArray(raw.warnings) ? raw.warnings : [],
    syncError: raw.sync_error || undefined,
    correctionReason: raw.correction_reason || undefined,
    rejectReason: raw.reject_reason || undefined,
    cancelReason: raw.cancel_reason || undefined,
    accurateRefNo: raw.accurate_ia_no || undefined,
    accurateSyncedAt: raw.accurate_synced_at || undefined,
  };
}

export async function apiLogin(
  username: string,
  password: string
): Promise<{ access_token: string; profile: UserProfile }> {
  const data = await apiFetch<{
    ok: true;
    access_token: string;
    refresh_token?: string | null;
    expires_at?: number | null;
    profile: ApiProfile;
  }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    },
    { requireAuth: false }
  );
  const profile = mapApiProfileToUserProfile(data.profile);
  setStoredSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? null,
    expires_at: data.expires_at ?? null,
    profile,
  });
  return {
    access_token: data.access_token,
    profile,
  };
}

export async function apiGetMe(): Promise<{ profile: UserProfile }> {
  const data = await apiFetch<{ ok: true; profile: ApiProfile }>('/api/me');
  return { profile: mapApiProfileToUserProfile(data.profile) };
}

export async function apiGetRefs(): Promise<{
  units: HeavyUnit[];
  warehouses: FuelWarehouse[];
}> {
  const data = await apiFetch<{
    ok: true;
    units: ApiUnit[];
    warehouses: ApiWarehouse[];
  }>('/api/refs');
  return {
    units: (data.units || []).map(mapUnit),
    warehouses: (data.warehouses || []).map(mapWarehouse),
  };
}

export async function apiListIssues(
  units: HeavyUnit[],
  warehouses: FuelWarehouse[],
  params?: { status?: string; limit?: number; offset?: number }
): Promise<OutboxIssue[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.offset) qs.set('offset', String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const data = await apiFetch<{ ok: true; issues: ApiFuelIssue[] }>(`/api/issues${suffix}`);
  const unitById = new Map(units.map((u) => [u.id, u]));
  const whById = new Map(warehouses.map((w) => [w.id, w]));
  return (data.issues || []).map((i) => mapIssue(i, unitById, whById));
}

export async function apiSubmitIssue(issue: OutboxIssue): Promise<ApiFuelIssue> {
  const data = await apiFetch<{ ok: true; issue: ApiFuelIssue }>('/api/issues', {
    method: 'POST',
    body: JSON.stringify({
      client_uuid: issue.id,
      unit_id: issue.unitId,
      warehouse_id: issue.warehouseId,
      liter: issue.liter,
      hm: issue.hm,
      filled_at: issue.filledAt,
      notes: issue.notes,
      device_id: issue.deviceId,
    }),
  });
  return data.issue;
}

export async function apiApproveIssue(
  issueId: string,
  correction?: {
    liter?: number;
    hm?: number;
    warehouse_id?: string;
    notes?: string;
    correction_reason?: string;
  }
): Promise<ApiFuelIssue> {
  const data = await apiFetch<{ ok: true; issue: ApiFuelIssue }>(
    `/api/issues/${encodeURIComponent(issueId)}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(correction || {}),
    }
  );
  return data.issue;
}

export async function apiBulkApprove(issueIds: string[]): Promise<number> {
  const data = await apiFetch<{ ok: true; approved_count: number }>('/api/issues/bulk-approve', {
    method: 'POST',
    body: JSON.stringify({ issue_ids: issueIds }),
  });
  return Number(data.approved_count || 0);
}

export async function apiRejectIssue(issueId: string, reason: string): Promise<ApiFuelIssue> {
  const data = await apiFetch<{ ok: true; issue: ApiFuelIssue }>(
    `/api/issues/${encodeURIComponent(issueId)}/reject`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
  return data.issue;
}

export async function apiCancelIssue(issueId: string, reason: string): Promise<ApiFuelIssue> {
  const data = await apiFetch<{ ok: true; issue: ApiFuelIssue }>(
    `/api/issues/${encodeURIComponent(issueId)}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
  return data.issue;
}

export async function apiRetrySync(issueId: string): Promise<ApiFuelIssue> {
  const data = await apiFetch<{ ok: true; issue: ApiFuelIssue }>(
    `/api/issues/${encodeURIComponent(issueId)}/retry-sync`,
    { method: 'POST' }
  );
  return data.issue;
}

// ── Admin Master Data & User API ────────────────────────────────────────────

export interface ApiSettings {
  site_code: string;
  item_no: string;
  adjustment_account_no: string;
  branch_name?: string;
  project_no?: string;
  description_template: string;
  detail_notes_template: string;
  ia_number_prefix?: string;
  hm_tolerance?: number;
  sync_enabled?: boolean;
  ri_start_date?: string;
}

export interface ApiAdminUnitRaw extends ApiUnit {
  accurate_dept?: string | null;
  initial_hm?: number | null;
  is_active?: boolean;
  updated_at?: string | null;
}

export interface ApiAdminWarehouseRaw extends ApiWarehouse {
  accurate_warehouse?: string | null;
  opening_balance?: number | null;
  is_active?: boolean;
  updated_at?: string | null;
}

export interface ApiReceipt {
  id: string;
  ri_id?: string | number;
  ri_no: string;
  line_no?: number;
  trans_date: string;
  warehouse_id?: string | null;
  warehouse_name: string;
  item_no: string;
  qty_liter: number | string;
  status: string;
  last_update?: string | null;
  created_at?: string | null;
}

export interface ApiSyncLog {
  id: string;
  job_name: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  details?: Record<string, unknown> | null;
  created_at: string;
}

export interface ApiAccurateRef {
  ref_type: 'department' | 'warehouse';
  ref_name: string;
  ref_code?: string | null;
  synced_at?: string | null;
}

export async function apiAdminListUnitsRaw(): Promise<ApiAdminUnitRaw[]> {
  const data = await apiFetch<{ ok: true; units: ApiAdminUnitRaw[] }>('/api/admin/units');
  return data.units || [];
}

export async function apiAdminListUnits(): Promise<HeavyUnit[]> {
  const units = await apiAdminListUnitsRaw();
  return units.map(mapUnit);
}

export async function apiAdminCreateUnit(payload: {
  code: string;
  kind: string;
  display_group: UnitGroup;
  accurate_dept?: string;
  tank_capacity?: number;
  min_lph?: number;
  max_lph?: number;
  initial_hm?: number;
}): Promise<HeavyUnit> {
  const data = await apiFetch<{ ok: true; unit: ApiUnit }>('/api/admin/units', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapUnit(data.unit);
}

export async function apiAdminUpdateUnit(
  id: string,
  payload: Partial<{
    code: string;
    kind: string;
    display_group: UnitGroup;
    accurate_dept: string;
    tank_capacity: number;
    min_lph: number;
    max_lph: number;
    initial_hm: number;
    is_active: boolean;
  }>
): Promise<HeavyUnit> {
  const data = await apiFetch<{ ok: true; unit: ApiUnit }>(
    `/api/admin/units/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(payload) }
  );
  return mapUnit(data.unit);
}

export async function apiAdminListWarehousesRaw(): Promise<ApiAdminWarehouseRaw[]> {
  const data = await apiFetch<{ ok: true; warehouses: ApiAdminWarehouseRaw[] }>('/api/admin/warehouses');
  return data.warehouses || [];
}

export async function apiAdminListWarehouses(): Promise<FuelWarehouse[]> {
  const warehouses = await apiAdminListWarehousesRaw();
  return warehouses.map(mapWarehouse);
}

export async function apiAdminCreateWarehouse(payload: {
  code: string;
  name: string;
  kind: 'tangki_utama' | 'fuel_truck';
  accurate_warehouse?: string;
  capacity?: number;
  opening_balance?: number;
}): Promise<FuelWarehouse> {
  const data = await apiFetch<{ ok: true; warehouse: ApiWarehouse }>('/api/admin/warehouses', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapWarehouse(data.warehouse);
}

export async function apiAdminUpdateWarehouse(
  id: string,
  payload: Partial<{
    code: string;
    name: string;
    kind: 'tangki_utama' | 'fuel_truck';
    accurate_warehouse: string;
    capacity: number;
    opening_balance: number;
    is_active: boolean;
  }>
): Promise<FuelWarehouse> {
  const data = await apiFetch<{ ok: true; warehouse: ApiWarehouse }>(
    `/api/admin/warehouses/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(payload) }
  );
  return mapWarehouse(data.warehouse);
}

export async function apiAdminListUsers(): Promise<ApiProfile[]> {
  const data = await apiFetch<{ ok: true; users: ApiProfile[] }>('/api/admin/users');
  return data.users || [];
}

export async function apiAdminCreateUser(payload: {
  username: string;
  name: string;
  role: FmaRole;
  password: string;
  default_warehouse_id?: string | null;
}): Promise<ApiProfile> {
  const data = await apiFetch<{ ok: true; user: ApiProfile }>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function apiAdminUpdateUser(
  id: string,
  payload: Partial<{
    name: string;
    role: FmaRole;
    password: string;
    is_active: boolean;
    default_warehouse_id: string | null;
  }>
): Promise<ApiProfile> {
  const data = await apiFetch<{ ok: true; user: ApiProfile }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(payload) }
  );
  return data.user;
}

export async function apiAdminGetSettings(): Promise<ApiSettings | null> {
  const data = await apiFetch<{ ok: true; settings: ApiSettings | null }>('/api/admin/settings');
  return data.settings;
}

export async function apiAdminUpdateSettings(patch: Partial<ApiSettings>): Promise<ApiSettings> {
  const data = await apiFetch<{ ok: true; settings: ApiSettings }>('/api/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.settings;
}

export async function apiGetReceipts(): Promise<ApiReceipt[]> {
  const data = await apiFetch<{ ok: true; receipts: ApiReceipt[] }>('/api/receipts');
  return data.receipts || [];
}

export async function apiAdminSyncLogs(): Promise<ApiSyncLog[]> {
  const data = await apiFetch<{ ok: true; logs: ApiSyncLog[] }>('/api/admin/sync-logs');
  return data.logs || [];
}

export async function apiAccurateTest(): Promise<{
  ok: true;
  host: string;
  sampleWarehouses: Array<{ id?: number | string; name?: string }>;
}> {
  return apiFetch('/api/accurate/test', { method: 'POST' });
}

export async function apiAccurateRefs(refresh = false): Promise<{
  ok: true;
  source: string;
  departments: ApiAccurateRef[];
  warehouses: ApiAccurateRef[];
}> {
  return apiFetch(`/api/accurate/refs${refresh ? '?refresh=1' : ''}`);
}

export async function apiAccuratePreviewIa(sample?: {
  code?: string;
  unit_code?: string;
  accurate_dept?: string;
  accurate_warehouse?: string;
  liter?: number;
  hm?: number;
}): Promise<{ ok: true; endpoint: string; payload: Record<string, unknown> }> {
  return apiFetch('/api/accurate/preview-ia', {
    method: 'POST',
    body: JSON.stringify(sample || {}),
  });
}

export async function apiAccuratePreviewRi(): Promise<{
  ok: true;
  itemNo: string;
  preview: Array<Record<string, unknown>>;
}> {
  return apiFetch('/api/accurate/preview-ri', { method: 'POST' });
}

export async function apiTriggerSync(mode: 'all' | 'ia' | 'ri' | 'stock' = 'all'): Promise<{
  ok: true;
  mode: string;
  result: Record<string, unknown>;
}> {
  return apiFetch('/api/sync/run', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export async function apiAccurateImportReadOnly(): Promise<{
  ok: true;
  summary: {
    itemNo: string;
    departmentsCount: number;
    warehousesCount: number;
    stockUpdated: number;
    riUpserted: number;
    createdUnits: number;
    importedIssues: number;
    skippedIssues: number;
  };
}> {
  return apiFetch('/api/accurate/import-readonly', {
    method: 'POST',
  });
}

export interface ApiVendorRef {
  ref_name: string;
  ref_code: string | null;
}

export interface ApiPoLineItem {
  item_no: string;
  item_name: string;
  quantity: number;
  unit_name: string;
}

export interface ApiReceiveProof {
  delivery_note_no?: string;
  delivery_note_photo?: string;
  receiver_signature?: string;
  received_by_name?: string;
  warehouse_name?: string;
  notes?: string;
  received_at?: string;
}

export interface ApiPurchaseOrder {
  id: string;
  accurate_po_id: string | null;
  po_number: string;
  trans_date: string;
  vendor_no: string;
  vendor_name: string;
  description: string;
  item_no: string;
  qty_ordered: number | string;
  qty_received: number | string;
  unit_price: number | string | null;
  total_amount: number | string | null;
  status: 'WAITING' | 'PARTIAL' | 'PROCESSED' | 'CANCELLED';
  status_name: string;
  source: 'accurate' | 'lma';
  last_received_at: string | null;
  last_ri_no: string | null;
  raw_payload?: { receive_proof?: ApiReceiveProof; items?: ApiPoLineItem[] } & Record<string, unknown>;
}

export async function apiListPurchaseOrders(): Promise<{
  ok: true;
  purchase_orders: ApiPurchaseOrder[];
  vendors: ApiVendorRef[];
}> {
  return apiFetch('/api/purchase-orders');
}

export async function apiSyncPurchaseOrders(): Promise<{
  ok: true;
  summary: { checked: number; solarFound: number; upserted: number };
  purchase_orders: ApiPurchaseOrder[];
  vendors: ApiVendorRef[];
}> {
  return apiFetch('/api/purchase-orders/sync', { method: 'POST' });
}

export async function apiCreatePurchaseOrder(input: {
  vendor_no: string;
  vendor_name?: string;
  quantity: number;
  unit_price?: number | null;
  trans_date?: string;
  description?: string;
}): Promise<{ ok: true; purchase_order: ApiPurchaseOrder }> {
  return apiFetch('/api/purchase-orders', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function apiReceivePurchaseOrder(
  poId: string,
  input: {
    po_number: string;
    quantity: number;
    warehouse_id?: string;
    warehouse_name?: string;
    trans_date?: string;
    delivery_note_no: string;
    delivery_note_photo: string;
    receiver_signature: string;
    notes?: string;
  }
): Promise<{
  ok: true;
  purchase_order: ApiPurchaseOrder;
  receive_item: { ri_id: string; ri_no: string; quantity: number; warehouse_name: string; trans_date: string };
}> {
  return apiFetch(`/api/purchase-orders/${encodeURIComponent(poId)}/receive`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
