import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, Fuel, RefreshCw } from 'lucide-react';
import { apiGetReceipts, type ApiReceipt } from '../api/fmaApi';
import { buildCsv, downloadCsv } from '../domain/csv';
import { formatRibuan } from '../domain/kalkulasi';
import type { FuelWarehouse, OutboxIssue } from '../types/fma';

interface K1DasborProps {
  apiLive: boolean;
  warehouses: FuelWarehouse[];
  issues: OutboxIssue[];
  onOpenDetail: (issueId: string) => void;
  onOpenReview: (issueId: string) => void;
  onGoTransaksi: () => void;
}

function toLocalDayKey(isoOrDate: string): string {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate.slice(0, 10);
  const wib = new Date(d.getTime() + 7 * 3600 * 1000);
  return wib.toISOString().slice(0, 10);
}

function formatDayShort(dayKey: string): string {
  const parts = dayKey.split('-');
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}/${parts[1]}`;
}

export function K1Dasbor({
  apiLive,
  warehouses,
  issues,
  onOpenDetail,
  onOpenReview,
  onGoTransaksi,
}: K1DasborProps) {
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(7);
  const [receipts, setReceipts] = useState<ApiReceipt[]>([]);
  const [loadingRi, setLoadingRi] = useState(false);

  const loadReceipts = async () => {
    if (!apiLive) return;
    setLoadingRi(true);
    try {
      const rows = await apiGetReceipts();
      setReceipts(rows);
    } catch {
      // tetap tampilkan data transaksi yang sudah ada
    } finally {
      setLoadingRi(false);
    }
  };

  useEffect(() => {
    void loadReceipts();
  }, [apiLive]);

  const todayKey = toLocalDayKey(new Date().toISOString());

  const stats = useMemo(() => {
    const active = issues.filter((i) => i.status !== 'dibatalkan' && i.status !== 'ditolak');
    const keluarHariIni = active
      .filter((i) => toLocalDayKey(i.filledAt) === todayKey)
      .reduce((acc, i) => acc + i.liter, 0);
    const totalStok = warehouses.reduce((acc, w) => acc + w.stock, 0);
    const totalCap = warehouses.reduce((acc, w) => acc + w.capacity, 0);
    const menunggu = issues.filter((i) => i.status === 'menunggu').length;
    const gagal = issues.filter((i) => i.status === 'gagal').length;
    const perhatian = issues
      .filter((i) => i.status === 'gagal' || (i.status === 'menunggu' && i.warnings.length > 0))
      .slice(0, 8);
    return { keluarHariIni, totalStok, totalCap, menunggu, gagal, perhatian };
  }, [issues, warehouses, todayKey]);

  const dailySeries = useMemo(() => {
    const days: string[] = [];
    const nowWib = Date.now() + 7 * 3600 * 1000;
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      const key = new Date(nowWib - i * 86400 * 1000).toISOString().slice(0, 10);
      days.push(key);
    }
    const outMap = new Map<string, number>();
    const inMap = new Map<string, number>();
    for (const issue of issues) {
      if (issue.status === 'dibatalkan' || issue.status === 'ditolak') continue;
      const key = toLocalDayKey(issue.filledAt);
      outMap.set(key, (outMap.get(key) || 0) + issue.liter);
    }
    for (const ri of receipts) {
      if (String(ri.status || '').toLowerCase() === 'deleted') continue;
      const key = String(ri.trans_date || '').slice(0, 10);
      inMap.set(key, (inMap.get(key) || 0) + Number(ri.qty_liter || 0));
    }
    return days.map((day) => ({
      day,
      label: formatDayShort(day),
      keluar: outMap.get(day) || 0,
      masuk: inMap.get(day) || 0,
    }));
  }, [issues, receipts, rangeDays]);

  const maxVal = Math.max(100, ...dailySeries.map((d) => Math.max(d.keluar, d.masuk)));

  const handleExportCsv = () => {
    const csv = buildCsv(
      ['Tanggal', 'Keluar (L)', 'Masuk RI (L)', 'Selisih (L)'],
      dailySeries.map((d) => [d.day, d.keluar, d.masuk, d.masuk - d.keluar])
    );
    downloadCsv(`fma-dasbor-${todayKey}.csv`, csv);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="desktop-header">
        <div>
          <h1 className="desktop-title">Dasbor BBM (K1)</h1>
          <p className="desktop-subtitle">Ringkasan keluar-masuk solar, stok gudang, dan antrean perhatian Site BUPR.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {([7, 14, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={`btn btn-sm ${rangeDays === d ? 'btn-dark' : 'btn-outline'}`}
              onClick={() => setRangeDays(d)}
            >
              {d} Hari
            </button>
          ))}
          <button type="button" className="btn btn-sm btn-outline" onClick={loadReceipts} disabled={loadingRi || !apiLive}>
            <RefreshCw size={15} /> Segarkan
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={handleExportCsv}>
            <Download size={15} /> Ekspor CSV
          </button>
        </div>
      </div>

      {/* 4 KPI */}
      <div className="desktop-kpi-grid">
        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--fma-steel-muted)' }}>KELUAR HARI INI</div>
          <div className="font-num" style={{ fontSize: 34, fontWeight: 800, color: 'var(--fma-out)' }}>
            {formatRibuan(stats.keluarHariIni)} L
          </div>
          <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>Tanggal {formatDayShort(todayKey)}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--fma-steel-muted)' }}>TOTAL STOK BBM</div>
          <div className="font-num" style={{ fontSize: 34, fontWeight: 800, color: 'var(--fma-steel)' }}>
            {formatRibuan(stats.totalStok)} L
          </div>
          <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>
            Dari kapasitas {formatRibuan(stats.totalCap)} L
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--fma-steel-muted)' }}>MENUNGGU APPROVAL</div>
          <div className="font-num" style={{ fontSize: 34, fontWeight: 800, color: stats.menunggu > 0 ? '#B45309' : 'var(--fma-steel)' }}>
            {formatRibuan(stats.menunggu)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>Siap ditinjau di menu Transaksi</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--fma-steel-muted)' }}>GAGAL ACCURATE</div>
          <div className="font-num" style={{ fontSize: 34, fontWeight: 800, color: stats.gagal > 0 ? '#DC2626' : '#059669' }}>
            {formatRibuan(stats.gagal)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>Perlu kirim ulang manual</div>
        </div>
      </div>

      {/* Grafik Keluar vs Masuk + Stok per Gudang */}
      <div className="desktop-two-col">
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: 15, fontWeight: 800 }}>Grafik Keluar vs Masuk ({rangeDays} Hari)</div>
            <div style={{ display: 'flex', gap: 12, fontSize: 12, fontWeight: 700 }}>
              <span style={{ color: 'var(--fma-out)' }}>■ Keluar (IA)</span>
              <span style={{ color: 'var(--fma-in)' }}>■ Masuk (RI)</span>
            </div>
          </div>
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <svg viewBox={`0 0 ${Math.max(420, dailySeries.length * 46)} 190`} style={{ width: '100%', minWidth: 360, height: 190 }}>
              <line x1="0" y1="158" x2="100%" y2="158" stroke="#D5DBD3" strokeWidth="1" />
              {dailySeries.map((item, idx) => {
                const slot = Math.max(420, dailySeries.length * 46) / dailySeries.length;
                const center = idx * slot + slot / 2;
                const outH = Math.round((item.keluar / maxVal) * 135);
                const inH = Math.round((item.masuk / maxVal) * 135);
                return (
                  <g key={item.day}>
                    <rect x={center - 13} y={158 - outH} width="12" height={Math.max(outH, item.keluar > 0 ? 3 : 0)} rx="3" fill="#2F6DB3">
                      <title>{`${item.day} Keluar: ${formatRibuan(item.keluar)} L`}</title>
                    </rect>
                    <rect x={center + 1} y={158 - inH} width="12" height={Math.max(inH, item.masuk > 0 ? 3 : 0)} rx="3" fill="#B57A00">
                      <title>{`${item.day} Masuk RI: ${formatRibuan(item.masuk)} L`}</title>
                    </rect>
                    {(dailySeries.length <= 14 || idx % 2 === 0) && (
                      <text x={center} y="176" textAnchor="middle" fontSize="10" fontWeight="700" fill="#526068">
                        {item.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Fuel size={17} /> Stok per Gudang & Fuel Truck
          </div>
          {warehouses.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--fma-steel-muted)' }}>Belum ada gudang terdaftar.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {warehouses.map((wh) => {
                const pct = wh.capacity > 0 ? Math.min(100, Math.round((wh.stock / wh.capacity) * 100)) : 0;
                const low = pct < 30;
                return (
                  <div key={wh.id} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span style={{ fontWeight: 800 }}>
                        {wh.code} · {wh.name}
                      </span>
                      <span className="font-num" style={{ fontWeight: 800, color: low ? '#C2410C' : 'var(--fma-steel)' }}>
                        {formatRibuan(wh.stock)} / {formatRibuan(wh.capacity)} L ({pct}%)
                      </span>
                    </div>
                    <div style={{ height: 10, borderRadius: 999, background: '#E5E7EB', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: low ? '#EA580C' : '#059669',
                          borderRadius: 999,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Perlu Perhatian */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={17} color="#EA580C" /> Perlu Perhatian ({stats.perhatian.length})
          </div>
          <button type="button" className="btn btn-sm btn-outline" onClick={onGoTransaksi}>
            Lihat Semua Transaksi
          </button>
        </div>
        {stats.perhatian.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--fma-steel-muted)' }}>
            Tidak ada antrean berperingatan atau gagal kirim Accurate saat ini.
          </div>
        ) : (
          <div className="desktop-table-wrap">
            <table className="desktop-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Unit</th>
                  <th>Liter</th>
                  <th>Status</th>
                  <th>Keterangan</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {stats.perhatian.map((item) => (
                  <tr key={item.id}>
                    <td className="font-num" style={{ fontWeight: 800 }}>{item.code || item.id.slice(0, 8)}</td>
                    <td style={{ fontWeight: 700 }}>{item.unitCode}</td>
                    <td className="font-num">{formatRibuan(item.liter)} L</td>
                    <td>
                      <span className={`desktop-status-pill ${item.status === 'gagal' ? 'desktop-pill-err' : 'desktop-pill-warn'}`}>
                        {item.status === 'gagal' ? 'Gagal Accurate' : 'Menunggu (Peringatan)'}
                      </span>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--fma-steel-muted)' }}>
                      {item.status === 'gagal'
                        ? item.syncError || 'Gagal sinkron ke Accurate'
                        : item.warnings.map((w) => w.title).join(', ')}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => (item.status === 'menunggu' ? onOpenReview(item.id) : onOpenDetail(item.id))}
                      >
                        {item.status === 'menunggu' ? 'Periksa' : 'Detail'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
