import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, Edit3, RefreshCw, Search } from 'lucide-react';
import { STATUS_LABELS } from '../domain/approval';
import { formatDesimalId, formatRibuan } from '../domain/kalkulasi';
import type { IssueStatus, OutboxIssue } from '../types/fma';

interface L5RiwayatProps {
  issues: OutboxIssue[];
  isOnline: boolean;
  onSyncNow: () => void;
  onSelectIssue: (issueId: string) => void;
}

type StatusFilter = 'semua' | IssueStatus;

const FILTER_ORDER: StatusFilter[] = [
  'semua',
  'belum_terkirim',
  'menunggu',
  'disetujui',
  'masuk_accurate',
  'ditolak',
  'gagal',
  'dibatalkan',
];

function getLocalDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDayHeading(dayKey: string): string {
  if (dayKey === 'unknown') return 'Tanggal tidak diketahui';
  const now = new Date();
  const todayKey = getLocalDayKey(now.toISOString());
  const yesterday = new Date(now.getTime() - 24 * 3600000);
  const yesterdayKey = getLocalDayKey(yesterday.toISOString());
  if (dayKey === todayKey) return 'Hari ini';
  if (dayKey === yesterdayKey) return 'Kemarin';
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function L5Riwayat({ issues, isOnline, onSyncNow, onSelectIssue }: L5RiwayatProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');
  const [searchQuery, setSearchQuery] = useState('');

  const pendingCount = useMemo(
    () => issues.filter((i) => i.status === 'belum_terkirim').length,
    [issues]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      semua: issues.length,
      belum_terkirim: 0,
      menunggu: 0,
      disetujui: 0,
      masuk_accurate: 0,
      ditolak: 0,
      gagal: 0,
      dibatalkan: 0,
    };
    for (const item of issues) {
      counts[item.status] += 1;
    }
    return counts;
  }, [issues]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return issues
      .filter((item) => (statusFilter === 'semua' ? true : item.status === statusFilter))
      .filter((item) => {
        if (!q) return true;
        return (
          item.unitCode.toLowerCase().includes(q) ||
          item.createdByName.toLowerCase().includes(q) ||
          item.warehouseCode.toLowerCase().includes(q) ||
          (item.code ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Date.parse(b.filledAt) - Date.parse(a.filledAt));
  }, [issues, statusFilter, searchQuery]);

  const groupedDays = useMemo(() => {
    const groups = new Map<string, { dayKey: string; totalLiter: number; items: OutboxIssue[] }>();
    for (const item of filteredIssues) {
      const key = getLocalDayKey(item.filledAt);
      const existing = groups.get(key) ?? { dayKey: key, totalLiter: 0, items: [] };
      existing.items.push(item);
      if (item.status !== 'ditolak' && item.status !== 'dibatalkan') {
        existing.totalLiter += item.liter;
      }
      groups.set(key, existing);
    }
    return Array.from(groups.values());
  }, [filteredIssues]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 12px 24px', flex: 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>Riwayat Pengisian (L5)</div>
        <span style={{ fontSize: 12, color: 'var(--fma-steel-muted)', fontWeight: 700 }}>
          {filteredIssues.length} dari {issues.length} transaksi
        </span>
      </div>

      {pendingCount > 0 && (
        <div
          className="card"
          style={{
            background: '#FEF3C7',
            borderColor: 'var(--fma-yellow)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: '#92400E' }}>
            {pendingCount} data di HP ({isOnline ? 'siap kirim' : 'menunggu sinyal'}).
          </div>
          {isOnline && (
            <button
              type="button"
              onClick={onSyncNow}
              className="btn btn-dark btn-sm"
            >
              <RefreshCw size={14} />
              Kirim
            </button>
          )}
        </div>
      )}

      {/* Pencarian cepat */}
      <div style={{ position: 'relative' }}>
        <Search
          size={16}
          style={{ position: 'absolute', left: 12, top: 14, color: 'var(--fma-steel-muted)' }}
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari unit, pengisi, atau gudang..."
          style={{
            width: '100%',
            minHeight: 44,
            borderRadius: 10,
            border: '1px solid var(--fma-border)',
            background: '#FFFFFF',
            padding: '0 12px 0 36px',
            fontSize: 14,
            fontWeight: 600,
          }}
        />
      </div>

      {/* Filter status geser samping */}
      <div className="filter-strip" aria-label="Filter status pengisian">
        {FILTER_ORDER.map((key) => {
          const active = statusFilter === key;
          const label = key === 'semua' ? 'Semua' : STATUS_LABELS[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`filter-pill ${active ? 'active' : ''}`}
            >
              <span>{label}</span>
              <span
                className="font-num"
                style={{
                  background: active ? 'rgba(255,255,255,0.2)' : 'var(--fma-concrete)',
                  padding: '1px 7px',
                  borderRadius: 999,
                  fontSize: 12,
                }}
              >
                {statusCounts[key]}
              </span>
            </button>
          );
        })}
      </div>

      {groupedDays.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 28, color: 'var(--fma-steel-muted)' }}>
          Tidak ada transaksi yang cocok dengan filter saat ini.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {groupedDays.map((group) => (
            <section key={group.dayKey} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0 2px',
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--fma-steel)' }}>
                  {formatDayHeading(group.dayKey)}
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
                  {group.items.length} isian · {formatRibuan(group.totalLiter)} L
                </span>
              </div>

              {group.items.map((item) => {
                const isCorrected = item.originalLiter !== undefined || item.originalHm !== undefined;
                const timeStr = new Date(item.filledAt).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectIssue(item.id)}
                    className="card"
                    style={{
                      textAlign: 'left',
                      width: '100%',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          className="font-plate"
                          style={{ fontSize: 16, background: 'var(--fma-yellow)', color: '#FFFFFF', padding: '2px 8px', borderRadius: 6 }}
                        >
                          {item.unitCode}
                        </span>
                        <span className="font-num" style={{ fontSize: 20, fontWeight: 800 }}>
                          {formatRibuan(item.liter)} L
                        </span>
                        <span className="font-num" style={{ fontSize: 14, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>
                          HM {formatRibuan(item.hm)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span className={`status-badge status-${item.status}`}>
                          {STATUS_LABELS[item.status]}
                        </span>
                        <ChevronRight size={16} color="var(--fma-steel-muted)" />
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--fma-steel-muted)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        {timeStr} · <strong>{item.createdByName}</strong> · {item.warehouseCode}
                      </span>
                      <span>
                        {item.lPerJam !== null ? `${formatDesimalId(item.lPerJam)} L/jam` : 'HM tidak naik'}
                      </span>
                    </div>

                    {(item.warnings.length > 0 || isCorrected || item.accurateRefNo || item.syncError) && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {item.warnings.length > 0 && (
                          <span className="status-badge status-peringatan" style={{ borderRadius: 8 }}>
                            <AlertTriangle size={12} />
                            {item.warnings.length} peringatan
                          </span>
                        )}
                        {isCorrected && (
                          <span className="status-badge status-menunggu" style={{ borderRadius: 8 }}>
                            <Edit3 size={12} />
                            Dikoreksi
                          </span>
                        )}
                        {item.accurateRefNo && (
                          <span className="status-badge status-masuk_accurate" style={{ borderRadius: 8 }}>
                            {item.accurateRefNo}
                          </span>
                        )}
                        {item.status === 'gagal' && item.syncError && (
                          <span className="status-badge status-gagal" style={{ borderRadius: 8 }}>
                            {item.syncError}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
