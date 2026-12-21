import { useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Fuel,
  History,
  LogOut,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ROLE_LABELS } from '../data/dummy';
import { STATUS_LABELS } from '../domain/approval';
import { formatRibuan } from '../domain/kalkulasi';
import { hitungRingkasanBeranda } from '../domain/monitor';
import type { FuelWarehouse, OutboxIssue, UserProfile } from '../types/fma';

interface L8BerandaProps {
  user: UserProfile;
  warehouses: FuelWarehouse[];
  issues: OutboxIssue[];
  isOnline: boolean;
  onToggleOnline: () => void;
  onLogout: () => void;
  onNavigateTab: (tab: 'isi' | 'approval' | 'riwayat' | 'monitor') => void;
  onOpenIssueDetail: (issueId: string) => void;
  onOpenReview: (issueId: string) => void;
}

export function L8Beranda({
  user,
  warehouses,
  issues,
  isOnline,
  onToggleOnline,
  onLogout,
  onNavigateTab,
  onOpenIssueDetail,
  onOpenReview,
}: L8BerandaProps) {
  const summary = useMemo(
    () => hitungRingkasanBeranda(warehouses, issues),
    [warehouses, issues]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 12px 24px', flex: 1 }}>
      {/* Header gelap konsisten L2 */}
      <header
        className="card-dark"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 12px' }}
      >
        <div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{user.name}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1' }}>{ROLE_LABELS[user.role]} · Beranda (L8)</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={onToggleOnline}
            className="touch-target"
            style={{
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.2)',
              background: isOnline ? '#065F46' : '#991B1B',
              color: '#FFFFFF',
              padding: '0 10px',
              fontSize: 12,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            {isOnline ? <Wifi size={15} /> : <WifiOff size={15} />}
            {isOnline ? 'Online' : 'Offline'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="touch-target"
            style={{
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'transparent',
              color: '#FFFFFF',
              padding: '0 10px',
              fontSize: 13,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <LogOut size={15} />
            Keluar
          </button>
        </div>
      </header>

      {/* Kartu CTA Utama Antrean Approval */}
      <section
        className="card"
        style={{
          border: '2px solid var(--fma-steel)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
              ANTREAN APPROVAL PENGISIAN
            </div>
            <div className="font-num" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.1 }}>
              {summary.menungguTotal} menunggu
            </div>
          </div>
          <ClipboardCheck size={32} color="var(--fma-steel)" />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <span className="status-badge status-disetujui">
            {summary.menungguBersih} siap setujui massal
          </span>
          <span className="status-badge status-peringatan">
            {summary.menungguPeringatan} berperingatan
          </span>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onNavigateTab('approval')}
          style={{ width: '100%' }}
        >
          Buka Daftar Approval (L9)
        </button>
      </section>

      {/* 3 Metrik Ringkas Hari Ini */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        <div className="card" style={{ padding: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>KELUAR HARI INI</div>
          <div className="font-num" style={{ fontSize: 22, fontWeight: 800, color: 'var(--fma-out)' }}>
            {formatRibuan(summary.keluarHariIni)} L
          </div>
          <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>{summary.transaksiHariIni} isian</div>
        </div>
        <div className="card" style={{ padding: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>ACCURATE</div>
          <div className="font-num" style={{ fontSize: 22, fontWeight: 800, color: '#065F46' }}>
            {summary.masukAccurateHariIni}
          </div>
          <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>masuk hari ini</div>
        </div>
        <div className="card" style={{ padding: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>PERLU AKSI</div>
          <div
            className="font-num"
            style={{
              fontSize: 22,
              fontWeight: 800,
              color: summary.gagalAccurate > 0 ? '#DC2626' : 'var(--fma-steel)',
            }}
          >
            {summary.gagalAccurate + summary.belumTerkirim}
          </div>
          <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>
            {summary.gagalAccurate} gagal · {summary.belumTerkirim} HP
          </div>
        </div>
      </div>

      {/* Ringkasan Stok Gudang */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 13, fontWeight: 800 }}>Stok Sumber BBM</div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => onNavigateTab('monitor')}
          >
            <BarChart3 size={14} />
            Monitor Lengkap
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {summary.warehouseStats.map((st) => {
            const pctInt = Math.max(0, Math.min(100, Math.round(st.pct * 100)));
            return (
              <div key={st.warehouse.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                  <span>
                    {st.warehouse.code} · {st.warehouse.name}
                  </span>
                  <span style={{ color: st.isLowStock ? '#9A3412' : 'var(--fma-steel)' }}>
                    {formatRibuan(st.warehouse.stock)} L ({pctInt}%)
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${st.isLowStock ? 'low' : ''}`}
                    style={{ width: `${pctInt}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Daftar Prioritas */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 800 }}>
          Perlu Perhatian Segera ({summary.priorityIssues.length})
        </div>

        {summary.priorityIssues.length === 0 ? (
          <div className="status-badge status-disetujui" style={{ borderRadius: 12, padding: 12, fontSize: 13 }}>
            <CheckCircle2 size={16} />
            Tidak ada antrean berperingatan atau gagal kirim.
          </div>
        ) : (
          summary.priorityIssues.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() =>
                item.status === 'menunggu' ? onOpenReview(item.id) : onOpenIssueDetail(item.id)
              }
              className="card"
              style={{
                width: '100%',
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="font-plate" style={{ fontSize: 15, background: 'var(--fma-yellow)', padding: '2px 8px', borderRadius: 6 }}>
                    {item.unitCode}
                  </span>
                  <span className="font-num" style={{ fontSize: 18, fontWeight: 800 }}>
                    {formatRibuan(item.liter)} L
                  </span>
                  <span className={`status-badge status-${item.status}`}>
                    {STATUS_LABELS[item.status]}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: '#9A3412', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <AlertTriangle size={13} />
                  {item.status === 'gagal'
                    ? item.syncError || 'Gagal kirim ke Accurate'
                    : item.warnings[0]?.title || 'Perlu pemeriksaan'}
                </div>
              </div>
              <ChevronRight size={18} color="var(--fma-steel-muted)" />
            </button>
          ))
        )}
      </section>

      {/* Pintasan Cepat */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" className="btn btn-outline" onClick={() => onNavigateTab('isi')}>
          <Fuel size={18} />
          Isi BBM
        </button>
        <button type="button" className="btn btn-outline" onClick={() => onNavigateTab('riwayat')}>
          <History size={18} />
          Riwayat
        </button>
      </div>
    </div>
  );
}
