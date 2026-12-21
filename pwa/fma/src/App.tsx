import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, ClipboardCheck, Fuel, History, LayoutDashboard } from 'lucide-react';
import { DUMMY_UNITS, DUMMY_WAREHOUSES } from './data/dummy';
import {
  bulkUpdateFuelIssues,
  ensureSeededDemoData,
  listOutboxIssues,
  queueFuelIssue,
  resetDemoData,
  saveCachedUnits,
  saveCachedWarehouses,
  saveUserSession,
  syncPendingOutbox,
  updateFuelIssue,
  updateLastWarehouse,
} from './db/fmaDb';
import {
  applyBulkApprove,
  applyCancel,
  applyCorrection,
  applyReject,
  applyRetryAccurate,
  applySingleApprove,
  isSupervisorFuelRole,
} from './domain/approval';
import { L1Masuk } from './screens/L1Masuk';
import { L2IsiBbm } from './screens/L2IsiBbm';
import { L3Konfirmasi } from './screens/L3Konfirmasi';
import { L5Riwayat } from './screens/L5Riwayat';
import { L6Detail } from './screens/L6Detail';
import { L7Monitor } from './screens/L7Monitor';
import { L8Beranda } from './screens/L8Beranda';
import { L9Approval } from './screens/L9Approval';
import { L10PeriksaKoreksi } from './screens/L10PeriksaKoreksi';
import type {
  FuelIssueDraft,
  FuelWarehouse,
  HeavyUnit,
  OutboxIssue,
  RefillPrefill,
  UserProfile,
} from './types/fma';

type NavTab = 'beranda' | 'isi' | 'approval' | 'riwayat' | 'monitor';

