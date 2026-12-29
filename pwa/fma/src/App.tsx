/**
 * ============================================================================
 * KONTEKS HANDOVER — Frontend PWA LMA (Logistic Management App)
 * ============================================================================
 * Alur kerja aplikasi (offline-first):
 *   1. Data lapangan dicatat ke IndexedDB outbox (src/db/fmaDb.ts) lebih dulu
 *      agar tetap bisa disimpan saat tidak ada sinyal di site.
 *   2. Saat online, antrean dikirim ke Worker API (src/api/fmaApi.ts -> /api/*).
 *   3. Saat memuat ulang halaman, cache lokal dipakai sebagai tampilan awal
 *      bersamaan dengan skeleton loading sampai data live selesai ditarik.
 *
 * Pemilihan tampilan otomatis per perangkat (useDeviceMode.ts):
 *   - Layar < 960px  : Mode Lapangan / HP (layar L1–L11)
 *   - Layar >= 960px : Mode Kantor / Desktop (src/desktop/K1–K8), bisa override manual
 *
 * 5 peran pengguna: fuelman, pengawas_produksi, pengawas_hrga, pengawas_fuel (L1), admin (L2).
 * Tema visual mengikuti logo LMA: Deep Navy (#0F294A / #0B1F3A) + Ice White (#F4F7FA).
 * ============================================================================
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, CheckCircle2, ClipboardCheck, Fuel, History, LayoutDashboard, Monitor, PackageCheck, Settings, X } from 'lucide-react';
import {
  apiApproveIssue,
  apiBulkApprove,
  apiCancelIssue,
  apiGetMe,
  apiGetRefs,
  apiListIssues,
  apiLogin,
  apiRejectIssue,
  apiRetrySync,
  apiSubmitIssue,
  clearStoredToken,
  fetchApiHealth,
  getStoredSession,
  getStoredToken,
} from './api/fmaApi';
import {
  bulkUpdateFuelIssues,
  listOutboxIssues,
  queueFuelIssue,
  readLiveCache,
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
import { L11Admin } from './screens/L11Admin';
import { DesktopShell } from './desktop/DesktopShell';
import { K4bReceivePo } from './desktop/K4bReceivePo';
import { useDeviceMode } from './hooks/useDeviceMode';
import type {
  FuelIssueDraft,
  FuelWarehouse,
  HeavyUnit,
  OutboxIssue,
  RefillPrefill,
  UserProfile,
} from './types/fma';

type NavTab = 'beranda' | 'isi' | 'approval' | 'receive' | 'riwayat' | 'monitor' | 'admin';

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
  const [user, setUser] = useState<UserProfile | null>(() => getStoredSession()?.profile ?? null);
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const saved = getStoredSession()?.profile;
    return saved && isSupervisorFuelRole(saved.role) ? 'beranda' : 'isi';
  });
  const [draft, setDraft] = useState<FuelIssueDraft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [savedToast, setSavedToast] = useState<{ label: string; kind: 'success' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [detailIssueId, setDetailIssueId] = useState<string | null>(null);
  const [reviewIssueId, setReviewIssueId] = useState<string | null>(null);
  const [refillPrefill, setRefillPrefill] = useState<RefillPrefill | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [apiLive, setApiLive] = useState(false);
  const [hasAccurate, setHasAccurate] = useState(false);
  const { isDesktopViewport, effectiveMode, setModePreference } = useDeviceMode();
  const [warehouses, setWarehouses] = useState<FuelWarehouse[]>([]);
  const [units, setUnits] = useState<HeavyUnit[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [issues, setIssues] = useState<OutboxIssue[]>([]);
  const [initialLoading, setInitialLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const reloadOutbox = useCallback(async () => {
    const list = await listOutboxIssues();
    setIssues(list);
  }, []);

  const refreshLiveData = useCallback(async () => {
    const refs = await apiGetRefs();
    const serverIssues = await apiListIssues(refs.units, refs.warehouses, { limit: 200 });
    const localPending = (await listOutboxIssues()).filter((i) => i.status === 'belum_terkirim');
    const serverIds = new Set(serverIssues.map((i) => i.id));
    const merged = [...localPending.filter((i) => !serverIds.has(i.id)), ...serverIssues].sort(
      (a, b) => Date.parse(b.filledAt) - Date.parse(a.filledAt)
    );
    setUnits(refs.units);
    setWarehouses(refs.warehouses);
    setIssues(merged);
    await Promise.all([
      saveCachedUnits(refs.units),
      saveCachedWarehouses(refs.warehouses),
    ]);
    return refs;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const snap = await readLiveCache();
      if (!active) return;
      setIssues(snap.issues);
      setUnits(snap.units);
      setWarehouses(snap.warehouses);
      if (snap.warehouses.length > 0) {
        setSelectedWarehouseId((prev) => prev || snap.warehouses[0].id);
      }

      const health = await fetchApiHealth();
      if (!active) return;
      const live = Boolean(health?.ok && health?.hasSupabase);
      setApiLive(live);
      setHasAccurate(Boolean(health?.hasAccurate));

      if (live && getStoredToken()) {
        try {
          const { profile } = await apiGetMe();
          if (!active) return;
          const refs = await refreshLiveData();
          if (!active) return;
          setUser(profile);
          setSelectedWarehouseId((prev) => profile.defaultWarehouseId || prev || refs.warehouses[0]?.id || '');
        } catch (err) {
          const status = (err as { status?: number })?.status;
          // Hanya keluarkan sesi jika server menolak auth (401/403), JANGAN saat offline/gangguan jaringan
          if (status === 401 || status === 403) {
            clearStoredToken();
            if (active) setUser(null);
          }
        }
      }
      if (active) setInitialLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshLiveData]);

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
    if (apiLive) {
      const pending = (await listOutboxIssues()).filter((i) => i.status === 'belum_terkirim');
      let sent = 0;
      for (const item of pending) {
        try {
          await apiSubmitIssue(item);
          sent++;
        } catch {
          // biarkan di outbox untuk dicoba ulang
        }
      }
      if (sent > 0) await refreshLiveData();
      return;
    }
    const n = await syncPendingOutbox();
    if (n > 0) await reloadOutbox();
  }, [apiLive, isOnline, refreshLiveData, reloadOutbox]);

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

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setSavedToast(null);
  }, []);

  const showToast = useCallback((label: string, explicitKind?: 'success' | 'error') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const inferredError =
      /\b(gagal|error|belum dikonfigurasi|belum diatur|tidak ditemukan|tidak valid|wajib|minimal|kedaluwarsa|unauthorized|forbidden)\b/i.test(
        label
      );
    const kind: 'success' | 'error' = explicitKind ?? (inferredError ? 'error' : 'success');
    const duration = kind === 'error' ? 5000 : 1500;
    setSavedToast({ label, kind });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setSavedToast(null);
    }, duration);
  }, []);

  const handleLiveLogin = async (username: string, password: string) => {
    const { profile } = await apiLogin(username, password);
    const refs = await refreshLiveData();
    setUser(profile);
    setSelectedWarehouseId(profile.defaultWarehouseId || refs.warehouses[0]?.id || '');
    setActiveTab(isSupervisorFuelRole(profile.role) ? 'beranda' : 'isi');
    setDraft(null);
    setConfirming(false);
    setDetailIssueId(null);
    setReviewIssueId(null);
    await saveUserSession(profile, profile.defaultWarehouseId || refs.warehouses[0]?.id || '');
  };

  const handleLogout = () => {
    clearStoredToken();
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
    if (apiLive && isOnline) {
      try {
        await apiSubmitIssue(issue);
        await refreshLiveData();
        setConfirming(false);
        setDraft(null);
        showToast('Terkirim ke API');
        return;
      } catch (err) {
        await queueFuelIssue({ ...issue, syncError: err instanceof Error ? err.message : undefined });
        await reloadOutbox();
        setConfirming(false);
        setDraft(null);
        showToast('Tersimpan di antrean HP');
        return;
      }
    }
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
    if (apiLive && isOnline) {
      try {
        await apiApproveIssue(issueId);
        await refreshLiveData();
        if (reviewIssueId === issueId) setReviewIssueId(null);
        showToast('Disetujui');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal approve', 'error');
      }
      return;
    }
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
    if (apiLive && isOnline) {
      try {
        const count = await apiBulkApprove(issueIds);
        await refreshLiveData();
        showToast(`${count} disetujui`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal approve massal', 'error');
      }
      return;
    }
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
    if (apiLive && isOnline && params.approveAfter) {
      try {
        await apiApproveIssue(issueId, {
          warehouse_id: params.warehouseId,
          liter: params.liter,
          hm: params.hm,
          notes: params.notes,
          correction_reason: params.reason,
        });
        await refreshLiveData();
        setReviewIssueId(null);
        showToast('Dikoreksi & Disetujui');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal koreksi', 'error');
      }
      return;
    }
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
    if (apiLive && isOnline) {
      try {
        await apiRejectIssue(issueId, reason);
        await refreshLiveData();
        setReviewIssueId(null);
        showToast('Ditolak');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menolak', 'error');
      }
      return;
    }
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
    if (apiLive && isOnline) {
      try {
        await apiCancelIssue(issueId, reason);
        await refreshLiveData();
        showToast('Dibatalkan');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal membatalkan', 'error');
      }
      return;
    }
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
    if (apiLive) {
      try {
        await apiRetrySync(issueId);
        await refreshLiveData();
        showToast('Dijadwalkan ulang');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal kirim ulang', 'error');
      }
      return;
    }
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
      <div className="login-page-shell">
        <div className="login-page-inner">
          <L1Masuk
            onLiveLogin={handleLiveLogin}
            pendingOutboxCount={pendingOutboxCount}
          />
        </div>
      </div>
    );
  }

  const toastOverlay = savedToast && (
    <div
      onClick={dismissToast}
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
        padding: '0 20px',
        textAlign: 'center',
        color: '#FFFFFF',
        cursor: 'pointer',
      }}
    >
      <div
        style={{
          width: 84,
          height: 84,
          borderRadius: '50%',
          background: savedToast.kind === 'error' ? '#DC2626' : '#10B981',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {savedToast.kind === 'error' ? (
          <X size={50} color="#FFFFFF" strokeWidth={2.75} />
        ) : (
          <CheckCircle2 size={50} color="#FFFFFF" />
        )}
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, maxWidth: 540 }}>{savedToast.label}</div>
      <div style={{ fontSize: 13, color: '#CBD5E1' }}>
        {savedToast.kind === 'error'
          ? 'Ketuk layar untuk tutup · otomatis tertutup dalam 5 detik'
          : 'Ketuk layar untuk lanjut'}
      </div>
    </div>
  );

  if (effectiveMode === 'desktop') {
    return (
      <>
        {toastOverlay}
        <DesktopShell
          user={user}
          isLoading={initialLoading}
          apiLive={apiLive}
          hasAccurate={hasAccurate}
          isOnline={isOnline}
          onToggleOnline={() => setIsOnline((v) => !v)}
          units={units}
          warehouses={warehouses}
          issues={issues}
          selectedWarehouseId={selectedWarehouseId}
          onSelectWarehouse={handleSelectWarehouse}
          pendingOutboxCount={pendingOutboxCount}
          waitingApprovalCount={waitingApprovalCount}
          refillPrefill={refillPrefill}
          onSyncNow={handleSyncNow}
          onLogout={handleLogout}
          onSaveIssue={handleSaveIssue}
          onSingleApprove={handleSingleApprove}
          onBulkApprove={handleBulkApprove}
          onSaveCorrection={handleSaveCorrection}
          onRejectIssue={handleRejectIssue}
          onCancelIssue={handleCancelIssue}
          onRetryAccurate={handleRetryAccurate}
          onRefillFromDetail={handleRefillFromDetail}
          onUnitsChanged={persistUnits}
          onWarehousesChanged={persistWarehouses}
          onRefreshLive={refreshLiveData}
          onNotify={showToast}
          onSetModePreference={setModePreference}
        />
      </>
    );
  }

  return (
    <div className="app-shell">
      {isDesktopViewport && (
        <button
          type="button"
          onClick={() => setModePreference('desktop')}
          style={{
            border: 'none',
            background: 'var(--fma-steel)',
            color: '#FFFFFF',
            fontSize: 12,
            fontWeight: 700,
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            cursor: 'pointer',
          }}
        >
          <Monitor size={14} /> Kembali ke Mode Desktop
        </button>
      )}
      {/* Overlay centang Tersimpan 1,5 detik (ketuk untuk lewati) */}
      {toastOverlay}

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {initialLoading && warehouses.length === 0 ? (
          <div style={{ padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="fma-skeleton" style={{ height: 56, width: '100%' }} />
            <div className="fma-skeleton" style={{ height: 34, width: '65%' }} />
            {[1, 2, 3].map((k) => (
              <div key={k} className="fma-skeleton" style={{ height: 78, width: '100%' }} />
            ))}
          </div>
        ) : reviewIssue ? (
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
        ) : activeTab === 'receive' && isSupervisorFuel ? (
          <K4bReceivePo
            apiLive={apiLive}
            isAdmin={user.role === 'admin'}
            warehouses={warehouses}
            onRefreshLive={refreshLiveData}
            onNotify={showToast}
            compact
          />
        ) : activeTab === 'riwayat' ? (
          <L5Riwayat
            issues={issues}
            isOnline={isOnline}
            onSyncNow={handleSyncNow}
            onSelectIssue={(id) => setDetailIssueId(id)}
          />
        ) : activeTab === 'admin' && user.role === 'admin' ? (
          <L11Admin
            apiLive={apiLive}
            units={units}
            warehouses={warehouses}
            onUnitsChanged={persistUnits}
            onWarehousesChanged={persistWarehouses}
            onNotify={showToast}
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
            user.role === 'admin'
              ? 'repeat(6, 1fr)'
              : isSupervisorFuel && canFillFuel
                ? 'repeat(6, 1fr)'
                : isSupervisorFuel
                  ? 'repeat(5, 1fr)'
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

        {isSupervisorFuel && (
          <button
            type="button"
            className={`bottom-nav-btn ${activeTab === 'receive' && !detailIssue && !reviewIssue ? 'active' : ''}`}
            onClick={() => navigateTab('receive')}
          >
            <PackageCheck size={20} />
            <span>Receive</span>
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

        {user.role === 'admin' && (
          <button
            type="button"
            className={`bottom-nav-btn ${activeTab === 'admin' && !detailIssue && !reviewIssue ? 'active' : ''}`}
            onClick={() => navigateTab('admin')}
          >
            <Settings size={20} />
            <span>Admin</span>
          </button>
        )}
      </nav>
    </div>
  );
}
