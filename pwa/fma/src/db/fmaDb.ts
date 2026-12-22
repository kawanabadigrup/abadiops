import Dexie, { type Table } from 'dexie';
import { DUMMY_UNITS, DUMMY_WAREHOUSES } from '../data/dummy';
import { buildInitialDummyIssues } from '../data/dummyIssues';
import { createIssueEvent, isSupervisorFuelRole } from '../domain/approval';
import type { FuelWarehouse, HeavyUnit, OutboxIssue, UserProfile } from '../types/fma';

export interface StoredUserSession {
  username: string;
  profile: UserProfile;
  lastWarehouseId: string;
  lastLoginAt: string;
}

export interface AppMetaEntry {
  key: string;
  value: string;
}

const DEMO_SEED_KEY = 'demo_seeded_v2_empty';

class FmaDatabase extends Dexie {
  outbox!: Table<OutboxIssue, string>;
  userSessions!: Table<StoredUserSession, string>;
  appMeta!: Table<AppMetaEntry, string>;
  cachedUnits!: Table<HeavyUnit, string>;
  cachedWarehouses!: Table<FuelWarehouse, string>;

  constructor() {
    super('fma_offline_db');
    this.version(1).stores({
      outbox: 'id, status, createdAt, createdByUsername, unitId',
      userSessions: 'username, lastLoginAt',
    });
    this.version(2).stores({
      outbox: 'id, status, createdAt, createdByUsername, unitId, filledAt',
      userSessions: 'username, lastLoginAt',
      appMeta: 'key',
      cachedUnits: 'id',
      cachedWarehouses: 'id',
    });
  }
}

export const fmaDb = new FmaDatabase();

export function getOrCreateDeviceId(): string {
  const key = 'fma_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, generated);
    return generated;
  } catch {
    return 'dev-local';
  }
}

export async function saveUserSession(profile: UserProfile, lastWarehouseId?: string): Promise<void> {
  const prev = await fmaDb.userSessions.get(profile.username);
  await fmaDb.userSessions.put({
    username: profile.username,
    profile,
    lastWarehouseId: lastWarehouseId || prev?.lastWarehouseId || profile.defaultWarehouseId,
    lastLoginAt: new Date().toISOString(),
  });
}

export async function updateLastWarehouse(username: string, warehouseId: string): Promise<void> {
  const prev = await fmaDb.userSessions.get(username);
  if (!prev) return;
  await fmaDb.userSessions.put({
    ...prev,
    lastWarehouseId: warehouseId,
  });
}

export async function queueFuelIssue(issue: OutboxIssue): Promise<void> {
  await fmaDb.outbox.put(issue);
}

export async function updateFuelIssue(issue: OutboxIssue): Promise<void> {
  await fmaDb.outbox.put(issue);
}

export async function bulkUpdateFuelIssues(issues: OutboxIssue[]): Promise<void> {
  if (issues.length === 0) return;
  await fmaDb.outbox.bulkPut(issues);
}

export async function listOutboxIssues(): Promise<OutboxIssue[]> {
  const list = await fmaDb.outbox.toArray();
  return list.sort((a, b) => Date.parse(b.filledAt) - Date.parse(a.filledAt));
}

export async function saveCachedUnits(units: HeavyUnit[]): Promise<void> {
  await fmaDb.transaction('rw', fmaDb.cachedUnits, async () => {
    await fmaDb.cachedUnits.clear();
    if (units.length > 0) {
      await fmaDb.cachedUnits.bulkPut(units);
    }
  });
}

export async function saveCachedWarehouses(warehouses: FuelWarehouse[]): Promise<void> {
  await fmaDb.transaction('rw', fmaDb.cachedWarehouses, async () => {
    await fmaDb.cachedWarehouses.clear();
    if (warehouses.length > 0) {
      await fmaDb.cachedWarehouses.bulkPut(warehouses);
    }
  });
}

const LEGACY_DUMMY_WH_IDS = new Set(DUMMY_WAREHOUSES.map((w) => w.id));
const LEGACY_DUMMY_UNIT_IDS = new Set(DUMMY_UNITS.map((u) => u.id));