function adjustWarehouseStocks(
  warehouses: FuelWarehouse[],
  deltas: Record<string, number>
): FuelWarehouse[] {
  return warehouses.map((wh) => {
    const delta = deltas[wh.id];
    if (!delta) return wh;
    return {
      ...wh,
      stock: Math.max(0, Math.min(wh.capacity, wh.stock + delta)),
    };
  });
}

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('isi');
  const [draft, setDraft] = useState<FuelIssueDraft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const [detailIssueId, setDetailIssueId] = useState<string | null>(null);
  const [reviewIssueId, setReviewIssueId] = useState<string | null>(null);
  const [refillPrefill, setRefillPrefill] = useState<RefillPrefill | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [warehouses, setWarehouses] = useState<FuelWarehouse[]>(DUMMY_WAREHOUSES);
  const [units, setUnits] = useState<HeavyUnit[]>(DUMMY_UNITS);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(DUMMY_WAREHOUSES[0].id);
  const [issues, setIssues] = useState<OutboxIssue[]>([]);

  const reloadOutbox = useCallback(async () => {
    const list = await listOutboxIssues();
    setIssues(list);
  }, []);

  useEffect(() => {
    let active = true;
    ensureSeededDemoData().then((snap) => {
      if (!active) return;
      setIssues(snap.issues);
      setUnits(snap.units);
      setWarehouses(snap.warehouses);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const pendingOutboxCount = useMemo(
    () => issues.filter((i) => i.status === 'belum_terkirim').length,
    [issues]
  );

  const waitingApprovalCount = useMemo(
    () => issues.filter((i) => i.status === 'menunggu').length,
    [issues]
  );

  const handleSyncNow = useCallback(async () => {
    if (!isOnline) return;
    const n = await syncPendingOutbox();
    if (n > 0) await reloadOutbox();
  }, [isOnline, reloadOutbox]);

  useEffect(() => {
    if (isOnline) {
      handleSyncNow();
    }
  }, [isOnline, handleSyncNow]);

  // Sinkronisasi periodik tiap 30 detik saat online dan ada antrean outbox
  useEffect(() => {
    if (!isOnline || pendingOutboxCount === 0) return;
    const timer = window.setInterval(() => {
      handleSyncNow();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isOnline, pendingOutboxCount, handleSyncNow]);

  const showToast = useCallback((label: string) => {
    setSavedToast(label);
    window.setTimeout(() => setSavedToast(null), 1500);
  }, []);

  const handleLogin = async (profile: UserProfile) => {
    setUser(profile);
    setSelectedWarehouseId(profile.defaultWarehouseId);
    setActiveTab(isSupervisorFuelRole(profile.role) ? 'beranda' : 'isi');
    setDraft(null);
    setConfirming(false);
    setDetailIssueId(null);
    setReviewIssueId(null);
    await saveUserSession(profile, profile.defaultWarehouseId);
  };

  const handleLogout = () => {
    setUser(null);
    setDraft(null);
    setConfirming(false);
    setDetailIssueId(null);
    setReviewIssueId(null);
  };

  const handleSelectWarehouse = async (whId: string) => {
    setSelectedWarehouseId(whId);
    if (user) {
      await updateLastWarehouse(user.username, whId);
    }
  };

  const persistWarehouses = async (nextWarehouses: FuelWarehouse[]) => {
    setWarehouses(nextWarehouses);
    await saveCachedWarehouses(nextWarehouses);
  };

  const persistUnits = async (nextUnits: HeavyUnit[]) => {
    setUnits(nextUnits);
    await saveCachedUnits(nextUnits);
  };

  const handleSaveIssue = async (issue: OutboxIssue) => {
    await queueFuelIssue(issue);
    const nextUnits = units.map((u) =>
      u.id === issue.unitId
        ? {
            ...u,
            lastHm: Math.max(u.lastHm, issue.hm),
            lastFilledAt: issue.filledAt,
            isFirstAfterMaster: false,
          }
        : u
    );
    const nextWarehouses = adjustWarehouseStocks(warehouses, {
      [issue.warehouseId]: -issue.liter,
    });
    await Promise.all([persistUnits(nextUnits), persistWarehouses(nextWarehouses), reloadOutbox()]);
    setConfirming(false);
    setDraft(null);
    showToast('Tersimpan');
  };

  const handleSingleApprove = async (issueId: string) => {
    if (!user) return;
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
    const updated = applySingleApprove(target, user);
    await updateFuelIssue(updated);
    await reloadOutbox();
    if (reviewIssueId === issueId) {
      setReviewIssueId(null);
    }
    showToast('Disetujui');
  };

  const handleBulkApprove = async (issueIds: string[]) => {
    if (!user) return;
    const { updated, approvedIds } = applyBulkApprove(issues, issueIds, user);
    if (approvedIds.length === 0) return;
    const approvedSet = new Set(approvedIds);
    await bulkUpdateFuelIssues(updated.filter((i) => approvedSet.has(i.id)));
    await reloadOutbox();
    showToast(`${approvedIds.length} disetujui`);
  };

  const handleSaveCorrection = async (
    issueId: string,
    params: {
      warehouseId: string;
      liter: number;
      hm: number;
      notes: string;
      reason: string;
      approveAfter: boolean;
    }
  ) => {
    if (!user) return;
    const target = issues.find((i) => i.id === issueId);
    const unit = target ? units.find((u) => u.id === target.unitId) : undefined;
    const targetWarehouse = warehouses.find((w) => w.id === params.warehouseId);
    if (!target || !unit || !targetWarehouse) return;

    const updated = applyCorrection(
      target,
      {
        unit,
        warehouse: targetWarehouse,
        liter: params.liter,
        hm: params.hm,
        notes: params.notes,
        reason: params.reason,
        approveAfter: params.approveAfter,
      },
      user
    );

    const deltas: Record<string, number> = {};
    deltas[target.warehouseId] = (deltas[target.warehouseId] ?? 0) + target.liter;
    deltas[updated.warehouseId] = (deltas[updated.warehouseId] ?? 0) - updated.liter;
    const nextWarehouses = adjustWarehouseStocks(warehouses, deltas);

    const nextUnits =
      updated.hm > unit.lastHm
        ? units.map((u) => (u.id === unit.id ? { ...u, lastHm: updated.hm } : u))
        : units;

    await Promise.all([
      updateFuelIssue(updated),
      persistWarehouses(nextWarehouses),
      nextUnits !== units ? persistUnits(nextUnits) : Promise.resolve(),
    ]);
    await reloadOutbox();
    setReviewIssueId(null);
    showToast(params.approveAfter ? 'Dikoreksi & Disetujui' : 'Koreksi Disimpan');
  };

  const handleRejectIssue = async (issueId: string, reason: string) => {
    if (!user) return;
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
    const updated = applyReject(target, reason, user);
    const nextWarehouses = adjustWarehouseStocks(warehouses, {
      [target.warehouseId]: target.liter,
    });
    await Promise.all([updateFuelIssue(updated), persistWarehouses(nextWarehouses)]);
    await reloadOutbox();
    setReviewIssueId(null);
    showToast('Ditolak');
  };

  const handleCancelIssue = async (issueId: string, reason: string) => {
    if (!user) return;
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
    const updated = applyCancel(target, reason, user);
    const nextWarehouses = adjustWarehouseStocks(warehouses, {
      [target.warehouseId]: target.liter,
    });
    await Promise.all([updateFuelIssue(updated), persistWarehouses(nextWarehouses)]);
    await reloadOutbox();
    showToast('Dibatalkan');
  };

  const handleRetryAccurate = async (issueId: string) => {
    if (!user || !isOnline) return;
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
    const updated = applyRetryAccurate(target, user);
    await updateFuelIssue(updated);
    await reloadOutbox();
    showToast('Masuk Accurate');
  };

  const handleRefillFromDetail = async (issue: OutboxIssue) => {
    await handleSelectWarehouse(issue.warehouseId);
    setRefillPrefill({
      unitId: issue.unitId,
      warehouseId: issue.warehouseId,
      nonce: Date.now(),
    });
    setDetailIssueId(null);
    setReviewIssueId(null);
    setConfirming(false);
    setDraft(null);
    setActiveTab('isi');
  };

  const handleResetDemo = async () => {
    const snap = await resetDemoData();
    setIssues(snap.issues);
    setUnits(snap.units);
    setWarehouses(snap.warehouses);
    setDraft(null);
    setConfirming(false);
    setDetailIssueId(null);
    setReviewIssueId(null);
    showToast('Data demo direset');
  };

  const isSupervisorFuel = user ? isSupervisorFuelRole(user.role) : false;
  const canFillFuel = user ? user.role !== 'admin' : false;

  const navigateTab = (tab: NavTab) => {
    setDetailIssueId(null);
    setReviewIssueId(null);
    setConfirming(false);
    setActiveTab(tab === 'isi' && !canFillFuel ? 'beranda' : tab);
  };
  const detailIssue = detailIssueId ? issues.find((i) => i.id === detailIssueId) ?? null : null;
  const reviewIssue = reviewIssueId ? issues.find((i) => i.id === reviewIssueId) ?? null : null;

  if (!user) {
    return (
      <div className="app-shell">
        <L1Masuk
          onLogin={handleLogin}
          pendingOutboxCount={pendingOutboxCount}
          onResetDemo={handleResetDemo}
        />
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Overlay centang Tersimpan 1,5 detik (ketuk untuk lewati) */}
      {savedToast && (
        <div
          onClick={() => setSavedToast(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(30, 42, 48, 0.85)',
            zIndex: 60,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            color: '#FFFFFF',
            cursor: 'pointer',
          }}
        >
          <div
            style={{
              width: 84,
              height: 84,
              borderRadius: '50%',
              background: '#10B981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CheckCircle2 size={50} color="#FFFFFF" />
          </div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{savedToast}</div>
          <div style={{ fontSize: 13, color: '#CBD5E1' }}>Ketuk layar untuk lanjut</div>
        </div>
      )}

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {reviewIssue ? (
          <L10PeriksaKoreksi
            issue={reviewIssue}
            user={user}
            units={units}
            warehouses={warehouses}
            onBack={() => setReviewIssueId(null)}
            onApproveDirect={handleSingleApprove}
            onSaveCorrection={handleSaveCorrection}
            onReject={handleRejectIssue}
          />
        ) : detailIssue ? (
          <L6Detail
            issue={detailIssue}
            user={user}
            isOnline={isOnline}
            onBack={() => setDetailIssueId(null)}
            onSyncNow={handleSyncNow}
            onOpenReview={(id) => setReviewIssueId(id)}
            onCancelIssue={handleCancelIssue}
            onRetryAccurate={handleRetryAccurate}
            onRefill={handleRefillFromDetail}
          />
        ) : activeTab === 'beranda' && isSupervisorFuel ? (
          <L8Beranda
            user={user}
            warehouses={warehouses}
            issues={issues}
            isOnline={isOnline}
            onToggleOnline={() => setIsOnline((v) => !v)}
            onLogout={handleLogout}
            onNavigateTab={navigateTab}
            onOpenIssueDetail={(id) => setDetailIssueId(id)}
            onOpenReview={(id) => setReviewIssueId(id)}
          />
        ) : activeTab === 'isi' && canFillFuel && confirming && draft ? (
          <L3Konfirmasi
            user={user}
            draft={draft}
            isOnline={isOnline}
            nextSeqNum={issues.length + 1}
            onEdit={() => setConfirming(false)}
            onSave={handleSaveIssue}
          />
        ) : activeTab === 'isi' && canFillFuel ? (
          <L2IsiBbm
            user={user}
            warehouses={warehouses}
            units={units}
            selectedWarehouseId={selectedWarehouseId}
            onSelectWarehouse={handleSelectWarehouse}
            initialDraft={draft}
            prefill={refillPrefill}
            isOnline={isOnline}
            onToggleOnline={() => setIsOnline((v) => !v)}
            pendingCount={pendingOutboxCount}
            onSyncNow={handleSyncNow}
            onLogout={handleLogout}
            onProceedConfirm={(nextDraft) => {
              setDraft(nextDraft);
              setConfirming(true);
            }}
          />
        ) : activeTab === 'approval' && isSupervisorFuel ? (
          <L9Approval
            issues={issues}
            onSingleApprove={handleSingleApprove}
            onBulkApprove={handleBulkApprove}
            onOpenReview={(id) => setReviewIssueId(id)}
          />
        ) : activeTab === 'riwayat' ? (
          <L5Riwayat
            issues={issues}
            isOnline={isOnline}
            onSyncNow={handleSyncNow}
            onSelectIssue={(id) => setDetailIssueId(id)}
          />
        ) : (
          <L7Monitor
            units={units}
            warehouses={warehouses}
            issues={issues}
            isOnline={isOnline}
            onOpenIssueDetail={(id) => setDetailIssueId(id)}
            onOpenApproval={() => navigateTab(isSupervisorFuel ? 'approval' : 'riwayat')}
          />
        )}
      </main>

      {/* Navigasi Bawah Dinamis sesuai Peran */}
      <nav
        className="bottom-nav"
        style={{
          gridTemplateColumns:
            isSupervisorFuel && canFillFuel
              ? 'repeat(5, 1fr)'
              : isSupervisorFuel
                ? 'repeat(4, 1fr)'
                : 'repeat(3, 1fr)',
        }}
      >
        {isSupervisorFuel && (
          <button
            type="button"
            className={`bottom-nav-btn ${activeTab === 'beranda' && !detailIssue && !reviewIssue ? 'active' : ''}`}
            onClick={() => navigateTab('beranda')}
          >
            <LayoutDashboard size={20} />
            <span>Beranda</span>
          </button>
        )}

        {canFillFuel && (
          <button
            type="button"
            className={`bottom-nav-btn ${activeTab === 'isi' && !detailIssue && !reviewIssue ? 'active' : ''}`}
            onClick={() => navigateTab('isi')}
          >
            <Fuel size={20} />
            <span>Isi BBM</span>
          </button>
        )}

        {isSupervisorFuel && (
          <button
            type="button"
            className={`bottom-nav-btn ${activeTab === 'approval' && !detailIssue && !reviewIssue ? 'active' : ''}`}
            onClick={() => navigateTab('approval')}
          >
            <ClipboardCheck size={20} />
            <span>Approval</span>
            {waitingApprovalCount > 0 && <span className="nav-badge">{waitingApprovalCount}</span>}
          </button>
        )}

        <button
          type="button"
          className={`bottom-nav-btn ${activeTab === 'riwayat' && !detailIssue && !reviewIssue ? 'active' : ''}`}
          onClick={() => navigateTab('riwayat')}
        >
          <History size={20} />
          <span>Riwayat</span>
        </button>

        <button
          type="button"
          className={`bottom-nav-btn ${activeTab === 'monitor' && !detailIssue && !reviewIssue ? 'active' : ''}`}
          onClick={() => navigateTab('monitor')}
        >
          <BarChart3 size={20} />
          <span>Monitor</span>
        </button>
      </nav>
    </div>
  );
}
