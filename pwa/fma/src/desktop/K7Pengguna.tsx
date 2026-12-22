import { useEffect, useState } from 'react';
import { KeyRound, Plus, RefreshCw } from 'lucide-react';
import {
  apiAdminCreateUser,
  apiAdminListUsers,
  apiAdminUpdateUser,
  type ApiProfile,
} from '../api/fmaApi';
import type { FmaRole } from '../types/fma';

interface K7PenggunaProps {
  apiLive: boolean;
  onNotify: (message: string) => void;
}

const ROLE_LABELS: Record<FmaRole, string> = {
  fuelman: 'Fuelman',
  pengawas_produksi: 'Pengawas Produksi',
  pengawas_hrga: 'Pengawas HRGA',
  pengawas_fuel: 'Pengawas Fuel (L1)',
  admin: 'Admin (L2)',
};

export function K7Pengguna({ apiLive, onNotify }: K7PenggunaProps) {
  const [users, setUsers] = useState<ApiProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<FmaRole>('fuelman');
  const [password, setPassword] = useState('');

  const [resetTarget, setResetTarget] = useState<ApiProfile | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadUsers = async () => {
    if (!apiLive) return;
    setLoading(true);
    try {
      const list = await apiAdminListUsers();
      setUsers(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, [apiLive]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !name.trim()) {
      onNotify('Username dan nama lengkap wajib diisi.');
      return;
    }
    if (password.length < 6) {
      onNotify('PIN/password minimal 6 karakter.');
      return;
    }
    setBusy(true);
    try {
      await apiAdminCreateUser({
        username: username.trim().toLowerCase(),
        name: name.trim(),
        role,
        password,
      });
      setUsername('');
      setName('');
      setPassword('');
      onNotify('Pengguna baru berhasil ditambahkan.');
      await loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambahkan pengguna.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (user: ApiProfile) => {
    setBusy(true);
    try {
      await apiAdminUpdateUser(user.id, { is_active: !(user.is_active !== false) });
      onNotify(`Status akun ${user.username} diperbarui.`);
      await loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status pengguna.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    if (newPassword.length < 6) {
      onNotify('PIN/password minimal 6 karakter.');
      return;
    }
    setBusy(true);
    try {
      await apiAdminUpdateUser(resetTarget.id, { password: newPassword });
      onNotify(`Password ${resetTarget.username} berhasil direset.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mereset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="desktop-header">
        <div>
          <h1 className="desktop-title">Manajemen Pengguna (K7)</h1>
          <p className="desktop-subtitle">Kelola akun 5 peran sesuai PRD FMA, aktif/nonaktifkan akses, dan reset password.</p>
        </div>
        <button type="button" className="btn btn-sm btn-outline" onClick={loadUsers} disabled={loading || !apiLive}>
          <RefreshCw size={15} /> Muat Ulang
        </button>
      </div>

      <form className="card" onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>Tambah Pengguna FMA</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <div>
            <label className="desktop-field-label">Username</label>
            <input className="desktop-input" style={{ width: '100%' }} placeholder="budi.fuel" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </div>
          <div>
            <label className="desktop-field-label">Nama Lengkap</label>
            <input className="desktop-input" style={{ width: '100%' }} placeholder="Budi Santoso" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <label className="desktop-field-label">Peran</label>
            <select className="desktop-input" style={{ width: '100%' }} value={role} onChange={(e) => setRole(e.target.value as FmaRole)}>
              {(Object.keys(ROLE_LABELS) as FmaRole[]).map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="desktop-field-label">Password / PIN Awal</label>
            <input type="password" className="desktop-input" style={{ width: '100%' }} placeholder="Min. 6 karakter" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
        </div>
        <div>
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !apiLive}>
            <Plus size={15} /> Tambah Pengguna
          </button>
        </div>
      </form>

      <div className="desktop-table-wrap">
        <table className="desktop-table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Nama</th>
              <th>Peran</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: 24, color: 'var(--fma-steel-muted)' }}>
                  Belum ada pengguna yang dimuat.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 800 }}>{u.username}</td>
                  <td>{u.name}</td>
                  <td>
                    <span className="desktop-status-pill desktop-pill-muted">{ROLE_LABELS[u.role]}</span>
                  </td>
                  <td>
                    <span className={`desktop-status-pill ${u.is_active !== false ? 'desktop-pill-ok' : 'desktop-pill-err'}`}>
                      {u.is_active !== false ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => {
                          setResetTarget(u);
                          setNewPassword('');
                        }}
                      >
                        <KeyRound size={14} /> Reset Password
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        disabled={busy}
                        onClick={() => handleToggleActive(u)}
                      >
                        {u.is_active !== false ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {resetTarget && (
        <div className="desktop-modal-backdrop" onClick={() => setResetTarget(null)}>
          <div className="desktop-modal desktop-modal-wide" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px' }}>Reset Password: {resetTarget.username}</h3>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--fma-steel-muted)' }}>
              Masukkan password atau PIN baru minimal 6 karakter.
            </p>
            <input
              type="password"
              className="desktop-input"
              style={{ width: '100%' }}
              placeholder="Password baru (min. 6 karakter)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setResetTarget(null)}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy || newPassword.length < 6}
                onClick={handleResetPassword}
              >
                Simpan Password
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
