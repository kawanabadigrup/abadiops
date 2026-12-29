import { useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  Database,
  Fuel,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  PackageCheck,
  Settings,
  Smartphone,
  Truck,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AppLogo } from '../components/AppLogo';
import { isSupervisorFuelRole } from '../domain/approval';
import type { UiModePreference } from '../hooks/useDeviceMode';
import { L2IsiBbm } from '../screens/L2IsiBbm';
import { L3Konfirmasi } from '../screens/L3Konfirmasi';
import { L5Riwayat } from '../screens/L5Riwayat';
import { L6Detail } from '../screens/L6Detail';
import { L7Monitor } from '../screens/L7Monitor';
import { L10PeriksaKoreksi } from '../screens/L10PeriksaKoreksi';
import type {
  FuelIssueDraft,
  FuelWarehouse,
  HeavyUnit,
  OutboxIssue,
  RefillPrefill,
  UserProfile,
} from '../types/fma';
import { K1Dasbor } from './K1Dasbor';
import { K2LaporanUnit } from './K2LaporanUnit';
import { K3Transaksi } from './K3Transaksi';
import { K4StokRi } from './K4StokRi';
import { K4bReceivePo } from './K4bReceivePo';
import { K5MasterUnit } from './K5MasterUnit';
import { K6Gudang } from './K6Gudang';
import { K7Pengguna } from './K7Pengguna';
import { K8PengaturanAccurate } from './K8PengaturanAccurate';

type DesktopPage =
  | 'k1'
  | 'k2'
  | 'k3'
  | 'k4'
  | 'k4po'
  | 'k5'
  | 'k6'
  | 'k7'
  | 'k8'
  | 'isi'
  | 'riwayat'
  | 'monitor';

interface DesktopShellProps {
  user: UserProfile;
  isLoading?: boolean;
  apiLive: boolean;
  hasAccurate: boolean;
  isOnline: boolean;
  onToggleOnline: () => void;
  units: HeavyUnit[];
  warehouses: FuelWarehouse[];
  issues: OutboxIssue[];
  selectedWarehouseId: string;
  onSelectWarehouse: (id: string) => void;
  pendingOutboxCount: number;
  waitingApprovalCount: number;
  refillPrefill: RefillPrefill | null;
  onSyncNow: () => void;
  onLogout: () => void;
  onSaveIssue: (issue: OutboxIssue) => Promise<void> | void;
  onSingleApprove: (issueId: string) => Promise<void> | void;
  onBulkApprove: (issueIds: string[]) => Promise<void> | void;
  onSaveCorrection: (
    issueId: string,
    params: {
      warehouseId: string;
      liter: number;
      hm: number;
      notes: string;
      reason: string;
      approveAfter: boolean;
    }
  ) => Promise<void> | void;
  onRejectIssue: (issueId: string, reason: string) => Promise<void> | void;
  onCancelIssue: (issueId: string, reason: string) => Promise<void> | void;
  onRetryAccurate: (issueId: string) => Promise<void> | void;
  onRefillFromDetail: (issue: OutboxIssue) => void;
  onUnitsChanged: (next: HeavyUnit[]) => void;
  onWarehousesChanged: (next: FuelWarehouse[]) => void;
  onRefreshLive?: () => Promise<unknown> | void;
  onNotify: (message: string) => void;
  onSetModePreference: (pref: UiModePreference) => void;
}

const ROLE_DISPLAY: Record<UserProfile['role'], string> = {
  fuelman: 'Fuelman',
  pengawas_produksi: 'Pengawas Produksi',
  pengawas_hrga: 'Pengawas HRGA',
  pengawas_fuel: 'Pengawas Fuel (L1)',
  admin: 'Admin (L2)',
};

