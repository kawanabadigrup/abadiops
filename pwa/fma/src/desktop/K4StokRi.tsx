import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  apiAdminListWarehousesRaw,
  apiGetReceipts,
  apiTriggerSync,
  type ApiAdminWarehouseRaw,
  type ApiReceipt,
} from '../api/fmaApi';
import { formatRibuan } from '../domain/kalkulasi';
import type { FuelWarehouse, OutboxIssue } from '../types/fma';

interface K4StokRiProps {
  apiLive: boolean;
  isAdmin: boolean;
  warehouses: FuelWarehouse[];
  issues: OutboxIssue[];
  onNotify: (message: string) => void;
}

export function K4StokRi({ apiLive, isAdmin, warehouses, issues, onNotify }: K4StokRiProps) {
  const [rawWarehouses, setRawWarehouses] = useState<ApiAdminWarehouseRaw[]>([]);
  const [receipts, setReceipts] = useState<ApiReceipt[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const loadData = async () => {
    if (!apiLive) return;
    setLoading(true);
    try {
      const riPromise = apiGetReceipts();
      const whPromise = isAdmin ? apiAdminListWarehousesRaw() : Promise.resolve([]);
      const [riRows, whRows] = await Promise.all([riPromise, whPromise]);
      setReceipts(riRows);
      setRawWarehouses(whRows);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat stok & Receive Item.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [apiLive, isAdmin]);

  const handlePullRi = async () => {
    setSyncing(true);
    try {
      await apiTriggerSync('ri');
      onNotify('Penarikan Receive Item selesai dijalankan.');
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menarik Receive Item.');
    } finally {
      setSyncing(false);
    }
  };

  const stockRows = useMemo(() => {
    const rawById = new Map(rawWarehouses.map((w) => [w.id, w]));
    return warehouses.map((wh) => {
      const raw = rawById.get(wh.id);
      const accurateStock =
        raw?.accurate_stock_snapshot !== null && raw?.accurate_stock_snapshot !== undefined
          ? Number(raw.accurate_stock_snapshot)
          : wh.stock;
      const selisih = wh.stock - accurateStock;
      const pct = wh.capacity > 0 ? Math.min(100, Math.round((wh.stock / wh.capacity) * 100)) : 0;
      return { wh, accurateStock, selisih, pct };
    });
  }, [warehouses, rawWarehouses]);

  const mutasiHarian = useMemo(() => {
    const map = new Map<string, { masuk: number; keluar: number }>();
    for (const ri of receipts) {
      if (String(ri.status || '').toLowerCase() === 'deleted') continue;
      const day = String(ri.trans_date || '').slice(0, 10);
      const curr = map.get(day) || { masuk: 0, keluar: 0 };
      curr.masuk += Number(ri.qty_liter || 0);
      map.set(day, curr);
    }
    for (const issue of issues) {
      if (issue.status === 'dibatalkan' || issue.status === 'ditolak') continue;
      const day = issue.filledAt.slice(0, 10);
      const curr = map.get(day) || { masuk: 0, keluar: 0 };
      curr.keluar += issue.liter;
      map.set(day, curr);
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 30)
      .map(([day, val]) => ({ day, ...val, net: val.masuk - val.keluar }));
  }, [receipts, issues]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="desktop-header">
        <div>
          <h1 className="desktop-title">Stok & Receive Item (K4)</h1>
          <p className="desktop-subtitle">Perbandingan stok FMA vs snapshot Accurate, riwayat Receive Item (RI), dan mutasi harian.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadData} disabled={loading || !apiLive}>
            <RefreshCw size={15} /> Muat Ulang
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={handlePullRi} disabled={syncing || !apiLive}>
            <RefreshCw size={15} /> {syncing ? 'Menarik...' : 'Tarik RI Sekarang'}
          </button>
        </div>
      </div>

      {/* Stok FMA vs Accurate */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>Perbandingan Stok per Gudang</div>
        <div className="desktop-table-wrap">
          <table className="desktop-table">
            <thead>
              <tr>
                <th>Kode</th>
                <th>Nama Gudang</th>
                <th>Jenis</th>
                <th>Stok FMA</th>
                <th>Snapshot Accurate</th>
                <th>Selisih</th>
                <th>Kapasitas</th>
              </tr>
            </thead>
            <tbody>
              {stockRows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--fma-steel-muted)' }}>
                    Belum ada data gudang.
                  </td>
                </tr>
              ) : (
                stockRows.map(({ wh, accurateStock, selisih, pct }) => (
                  <tr key={wh.id}>
                    <td style={{ fontWeight: 800 }}>{wh.code}</td>
                    <td>{wh.name}</td>
                    <td>{wh.kind === 'tangki_utama' ? 'Tangki Utama' : 'Fuel Truck'}</td>
                    <td className="font-num" style={{ fontWeight: 800 }}>{formatRibuan(wh.stock)} L</td>
                    <td className="font-num">{formatRibuan(accurateStock)} L</td>
                    <td className="font-num" style={{ fontWeight: 800, color: selisih !== 0 ? '#C2410C' : '#059669' }}>
                      {selisih > 0 ? `+${formatRibuan(selisih)}` : formatRibuan(selisih)} L
                    </td>
                    <td className="font-num">
                      <span className={`desktop-status-pill ${pct < 30 ? 'desktop-pill-warn' : 'desktop-pill-ok'}`}>
                        {pct}% ({formatRibuan(wh.capacity)} L)
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Receive Item */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>Receive Item (RI) Terbaru ({receipts.length})</div>
        <div className="desktop-table-wrap">
          <table className="desktop-table">
            <thead>
              <tr>
                <th>No. RI</th>
                <th>Tanggal</th>
                <th>Gudang Accurate</th>
                <th>Kode Barang</th>
                <th>Liter Masuk</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {receipts.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--fma-steel-muted)' }}>
                    Belum ada data Receive Item yang masuk dari Accurate.
                  </td>
                </tr>
              ) : (
                receipts.map((ri) => (
                  <tr key={ri.id}>
                    <td className="font-num" style={{ fontWeight: 800 }}>{ri.ri_no}</td>
                    <td>{String(ri.trans_date || '').slice(0, 10)}</td>
                    <td>{ri.warehouse_name || '-'}</td>
                    <td className="font-num">{ri.item_no}</td>
                    <td className="font-num" style={{ fontWeight: 800, color: 'var(--fma-in)' }}>
                      +{formatRibuan(Number(ri.qty_liter || 0))} L
                    </td>
                    <td>
                      <span className="desktop-status-pill desktop-pill-ok">{ri.status}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mutasi Harian */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>Mutasi Harian (Masuk RI vs Keluar IA)</div>
        <div className="desktop-table-wrap">
          <table className="desktop-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Masuk (RI)</th>
                <th>Keluar (IA)</th>
                <th>Selisih Bersih</th>
              </tr>
            </thead>
            <tbody>
              {mutasiHarian.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: 20, color: 'var(--fma-steel-muted)' }}>
                    Belum ada mutasi harian.
                  </td>
                </tr>
              ) : (
                mutasiHarian.map((row) => (
                  <tr key={row.day}>
                    <td style={{ fontWeight: 700 }}>{row.day}</td>
                    <td className="font-num" style={{ color: 'var(--fma-in)', fontWeight: 800 }}>
                      +{formatRibuan(row.masuk)} L
                    </td>
                    <td className="font-num" style={{ color: 'var(--fma-out)', fontWeight: 800 }}>
                      -{formatRibuan(row.keluar)} L
                    </td>
                    <td className="font-num" style={{ fontWeight: 800, color: row.net < 0 ? '#DC2626' : '#059669' }}>
                      {row.net > 0 ? `+${formatRibuan(row.net)}` : formatRibuan(row.net)} L
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
