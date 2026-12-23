import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Fuel } from 'lucide-react';
import { formatDesimalId, formatRibuan } from '../domain/kalkulasi';
import { hitungRingkasanMonitor } from '../domain/monitor';
import type { FuelWarehouse, HeavyUnit, OutboxIssue, UnitGroup } from '../types/fma';

interface L7MonitorProps {
  units: HeavyUnit[];
  warehouses: FuelWarehouse[];
  issues: OutboxIssue[];
  isOnline: boolean;
  onOpenIssueDetail: (issueId: string) => void;
  onOpenApproval: () => void;
}

const GROUPS: Array<'SEMUA' | UnitGroup> = ['SEMUA', 'EXCA', 'DOZER', 'DT', 'SUPPORT'];

export function L7Monitor({
  units,
  warehouses,
  issues,
  isOnline,
  onOpenIssueDetail,
  onOpenApproval,
}: L7MonitorProps) {
  const [groupFilter, setGroupFilter] = useState<'SEMUA' | UnitGroup>('SEMUA');
  const [windowDays, setWindowDays] = useState<7 | 30>(30);
  const [showAllAttention, setShowAllAttention] = useState(false);

  const summary = useMemo(
    () => hitungRingkasanMonitor(units, warehouses, issues, Date.now(), windowDays),
    [units, warehouses, issues, windowDays]
  );

  const visibleUnitStats = useMemo(
    () =>
      groupFilter === 'SEMUA'
        ? summary.unitStats
        : summary.unitStats.filter((s) => s.unit.group === groupFilter),
    [summary.unitStats, groupFilter]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '14px 12px 24px', flex: 1 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>Monitor BBM (L7)</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={`btn btn-sm ${windowDays === d ? 'btn-dark' : 'btn-outline'}`}
              style={{ minHeight: 34, padding: '0 10px', fontSize: 12 }}
              onClick={() => setWindowDays(d)}
            >
              {d} Hari
            </button>
          ))}
          <span className={`status-badge ${isOnline ? 'status-disetujui' : 'status-ditolak'}`}>
            {isOnline ? 'Online' : 'Offline (Cache HP)'}
          </span>
        </div>
      </div>

      {/* 2 KPI Utama */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="card">
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>KELUAR HARI INI</div>
          <div className="font-num" style={{ fontSize: 30, fontWeight: 800, color: 'var(--fma-out)' }}>
            {formatRibuan(summary.keluarHariIni)} L
          </div>
          <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>
            {summary.transaksiHariIni} pengisian aktif
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)' }}>RATA-RATA / HARI</div>
          <div className="font-num" style={{ fontSize: 30, fontWeight: 800, color: 'var(--fma-steel)' }}>
            {formatRibuan(summary.rataRataHarian7Hari)} L
          </div>
          <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>Basis {windowDays} hari terakhir</div>
        </div>
      </div>

      {/* Stok Sumber BBM */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 800 }}>Stok Sumber BBM</div>
        {summary.warehouseStats.map((stat) => {
          const pctInt = Math.max(0, Math.min(100, Math.round(stat.pct * 100)));
          return (
            <div key={stat.warehouse.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="font-plate" style={{ fontSize: 15, background: 'var(--fma-yellow)', color: '#FFFFFF', padding: '2px 8px', borderRadius: 6 }}>
                    {stat.warehouse.code}
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{stat.warehouse.name}</span>
                </div>
                {stat.isLowStock ? (
                  <span className="status-badge status-peringatan">Stok rendah (&lt;30%)</span>
                ) : (
                  <span className="font-num" style={{ fontSize: 16, fontWeight: 800 }}>
                    {pctInt}%
                  </span>
                )}
              </div>

              <div className="progress-track" aria-label={`Stok ${stat.warehouse.code} ${pctInt}%`}>
                <div
                  className={`progress-fill ${stat.isLowStock ? 'low' : ''}`}
                  style={{ width: `${pctInt}%` }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--fma-steel-muted)' }}>
                <span>
                  Sisa <strong style={{ color: 'var(--fma-steel)' }}>{formatRibuan(stat.warehouse.stock)} L</strong> /{' '}
                  {formatRibuan(stat.warehouse.capacity)} L
                </span>
                <span>
                  Hari ini: {formatRibuan(stat.keluarHariIni)} L
                  {stat.estDaysLeft !== null ? ` · Cukup ~${formatDesimalId(stat.estDaysLeft)} hari` : ''}
                </span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Perlu Perhatian */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 13, fontWeight: 800 }}>
            Perlu Perhatian ({summary.attentionItems.length})
          </div>
          {summary.attentionItems.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAllAttention((v) => !v)}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#1D4ED8',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                padding: '2px 4px',
              }}
            >
              {showAllAttention ? 'Ringkas' : `Lihat semua (${summary.attentionItems.length})`}
            </button>
          )}
        </div>
        {summary.attentionItems.length === 0 ? (
          <div className="status-badge status-disetujui" style={{ borderRadius: 12, padding: 12, fontSize: 13 }}>
            <CheckCircle2 size={16} />
            Semua stok dan transaksi dalam batas wajar.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {(showAllAttention ? summary.attentionItems : summary.attentionItems.slice(0, 3)).map((item) => {
              const cls = item.severity === 'danger' ? 'status-ditolak' : 'status-peringatan';
              const clickable = Boolean(item.issueId);
              if (clickable && item.issueId) {
                const targetId = item.issueId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenIssueDetail(targetId)}
                    className={`card ${cls}`}
                    style={{
                      textAlign: 'left',
                      width: '100%',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800 }}>{item.title}</div>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{item.detail}</div>
                      </div>
                    </div>
                    <ChevronRight size={16} style={{ flexShrink: 0 }} />
                  </button>
                );
              }

              return (
                <div
                  key={item.id}
                  className={`card ${cls}`}
                  style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{item.title}</div>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>{item.detail}</div>
                  </div>
                </div>
              );
            })}
            {summary.attentionItems.some((a) => a.kind === 'approval_peringatan') && (
              <button type="button" className="btn btn-outline btn-sm" onClick={onOpenApproval}>
                Buka Antrean Approval
              </button>
            )}
          </div>
        )}
      </section>

      {/* Konsumsi & Estimasi Isi Tangki per Unit */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 800 }}>Konsumsi &amp; Estimasi Isi Tangki Unit ({windowDays} Hari)</div>

        <div className="filter-strip">
          {GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              className={`filter-pill ${groupFilter === g ? 'active' : ''}`}
            >
              {g}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {visibleUnitStats.map((uStat) => (
            <div key={uStat.unit.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="font-plate" style={{ fontSize: 16, background: 'var(--fma-yellow)', color: '#FFFFFF', padding: '2px 8px', borderRadius: 6 }}>
                    {uStat.unit.code}
                  </span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{uStat.unit.kind}</div>
                    <div className="font-num" style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>
                      HM {formatRibuan(uStat.unit.lastHm)} · Kapasitas {formatRibuan(uStat.unit.tankCapacity)} L
                    </div>
                  </div>
                </div>
                {uStat.avgLph !== null ? (
                  <span className={`status-badge ${uStat.isLphAbnormal ? 'status-peringatan' : 'status-disetujui'}`}>
                    {formatDesimalId(uStat.avgLph)} L/jam
                  </span>
                ) : (
                  <span className="status-badge status-belum_terkirim">— L/jam</span>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--fma-steel-muted)' }}>
                <span>
                  {windowDays} hari: <strong>{uStat.fills7Days}x isi</strong> ({formatRibuan(uStat.totalLiter7Days)} L)
                </span>
                <span>
                  Batas wajar: {uStat.unit.minLph}–{uStat.unit.maxLph} L/jam
                </span>
              </div>

              {uStat.hasEnoughData && uStat.estimatedTankLiter !== null && uStat.estimatedTankPct !== null ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Fuel size={13} />
                      Estimasi isi tangki: {formatRibuan(uStat.estimatedTankLiter)} L ({uStat.estimatedTankPct}%)
                    </span>
                    {uStat.isLowTank && <span style={{ color: '#9A3412' }}>Perlu isi</span>}
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${uStat.isLowTank ? 'low' : ''}`}
                      style={{ width: `${uStat.estimatedTankPct}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    background: '#F8FAFC',
                    border: '1px dashed var(--fma-border)',
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: 12,
                    color: 'var(--fma-steel-muted)',
                    fontWeight: 600,
                  }}
                >
                  Belum cukup data ({uStat.fills7Days}/4 isian dalam {windowDays} hari) untuk estimasi isi tangki.
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
