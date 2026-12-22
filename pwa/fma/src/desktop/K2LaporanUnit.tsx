import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { buildCsv, downloadCsv } from '../domain/csv';
import { formatDesimalId, formatRibuan } from '../domain/kalkulasi';
import { hitungRingkasanMonitor } from '../domain/monitor';
import type { FuelWarehouse, HeavyUnit, OutboxIssue, UnitGroup } from '../types/fma';

interface K2LaporanUnitProps {
  units: HeavyUnit[];
  warehouses: FuelWarehouse[];
  issues: OutboxIssue[];
}

const GROUPS: Array<'SEMUA' | UnitGroup> = ['SEMUA', 'EXCA', 'DOZER', 'DT', 'SUPPORT'];

export function K2LaporanUnit({ units, warehouses, issues }: K2LaporanUnitProps) {
  const [groupFilter, setGroupFilter] = useState<'SEMUA' | UnitGroup>('SEMUA');
  const [search, setSearch] = useState('');
  const [windowDays, setWindowDays] = useState<7 | 30>(30);
  const [hoveredUnitId, setHoveredUnitId] = useState<string | null>(null);

  const summary = useMemo(
    () => hitungRingkasanMonitor(units, warehouses, issues, Date.now(), windowDays),
    [units, warehouses, issues, windowDays]
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.unitStats
      .filter((s) => groupFilter === 'SEMUA' || s.unit.group === groupFilter)
      .filter((s) => !q || s.unit.code.toLowerCase().includes(q) || s.unit.kind.toLowerCase().includes(q))
      .map((s) => {
        const unitIssues = issues.filter(
          (i) => i.unitId === s.unit.id && i.status !== 'dibatalkan' && i.status !== 'ditolak'
        );
        const totalLiter = unitIssues.reduce((acc, i) => acc + i.liter, 0);
        const lastHm = unitIssues.reduce((max, i) => Math.max(max, i.hm), s.unit.lastHm);
        return {
          ...s,
          fillCount: unitIssues.length,
          totalLiter,
          lastHm,
        };
      });
  }, [summary.unitStats, groupFilter, search, issues]);

  const maxLph = Math.max(10, ...rows.map((r) => Math.max(r.avgLph ?? 0, r.unit.maxLph)));

  const handleExportCsv = () => {
    const csv = buildCsv(
      ['Kode Unit', 'Jenis', 'Kelompok', 'Jumlah Isi', 'Total Liter', 'HM Terakhir', 'Rata-rata L/jam', 'Batas Normal Min', 'Batas Normal Max', 'Est. Sisa Tangki (%)'],
      rows.map((r) => [
        r.unit.code,
        r.unit.kind,
        r.unit.group,
        r.fillCount,
        r.totalLiter,
        r.lastHm,
        r.avgLph !== null ? formatDesimalId(r.avgLph) : '-',
        r.unit.minLph,
        r.unit.maxLph,
        r.estimatedTankPct !== null ? Math.round(r.estimatedTankPct) : '-',
      ])
    );
    downloadCsv(`fma-laporan-unit-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="desktop-header">
        <div>
          <h1 className="desktop-title">Laporan Konsumsi per Unit (K2)</h1>
          <p className="desktop-subtitle">Rekap liter, HM terakhir, rata-rata L/jam, dan estimasi sisa tangki seluruh unit.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={`btn btn-sm ${windowDays === d ? 'btn-dark' : 'btn-outline'}`}
              onClick={() => setWindowDays(d)}
            >
              {d} Hari
            </button>
          ))}
          <button type="button" className="btn btn-sm btn-primary" onClick={handleExportCsv}>
            <Download size={15} /> Ekspor CSV
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="card" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          type="text"
          className="desktop-input"
          placeholder="Cari kode atau jenis unit..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ minWidth: 220 }}
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              className={`btn btn-sm ${groupFilter === g ? 'btn-dark' : 'btn-outline'}`}
              onClick={() => setGroupFilter(g)}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Grafik batang horizontal L/jam */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>Perbandingan Rata-rata L/jam</div>
        {rows.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--fma-steel-muted)' }}>Tidak ada unit yang cocok dengan filter.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {rows.slice(0, 15).map((r) => {
              const val = r.avgLph ?? 0;
              const pct = Math.min(100, Math.round((val / maxLph) * 100));
              const outOfRange = r.avgLph !== null && (r.avgLph < r.unit.minLph || (r.unit.maxLph > 0 && r.avgLph > r.unit.maxLph));
              const isHovered = hoveredUnitId === r.unit.id;
              return (
                <div
                  key={r.unit.id}
                  className="desktop-hover-row"
                  onMouseEnter={() => setHoveredUnitId(r.unit.id)}
                  onMouseLeave={() => setHoveredUnitId(null)}
                  style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 140px', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontWeight: 800, fontSize: 13 }}>{r.unit.code}</span>
                    <div style={{ height: 12, background: '#E5E7EB', borderRadius: 999, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: 999,
                          background: outOfRange ? '#DC2626' : isHovered ? '#1F5696' : '#2F6DB3',
                          transition: 'width 240ms ease, background-color 140ms ease',
                        }}
                      />
                    </div>
                    <span className="font-num" style={{ fontSize: 13, fontWeight: 800, textAlign: 'right', color: outOfRange ? '#DC2626' : 'var(--fma-steel)' }}>
                      {r.avgLph !== null ? `${formatDesimalId(r.avgLph)} L/j` : '-'} ({r.unit.minLph}-{r.unit.maxLph})
                    </span>
                  </div>
                  {isHovered && (
                    <div style={{ fontSize: 11.5, color: 'var(--fma-steel-muted)', paddingLeft: 120, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                      <span>Total: <strong style={{ color: 'var(--fma-steel)' }}>{formatRibuan(r.totalLiter)} L</strong></span>
                      <span>Pengisian: <strong style={{ color: 'var(--fma-steel)' }}>{formatRibuan(r.fillCount)}x</strong></span>
                      <span>HM Terakhir: <strong style={{ color: 'var(--fma-steel)' }}>{formatRibuan(r.lastHm)}</strong></span>
                      <span>Jenis: <strong style={{ color: 'var(--fma-steel)' }}>{r.unit.kind}</strong></span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tabel Rekap */}
      <div className="desktop-table-wrap">
        <table className="desktop-table">
          <thead>
            <tr>
              <th>Kode</th>
              <th>Jenis</th>
              <th>Kelompok</th>
              <th>Jumlah Isi</th>
              <th>Total Liter</th>
              <th>HM Terakhir</th>
              <th>Rata-rata L/jam</th>
              <th>Batas Normal</th>
              <th>Est. Sisa Tangki</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--fma-steel-muted)' }}>
                  Belum ada data unit.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const outOfRange = r.avgLph !== null && (r.avgLph < r.unit.minLph || (r.unit.maxLph > 0 && r.avgLph > r.unit.maxLph));
                return (
                  <tr key={r.unit.id}>
                    <td style={{ fontWeight: 800 }}>{r.unit.code}</td>
                    <td>{r.unit.kind}</td>
                    <td>
                      <span className="desktop-status-pill desktop-pill-muted">{r.unit.group}</span>
                    </td>
                    <td className="font-num">{formatRibuan(r.fillCount)}</td>
                    <td className="font-num" style={{ fontWeight: 800 }}>{formatRibuan(r.totalLiter)} L</td>
                    <td className="font-num">{formatRibuan(r.lastHm)}</td>
                    <td className="font-num" style={{ fontWeight: 800, color: outOfRange ? '#DC2626' : 'var(--fma-steel)' }}>
                      {r.avgLph !== null ? `${formatDesimalId(r.avgLph)} L/jam` : '-'}
                    </td>
                    <td className="font-num" style={{ color: 'var(--fma-steel-muted)' }}>
                      {r.unit.minLph}–{r.unit.maxLph}
                    </td>
                    <td className="font-num">
                      {r.estimatedTankPct !== null ? (
                        <span className={`desktop-status-pill ${r.estimatedTankPct < 30 ? 'desktop-pill-warn' : 'desktop-pill-ok'}`}>
                          {Math.round(r.estimatedTankPct)}%
                        </span>
                      ) : (
                        <span style={{ color: 'var(--fma-steel-muted)' }}>-</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