export function DesktopShell(props: DesktopShellProps) {
  const { user, apiLive, hasAccurate, isOnline, onToggleOnline, units, warehouses, issues } = props;
  const isSupervisorFuel = isSupervisorFuelRole(user.role);
  const isAdmin = user.role === 'admin';
  const canFillFuel = user.role !== 'pengawas_fuel' && user.role !== 'admin';

  const [page, setPage] = useState<DesktopPage>(isSupervisorFuel ? 'k1' : 'isi');
  const [detailIssueId, setDetailIssueId] = useState<string | null>(null);
  const [reviewIssueId, setReviewIssueId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FuelIssueDraft | null>(null);
  const [confirming, setConfirming] = useState(false);

  const detailIssue = detailIssueId ? issues.find((i) => i.id === detailIssueId) ?? null : null;
  const reviewIssue = reviewIssueId ? issues.find((i) => i.id === reviewIssueId) ?? null : null;

  const navItems: Array<{ id: DesktopPage; label: string; icon: React.ReactNode; badge?: number; group?: string }> =
    isSupervisorFuel
      ? [
          { id: 'k1', label: 'K1 · Dasbor', icon: <LayoutDashboard size={17} />, group: 'OPERASIONAL' },
          { id: 'k2', label: 'K2 · Laporan Unit', icon: <BarChart3 size={17} />, group: 'OPERASIONAL' },
          {
            id: 'k3',
            label: 'K3 · Transaksi',
            icon: <ClipboardList size={17} />,
            badge: props.waitingApprovalCount,
            group: 'OPERASIONAL',
          },
          { id: 'k4', label: 'K4 · Stok & RI', icon: <Package size={17} />, group: 'OPERASIONAL' },
          { id: 'k4po', label: 'PO & Receive', icon: <PackageCheck size={17} />, group: 'OPERASIONAL' },
          ...(isAdmin
            ? [
                { id: 'k5' as DesktopPage, label: 'K5 · Master Unit', icon: <Truck size={17} />, group: 'MASTER & SISTEM' },
                { id: 'k6' as DesktopPage, label: 'K6 · Gudang BBM', icon: <Database size={17} />, group: 'MASTER & SISTEM' },
                { id: 'k7' as DesktopPage, label: 'K7 · Pengguna', icon: <Users size={17} />, group: 'MASTER & SISTEM' },
                { id: 'k8' as DesktopPage, label: 'K8 · Accurate', icon: <Settings size={17} />, group: 'MASTER & SISTEM' },
              ]
            : []),
        ]
      : [
          { id: 'isi', label: 'Isi BBM', icon: <Fuel size={17} />, group: 'LAPANGAN' },
          { id: 'riwayat', label: 'Riwayat', icon: <History size={17} />, group: 'LAPANGAN' },
          { id: 'monitor', label: 'Monitor BBM', icon: <BarChart3 size={17} />, group: 'LAPANGAN' },
        ];

  let lastGroup = '';

  return (
    <div className="desktop-shell">
      {/* Sidebar Kiri */}
      <aside className="desktop-sidebar">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '2px 4px' }}>
            <AppLogo size={40} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 900, letterSpacing: '0.01em', lineHeight: 1.2 }}>
                Logistic Management App
              </div>
              <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600, marginTop: 2 }}>Site BUPR · Desktop</div>
            </div>
          </div>

          {/* Menu */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {navItems.map((item) => {
              const showGroup = item.group && item.group !== lastGroup;
              if (item.group) lastGroup = item.group;
              return (
                <div key={item.id}>
                  {showGroup && (
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: '#64748B',
                        letterSpacing: '0.08em',
                        padding: '10px 10px 4px',
                      }}
                    >
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    className={`desktop-nav-item ${page === item.id ? 'active' : ''}`}
                    onClick={() => setPage(item.id)}
                  >
                    {item.icon}
                    <span style={{ flex: 1 }}>{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        style={{
                          background: '#DC2626',
                          color: '#FFFFFF',
                          fontSize: 10,
                          fontWeight: 800,
                          borderRadius: 999,
                          padding: '2px 7px',
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Footer Sidebar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid rgba(255,255,255,0.12)', paddingTop: 12 }}>
          <div style={{ padding: '0 4px' }}>
            <div style={{ fontSize: 13, fontWeight: 800 }}>{user.name}</div>
            <div style={{ fontSize: 11, color: '#94A3B8' }}>{ROLE_DISPLAY[user.role]}</div>
          </div>
          <button
            type="button"
            className="desktop-nav-item"
            onClick={onToggleOnline}
            style={{ background: 'rgba(255,255,255,0.06)' }}
          >
            {isOnline ? <Wifi size={16} color="#34D399" /> : <WifiOff size={16} color="#F87171" />}
            <span>{isOnline ? 'Status: Online' : 'Status: Offline'}</span>
          </button>
          <button
            type="button"
            className="desktop-nav-item"
            onClick={() => props.onSetModePreference('mobile')}
            style={{ background: 'rgba(255,255,255,0.06)' }}
          >
            <Smartphone size={16} />
            <span>Pindah ke Mode HP</span>
          </button>
          <button
            type="button"
            className="desktop-nav-item"
            onClick={props.onLogout}
            style={{ color: '#FCA5A5' }}
          >
            <LogOut size={16} />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Konten Utama */}
      <main className="desktop-main">
        {props.isLoading && warehouses.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="fma-skeleton" style={{ height: 34, width: 260 }} />
            <div className="desktop-kpi-grid">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="fma-skeleton" style={{ height: 14, width: '50%' }} />
                  <div className="fma-skeleton" style={{ height: 36, width: '70%' }} />
                  <div className="fma-skeleton" style={{ height: 12, width: '40%' }} />
                </div>
              ))}
            </div>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[1, 2, 3, 4].map((r) => (
                <div key={r} className="fma-skeleton" style={{ height: 42, width: '100%' }} />
              ))}
            </div>
          </div>
        ) : null}
        {!(props.isLoading && warehouses.length === 0) && page === 'k1' && isSupervisorFuel && (
          <K1Dasbor
            apiLive={apiLive}
            warehouses={warehouses}
            issues={issues}
            onOpenDetail={(id) => setDetailIssueId(id)}
            onOpenReview={(id) => setReviewIssueId(id)}
            onGoTransaksi={() => setPage('k3')}
          />
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'k2' && isSupervisorFuel && (
          <K2LaporanUnit units={units} warehouses={warehouses} issues={issues} />
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'k3' && isSupervisorFuel && (
          <K3Transaksi
            issues={issues}
            onOpenDetail={(id) => setDetailIssueId(id)}
            onOpenReview={(id) => setReviewIssueId(id)}
            onBulkApprove={props.onBulkApprove}
            onRejectIssue={props.onRejectIssue}
            onRetryAccurate={props.onRetryAccurate}
          />
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'k4' && isSupervisorFuel && (
          <K4StokRi
            apiLive={apiLive}
            isAdmin={isAdmin}
            warehouses={warehouses}
            issues={issues}
            onNotify={props.onNotify}
          />
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'k4po' && isSupervisorFuel && (
          <K4bReceivePo
            apiLive={apiLive}
            isAdmin={isAdmin}
            warehouses={warehouses}
            onRefreshLive={props.onRefreshLive}
            onNotify={props.onNotify}
          />
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'k5' && isAdmin && (
          <K5MasterUnit
            apiLive={apiLive}
            onUnitsChanged={props.onUnitsChanged}
            onNotify={props.onNotify}
          />
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'k6' && isAdmin && (
          <K6Gudang
            apiLive={apiLive}
            onWarehousesChanged={props.onWarehousesChanged}
            onNotify={props.onNotify}
          />
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'k7' && isAdmin && (
          <K7Pengguna apiLive={apiLive} onNotify={props.onNotify} />
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'k8' && isAdmin && (
          <K8PengaturanAccurate
            apiLive={apiLive}
            hasAccurate={hasAccurate}
            onNotify={props.onNotify}
            onDataImported={props.onRefreshLive}
          />
        )}

        {/* Peran lapangan di desktop: bungkus rapi di container terpusat */}
        {!(props.isLoading && warehouses.length === 0) && page === 'isi' && canFillFuel && (
          <div style={{ maxWidth: 560, width: '100%', margin: '0 auto' }}>
            {confirming && draft ? (
              <L3Konfirmasi
                user={user}
                draft={draft}
                isOnline={isOnline}
                nextSeqNum={issues.length + 1}
                onEdit={() => setConfirming(false)}
                onSave={async (savedIssue) => {
                  await props.onSaveIssue(savedIssue);
                  setDraft(null);
                  setConfirming(false);
                }}
              />
            ) : (
              <L2IsiBbm
                user={user}
                warehouses={warehouses}
                units={units}
                selectedWarehouseId={props.selectedWarehouseId}
                onSelectWarehouse={props.onSelectWarehouse}
                initialDraft={draft}
                prefill={props.refillPrefill}
                isOnline={isOnline}
                onToggleOnline={onToggleOnline}
                pendingCount={props.pendingOutboxCount}
                onSyncNow={props.onSyncNow}
                onLogout={props.onLogout}
                onProceedConfirm={(nextDraft) => {
                  setDraft(nextDraft);
                  setConfirming(true);
                }}
              />
            )}
          </div>
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'riwayat' && !isSupervisorFuel && (
          <div style={{ maxWidth: 780, width: '100%', margin: '0 auto' }}>
            <L5Riwayat
              issues={issues}
              isOnline={isOnline}
              onSyncNow={props.onSyncNow}
              onSelectIssue={(id) => setDetailIssueId(id)}
            />
          </div>
        )}
        {!(props.isLoading && warehouses.length === 0) && page === 'monitor' && !isSupervisorFuel && (
          <div style={{ maxWidth: 880, width: '100%', margin: '0 auto' }}>
            <L7Monitor
              units={units}
              warehouses={warehouses}
              issues={issues}
              isOnline={isOnline}
              onOpenIssueDetail={(id) => setDetailIssueId(id)}
              onOpenApproval={() => setPage('riwayat')}
            />
          </div>
        )}
      </main>

      {/* Modal Detail (L6) */}
      {detailIssue && !reviewIssue && (
        <div className="desktop-modal-backdrop" onClick={() => setDetailIssueId(null)}>
          <div className="desktop-modal" onClick={(e) => e.stopPropagation()}>
            <L6Detail
              issue={detailIssue}
              user={user}
              isOnline={isOnline}
              onBack={() => setDetailIssueId(null)}
              onSyncNow={props.onSyncNow}
              onOpenReview={(id) => setReviewIssueId(id)}
              onCancelIssue={async (id, reason) => {
                await props.onCancelIssue(id, reason);
                setDetailIssueId(null);
              }}
              onRetryAccurate={props.onRetryAccurate}
              onRefill={(issue) => {
                props.onRefillFromDetail(issue);
                setDetailIssueId(null);
              }}
            />
          </div>
        </div>
      )}

      {/* Modal Periksa & Koreksi (L10) */}
      {reviewIssue && (
        <div className="desktop-modal-backdrop" onClick={() => setReviewIssueId(null)}>
          <div className="desktop-modal" onClick={(e) => e.stopPropagation()}>
            <L10PeriksaKoreksi
              issue={reviewIssue}
              user={user}
              units={units}
              warehouses={warehouses}
              onBack={() => setReviewIssueId(null)}
              onApproveDirect={async (id) => {
                await props.onSingleApprove(id);
                setReviewIssueId(null);
              }}
              onSaveCorrection={async (issueId, params) => {
                await props.onSaveCorrection(issueId, params);
                setReviewIssueId(null);
              }}
              onReject={async (id, reason) => {
                await props.onRejectIssue(id, reason);
                setReviewIssueId(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
