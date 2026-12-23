import { useEffect, useState, type FormEvent } from 'react';
import { Fuel, Settings, Truck, Users } from 'lucide-react';
import {
  apiAdminCreateUnit,
  apiAdminCreateUser,
  apiAdminCreateWarehouse,
  apiAdminGetSettings,
  apiAdminListUsers,
  apiAdminUpdateSettings,
  type ApiProfile,
  type ApiSettings,
} from '../api/fmaApi';
import { DUMMY_USERS, ROLE_LABELS } from '../data/dummy';
import type { FmaRole, FuelWarehouse, HeavyUnit, UnitGroup } from '../types/fma';

type AdminTab = 'unit' | 'gudang' | 'user' | 'pengaturan';

interface L11AdminProps {
  apiLive: boolean;
  units: HeavyUnit[];
  warehouses: FuelWarehouse[];
  onUnitsChanged: (next: HeavyUnit[]) => Promise<void>;
  onWarehousesChanged: (next: FuelWarehouse[]) => Promise<void>;
  onNotify: (msg: string) => void;
}

const DEFAULT_SETTINGS: ApiSettings = {
  site_code: 'BUPR',
  item_no: 'SOLAR',
  adjustment_account_no: '6-1050',
  description_template: 'HM {hm} - {unit} - {code}',
  detail_notes_template: 'HM {hm}',
};

