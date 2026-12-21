import { useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import {
  apiAdminCreateWarehouse,
  apiAdminListWarehouses,
  apiAdminListWarehousesRaw,
  apiAdminUpdateWarehouse,
  type ApiAdminWarehouseRaw,
} from '../api/fmaApi';
import { formatRibuan } from '../domain/kalkulasi';
import type { FuelWarehouse } from '../types/fma';

interface K6GudangProps {
  apiLive: boolean;
  onWarehousesChanged: (next: FuelWarehouse[]) => void;
  onNotify: (message: string) => void;
}

export function K6Gudang({ apiLive, onWarehousesChanged, onNotify }: K6GudangProps) {
  const [rows, setRows] = useState<ApiAdminWarehouseRaw[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'tangki_utama' | 'fuel_truck'>('fuel_truck');
  const [accWh, setAccWh] = useState('');
  const [capacity, setCapacity] = useState('5000');
  const [openingBalance, setOpeningBalance] = useState('0');

  const loadWarehouses = async () => {
    if (!apiLive) return;
    setLoading(true);
    try {
      const raw = await apiAdminListWarehousesRaw();
      setRows(raw);
      const mapped = await apiAdminListWarehouses();
      onWarehousesChanged(mapped.filter((_, idx) => raw[idx]?.is_active !== false));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar gudang.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWarehouses();
  }, [apiLive]);

  const resetForm = () => {
    setEditingId(null);
    setCode('');
    setName('');
    setKind('fuel_truck');
    setAccWh('');
    setCapacity('5000');
    setOpeningBalance('0');
  };

  const startEdit = (row: ApiAdminWarehouseRaw) => {
    setEditingId(row.id);
    setCode(row.code);
    setName(row.name);
    setKind(row.kind === 'tangki_utama' ? 'tangki_utama' : 'fuel_truck');
    setAccWh(row.accurate_warehouse || row.name);
    setCapacity(String(row.capacity ?? 0));
    setOpeningBalance(String(row.opening_balance ?? 0));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    setBusy(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        kind,
        accurate_warehouse: (accWh || name).trim(),
        capacity: Number(capacity) || 0,
        opening_balance: Number(openingBalance) || 0,
      };
      if (editingId) {
        await apiAdminUpdateWarehouse(editingId, payload);
        onNotify(`Gudang ${payload.code} diperbarui.`);
      } else {
        await apiAdminCreateWarehouse(payload);
        onNotify(`Gudang ${payload.code} ditambahkan.`);
      }
      resetForm();
      await loadWarehouses();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan gudang.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (row: ApiAdminWarehouseRaw) => {
    setBusy(true);
    try {
      await apiAdminUpdateWarehouse(row.id, { is_active: !(row.is_active !== false) });
      onNotify(`Status gudang ${row.code} diubah.`);
      await loadWarehouses();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status gudang.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="desktop-header">
        <div>
          <h1 className="desktop-title">Gudang & Sumber BBM (K6)</h1>
          <p className="desktop-subtitle">Kelola Tangki Utama, Fuel Truck, nama gudang Accurate, kapasitas, dan saldo awal.</p>
        </div>
        <button type="button" className="btn btn-sm btn-outline" onClick={loadWarehouses} disabled={loading || !apiLive}>
          <RefreshCw size={15} /> Muat Ulang
        </button>
      </div>

      <form className="card" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>
            {editingId ? `Edit Gudang ${code}` : 'Tambah Gudang / Fuel Truck'}
          </div>
          {editingId && (
            <button type="button" className="btn btn-sm btn-outline" onClick={resetForm}>
              Batal Edit
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <div>
            <label className="desktop-field-label">Kode</label>
            <input className="desktop-input" style={{ width: '100%' }} placeholder="FT-01" value={code} onChange={(e) => setCode(e.target.value)} required />
          </div>
          <div>
            <label className="desktop-field-label">Nama Gudang</label>
            <input className="desktop-input" style={{ width: '100%' }} placeholder="Fuel Truck 01" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <label className="desktop-field-label">Jenis</label>
            <select className="desktop-input" style={{ width: '100%' }} value={kind} onChange={(e) => setKind(e.target.value as 'tangki_utama' | 'fuel_truck')}>
              <option value="tangki_utama">Tangki Utama</option>
              <option value="fuel_truck">Fuel Truck</option>
            </select>
          </div>
          <div>
            <label className="desktop-field-label">Nama di Accurate</label>
            <input className="desktop-input" style={{ width: '100%' }} placeholder="Fuel Truck 01" value={accWh} onChange={(e) => setAccWh(e.target.value)} />
          </div>
          <div>
            <label className="desktop-field-label">Kapasitas (L)</label>
            <input type="number" className="desktop-input" style={{ width: '100%' }} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </div>
          <div>
            <label className="desktop-field-label">Saldo Awal (L)</label>
            <input type="number" className="desktop-input" style={{ width: '100%' }} value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} />
          </div>
        </div>
        <div>
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !apiLive}>
            <Plus size={15} /> {editingId ? 'Simpan Perubahan' : 'Tambah Gudang'}
          </button>
        </div>
      </form>

      <div className="desktop-table-wrap">
        <table className="desktop-table">
          <thead>
            <tr>
              <th>Kode</th>
              <th>Nama</th>
              <th>Jenis</th>
              <th>Gudang Accurate</th>
              <th>Kapasitas</th>
              <th>Saldo Awal</th>
              <th>Snapshot Accurate</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--fma-steel-muted)' }}>
                  Belum ada gudang atau sumber BBM.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td style={{ fontWeight: 800 }}>{row.code}</td>
                  <td>{row.name}</td>
                  <td>{row.kind === 'tangki_utama' ? 'Tangki Utama' : 'Fuel Truck'}</td>
                  <td>{row.accurate_warehouse || '-'}</td>
                  <td className="font-num">{formatRibuan(Number(row.capacity ?? 0))} L</td>
                  <td className="font-num">{formatRibuan(Number(row.opening_balance ?? 0))} L</td>
                  <td className="font-num">{formatRibuan(Number(row.accurate_stock_snapshot ?? 0))} L</td>
                  <td>
                    <span className={`desktop-status-pill ${row.is_active !== false ? 'desktop-pill-ok' : 'desktop-pill-muted'}`}>
                      {row.is_active !== false ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-sm btn-outline" onClick={() => startEdit(row)}>
                        Edit
                      </button>
                      <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => handleToggleActive(row)}>
                        {row.is_active !== false ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