export async function readLiveCache(): Promise<DemoDataSnapshot> {
  const [issues, cachedUnits, cachedWarehouses] = await Promise.all([
    listOutboxIssues(),
    fmaDb.cachedUnits.toArray(),
    fmaDb.cachedWarehouses.toArray(),
  ]);
  const units = cachedUnits.filter((u) => !LEGACY_DUMMY_UNIT_IDS.has(u.id));
  const warehouses = cachedWarehouses.filter((w) => !LEGACY_DUMMY_WH_IDS.has(w.id));
  return { issues, units, warehouses };
}

export interface DemoDataSnapshot {
  issues: OutboxIssue[];
  units: HeavyUnit[];
  warehouses: FuelWarehouse[];
}

export async function ensureSeededDemoData(): Promise<DemoDataSnapshot> {
  const seededFlag = await fmaDb.appMeta.get(DEMO_SEED_KEY);

  if (!seededFlag) {
    await fmaDb.transaction(
      'rw',
      fmaDb.outbox,
      fmaDb.cachedUnits,
      fmaDb.cachedWarehouses,
      fmaDb.appMeta,
      async () => {
        await fmaDb.outbox.clear();
        await fmaDb.cachedUnits.bulkPut(DUMMY_UNITS);
        await fmaDb.cachedWarehouses.bulkPut(DUMMY_WAREHOUSES);
        await fmaDb.appMeta.put({ key: DEMO_SEED_KEY, value: new Date().toISOString() });
      }
    );
  }

  const [issues, cachedUnits, cachedWarehouses] = await Promise.all([
    listOutboxIssues(),
    fmaDb.cachedUnits.toArray(),
    fmaDb.cachedWarehouses.toArray(),
  ]);

  const units = cachedUnits.length > 0 ? cachedUnits : DUMMY_UNITS;
  const warehouses = cachedWarehouses.length > 0 ? cachedWarehouses : DUMMY_WAREHOUSES;

  if (cachedUnits.length === 0) {
    await fmaDb.cachedUnits.bulkPut(units);
  }
  if (cachedWarehouses.length === 0) {
    await fmaDb.cachedWarehouses.bulkPut(warehouses);
  }

  return { issues, units, warehouses };
}

export async function clearAllIssues(): Promise<void> {
  await fmaDb.outbox.clear();
}

export async function resetDemoData(): Promise<DemoDataSnapshot> {
  const freshIssues = buildInitialDummyIssues();
  await fmaDb.transaction(
    'rw',
    fmaDb.outbox,
    fmaDb.cachedUnits,
    fmaDb.cachedWarehouses,
    fmaDb.appMeta,
    async () => {
      await fmaDb.outbox.clear();
      await fmaDb.cachedUnits.clear();
      await fmaDb.cachedWarehouses.clear();
      await fmaDb.outbox.bulkPut(freshIssues);
      await fmaDb.cachedUnits.bulkPut(DUMMY_UNITS);
      await fmaDb.cachedWarehouses.bulkPut(DUMMY_WAREHOUSES);
      await fmaDb.appMeta.put({ key: DEMO_SEED_KEY, value: new Date().toISOString() });
    }
  );
  return {
    issues: await listOutboxIssues(),
    units: DUMMY_UNITS,
    warehouses: DUMMY_WAREHOUSES,
  };
}

export async function syncPendingOutbox(): Promise<number> {
  const pending = await fmaDb.outbox.where('status').equals('belum_terkirim').toArray();
  if (pending.length === 0) return 0;

  const nowIso = new Date().toISOString();
  let synced = 0;

  for (const item of pending) {
    const autoApproved = isSupervisorFuelRole(item.createdByRole);
    const nextStatus = autoApproved ? 'disetujui' : 'menunggu';
    const originalActor = {
      username: item.createdByUsername,
      name: item.createdByName,
      role: item.createdByRole,
    };

    const nextEvents = [
      ...(item.events ?? []),
      createIssueEvent({
        actor: originalActor,
        action: 'dikirim',
        at: nowIso,
      }),
    ];

    if (autoApproved) {
      nextEvents.push(
        createIssueEvent({
          actor: originalActor,
          action: 'disetujui',
          at: nowIso,
        })
      );
    }

    await fmaDb.outbox.update(item.id, {
      status: nextStatus,
      syncError: undefined,
      reviewedAt: autoApproved ? nowIso : item.reviewedAt,
      reviewedByName: autoApproved ? item.createdByName : item.reviewedByName,
      events: nextEvents,
    });
    synced++;
  }
  return synced;
}