export function L11Admin({
  apiLive,
  units,
  warehouses,
  onUnitsChanged,
  onWarehousesChanged,
  onNotify,
}: L11AdminProps) {
  const [tab, setTab] = useState<AdminTab>('unit');
  const [busy, setBusy] = useState(false);

  // Unit form
  const [unitCode, setUnitCode] = useState('');
  const [unitKind, setUnitKind] = useState('');
  const [unitGroup, setUnitGroup] = useState<UnitGroup>('EXCA');
  const [unitTank, setUnitTank] = useState('300');
  const [unitMinLph, setUnitMinLph] = useState('10');
  const [unitMaxLph, setUnitMaxLph] = useState('30');
  const [unitInitHm, setUnitInitHm] = useState('0');

  // Warehouse form
  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [whKind, setWhKind] = useState<'tangki_utama' | 'fuel_truck'>('fuel_truck');
  const [whCap, setWhCap] = useState('5000');
  const [whStock, setWhStock] = useState('0');

  // User list & form
  const [users, setUsers] = useState<Array<{ id: string; username: string; name: string; role: FmaRole; is_active?: boolean }>>(
    () =>
      DUMMY_USERS.map((u) => ({
        id: u.username,
        username: u.username,
        name: u.name,
        role: u.role,
        is_active: true,
      }))
  );
  const [userName, setUserName] = useState('');
  const [userFullName, setUserFullName] = useState('');
  const [userRole, setUserRole] = useState<FmaRole>('fuelman');
  const [userPass, setUserPass] = useState('');

  // Settings
  const [settings, setSettings] = useState<ApiSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (!apiLive) return;
    apiAdminListUsers()
      .then((rows: ApiProfile[]) => {
        setUsers(
          rows.map((u) => ({
            id: u.id,
            username: u.username,
            name: u.name,
            role: u.role,
            is_active: u.is_active !== false,
          }))
        );
      })
      .catch(() => {});
    apiAdminGetSettings()
      .then((s) => {
        if (s) setSettings(s);
      })
      .catch(() => {});
  }, [apiLive]);

  const handleAddUnit = async (e: FormEvent) => {
    e.preventDefault();
    const code = unitCode.trim().toUpperCase();
    const kind = unitKind.trim();
    if (!code || !kind) {
      onNotify('Kode dan jenis unit wajib diisi');
      return;
    }
    setBusy(true);
    try {
      if (apiLive) {
        const created = await apiAdminCreateUnit({
          code,
          kind,
          display_group: unitGroup,
          tank_capacity: Number(unitTank || 0),
          min_lph: Number(unitMinLph || 0),
          max_lph: Number(unitMaxLph || 0),
          initial_hm: Number(unitInitHm || 0),
        });
        await onUnitsChanged([...units, created]);
      } else {
        const created: HeavyUnit = {
          id: `unit-${Date.now()}`,
          code,
          kind,
          group: unitGroup,
          lastHm: Math.max(0, Number(unitInitHm || 0)),
          lastFilledAt: new Date().toISOString(),
          isFirstAfterMaster: true,
          tankCapacity: Math.max(0, Number(unitTank || 0)),
          minLph: Math.max(0, Number(unitMinLph || 0)),
          maxLph: Math.max(0, Number(unitMaxLph || 0)),
          quickLiters: unitGroup === 'SUPPORT' ? [40, 60, 80] : [100, 150, 200],
        };
        await onUnitsChanged([...units, created]);
      }
      setUnitCode('');
      setUnitKind('');
      onNotify(`Unit ${code} ditambahkan`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah unit');
    } finally {
      setBusy(false);
    }
  };

  const handleAddWarehouse = async (e: FormEvent) => {
    e.preventDefault();
    const code = whCode.trim().toUpperCase();
    const name = whName.trim();
    if (!code || !name) {
      onNotify('Kode dan nama gudang wajib diisi');
      return;
    }
    setBusy(true);
    try {
      if (apiLive) {
        const created = await apiAdminCreateWarehouse({
          code,
          name,
          kind: whKind,
          capacity: Number(whCap || 0),
          opening_balance: Number(whStock || 0),
        });
        await onWarehousesChanged([...warehouses, created]);
      } else {
        const created: FuelWarehouse = {
          id: `wh-${Date.now()}`,
          code,
          name,
          kind: whKind,
          capacity: Math.max(0, Number(whCap || 0)),
          stock: Math.max(0, Number(whStock || 0)),
        };
        await onWarehousesChanged([...warehouses, created]);
      }
      setWhCode('');
      setWhName('');
      onNotify(`Gudang ${code} ditambahkan`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah gudang');
    } finally {
      setBusy(false);
    }
  };

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    const username = userName.trim().toLowerCase();
    const name = userFullName.trim();
    if (!username || !name || userPass.length < 6) {
      onNotify('Username, nama, dan PIN/password min 6 karakter');
      return;
    }
    setBusy(true);
    try {
      if (apiLive) {
        const created = await apiAdminCreateUser({
          username,
          name,
          role: userRole,
          password: userPass,
        });
        setUsers((prev) => [
          ...prev,
          { id: created.id, username: created.username, name: created.name, role: created.role, is_active: true },
        ]);
      } else {
        setUsers((prev) => [...prev, { id: `u-${Date.now()}`, username, name, role: userRole, is_active: true }]);
      }
      setUserName('');
      setUserFullName('');
      setUserPass('');
      onNotify(`User ${username} ditambahkan`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah user');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (apiLive) {
        const updated = await apiAdminUpdateSettings(settings);
        setSettings(updated);
      }
      onNotify('Pengaturan disimpan');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan');
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = {
    width: '100%',
    minHeight: 40,
    padding: '0 10px',
    borderRadius: 8,
    border: '1px solid var(--fma-border)',
    fontSize: 14,
  } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card-dark" style={{ padding: '14px 16px' }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: '#FFFFFF' }}>Panel Admin Master Data</div>
        <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
          {apiLive
            ? 'Mode Live Supabase · perubahan tersimpan di database.'
            : 'Mode Demo (IndexedDB browser) · data belum masuk ke Supabase.'}
        </div>
      </div>

      {/* Sub-tabs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
        {([
          { id: 'unit', label: 'Unit', icon: Truck },
          { id: 'gudang', label: 'Gudang', icon: Fuel },
          { id: 'user', label: 'User', icon: Users },
          { id: 'pengaturan', label: 'Atur', icon: Settings },
        ] as const).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`btn ${active ? 'btn-primary' : 'btn-outline'}`}
              style={{ minHeight: 40, padding: '6px 4px', fontSize: 12, gap: 4 }}
              onClick={() => setTab(item.id)}
            >
              <Icon size={15} />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'unit' && (
        <>
          <form onSubmit={handleAddUnit} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Tambah Unit Alat Berat</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input placeholder="Kode (EX02)" value={unitCode} onChange={(e) => setUnitCode(e.target.value)} style={inputStyle} />
              <input placeholder="Jenis (PC200)" value={unitKind} onChange={(e) => setUnitKind(e.target.value)} style={inputStyle} />
              <select value={unitGroup} onChange={(e) => setUnitGroup(e.target.value as UnitGroup)} style={inputStyle}>
                <option value="EXCA">EXCA</option>
                <option value="DOZER">DOZER</option>
                <option value="DT">DT</option>
                <option value="SUPPORT">SUPPORT</option>
              </select>
              <input type="number" placeholder="Tangki (L)" value={unitTank} onChange={(e) => setUnitTank(e.target.value)} style={inputStyle} />
              <input type="number" placeholder="Min L/jam" value={unitMinLph} onChange={(e) => setUnitMinLph(e.target.value)} style={inputStyle} />
              <input type="number" placeholder="Max L/jam" value={unitMaxLph} onChange={(e) => setUnitMaxLph(e.target.value)} style={inputStyle} />
            </div>
            <input type="number" placeholder="HM Awal" value={unitInitHm} onChange={(e) => setUnitInitHm(e.target.value)} style={inputStyle} />
            <button type="submit" className="btn btn-primary" disabled={busy}>Tambah Unit</button>
          </form>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Daftar Unit ({units.length})</div>
            {units.map((u) => (
              <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--fma-border)', paddingTop: 8, fontSize: 13 }}>
                <div>
                  <b>{u.code}</b> · {u.kind}
                  <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>
                    {u.group} · Tangki {u.tankCapacity} L · {u.minLph}–{u.maxLph} L/jam
                  </div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700 }}>HM {u.lastHm.toLocaleString('id-ID')}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'gudang' && (
        <>
          <form onSubmit={handleAddWarehouse} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Tambah Gudang / Fuel Truck</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input placeholder="Kode (FT02)" value={whCode} onChange={(e) => setWhCode(e.target.value)} style={inputStyle} />
              <input placeholder="Nama (Fuel Truck 02)" value={whName} onChange={(e) => setWhName(e.target.value)} style={inputStyle} />
              <select value={whKind} onChange={(e) => setWhKind(e.target.value as 'tangki_utama' | 'fuel_truck')} style={inputStyle}>
                <option value="fuel_truck">Fuel Truck</option>
                <option value="tangki_utama">Tangki Utama</option>
              </select>
              <input type="number" placeholder="Kapasitas (L)" value={whCap} onChange={(e) => setWhCap(e.target.value)} style={inputStyle} />
            </div>
            <input type="number" placeholder="Saldo Awal (L)" value={whStock} onChange={(e) => setWhStock(e.target.value)} style={inputStyle} />
            <button type="submit" className="btn btn-primary" disabled={busy}>Tambah Gudang</button>
          </form>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Daftar Gudang ({warehouses.length})</div>
            {warehouses.map((w) => (
              <div key={w.id} style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--fma-border)', paddingTop: 8, fontSize: 13 }}>
                <div>
                  <b>{w.code}</b> · {w.name}
                  <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>
                    {w.kind === 'tangki_utama' ? 'Tangki Utama' : 'Fuel Truck'} · Kap. {w.capacity.toLocaleString('id-ID')} L
                  </div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700 }}>{w.stock.toLocaleString('id-ID')} L</div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'user' && (
        <>
          <form onSubmit={handleAddUser} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Tambah Pengguna LMA</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input placeholder="Username" value={userName} onChange={(e) => setUserName(e.target.value)} style={inputStyle} />
              <input placeholder="Nama Lengkap" value={userFullName} onChange={(e) => setUserFullName(e.target.value)} style={inputStyle} />
              <select value={userRole} onChange={(e) => setUserRole(e.target.value as FmaRole)} style={inputStyle}>
                <option value="fuelman">Fuelman</option>
                <option value="pengawas_produksi">Pengawas Produksi</option>
                <option value="pengawas_hrga">Pengawas HRGA</option>
                <option value="pengawas_fuel">Pengawas Fuel (L1)</option>
                <option value="admin">Admin (L2)</option>
              </select>
              <input type="password" placeholder="PIN / Password (min 6)" value={userPass} onChange={(e) => setUserPass(e.target.value)} style={inputStyle} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>Tambah User</button>
          </form>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Daftar User ({users.length})</div>
            {users.map((u) => (
              <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--fma-border)', paddingTop: 8, fontSize: 13 }}>
                <div>
                  <b>{u.username}</b> · {u.name}
                  <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>{ROLE_LABELS[u.role]}</div>
                </div>
                <span className="status-badge status-disetujui" style={{ fontSize: 11 }}>
                  {u.is_active === false ? 'Nonaktif' : 'Aktif'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'pengaturan' && (
        <form onSubmit={handleSaveSettings} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>Pengaturan Accurate Online</div>
          <input placeholder="Kode Item (SOLAR)" value={settings.item_no} onChange={(e) => setSettings({ ...settings, item_no: e.target.value })} style={inputStyle} />
          <input placeholder="Akun Penyesuaian (6-1050)" value={settings.adjustment_account_no} onChange={(e) => setSettings({ ...settings, adjustment_account_no: e.target.value })} style={inputStyle} />
          <input placeholder="Template Deskripsi" value={settings.description_template} onChange={(e) => setSettings({ ...settings, description_template: e.target.value })} style={inputStyle} />
          <input placeholder="Template Catatan" value={settings.detail_notes_template} onChange={(e) => setSettings({ ...settings, detail_notes_template: e.target.value })} style={inputStyle} />
          <button type="submit" className="btn btn-primary" disabled={busy}>Simpan Pengaturan</button>
        </form>
      )}
    </div>
  );
}
