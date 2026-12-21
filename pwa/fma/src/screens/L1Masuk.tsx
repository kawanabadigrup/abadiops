import { useMemo, useState, type FormEvent } from 'react';
import { Fuel, Lock, LogIn, RotateCcw, User } from 'lucide-react';
import { DUMMY_DEMO_PASSWORD, DUMMY_USERS, ROLE_DESCRIPTIONS, ROLE_LABELS, SITE_NAME } from '../data/dummy';
import type { UserProfile } from '../types/fma';

interface L1MasukProps {
  onLogin: (user: UserProfile) => void;
  pendingOutboxCount: number;
  onResetDemo?: () => void;
}

export function L1Masuk({ onLogin, pendingOutboxCount, onResetDemo }: L1MasukProps) {
  const [username, setUsername] = useState('budi.fuel');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const matchedUser = useMemo(
    () => DUMMY_USERS.find((u) => u.username.toLowerCase() === username.trim().toLowerCase()) || null,
    [username]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!matchedUser) {
      setError('Nama pengguna tidak ditemukan. Pilih salah satu akun demo di bawah.');
      return;
    }
    if (matchedUser.requiresPassword && password.trim() !== DUMMY_DEMO_PASSWORD) {
      setError(`Password salah untuk peran ${ROLE_LABELS[matchedUser.role]} (demo: ${DUMMY_DEMO_PASSWORD}).`);
      return;
    }
    onLogin(matchedUser);
  };

  return (
    <div style={{ padding: '24px 16px 32px', display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
      {/* Logo & Site */}
      <div className="card-dark" style={{ textAlign: 'center', padding: '22px 16px' }}>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 14,
            background: 'var(--fma-yellow)',
            color: 'var(--fma-steel)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 10,
          }}
        >
          <Fuel size={30} strokeWidth={2.4} />
        </div>
        <div className="font-plate" style={{ fontSize: 28, color: '#FFFFFF', letterSpacing: '0.06em' }}>
          FMA
        </div>
        <div style={{ fontSize: 13, color: '#CBD5E1', fontWeight: 600 }}>
          Fuel Management App · {SITE_NAME}
        </div>
      </div>

      {pendingOutboxCount > 0 && (
        <div className="card" style={{ borderColor: '#F59E0B', background: '#FFFBEB', padding: '10px 14px' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#92400E' }}>
            Ada {pendingOutboxCount} isian tersimpan di HP ini. Tetap akan dikirim atas nama pengisi aslinya.
          </div>
        </div>
      )}

      {/* Form Masuk */}
      <form onSubmit={handleSubmit} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label htmlFor="fma-username" style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
            Nama Pengguna (Username)
          </label>
          <div style={{ position: 'relative' }}>
            <User size={18} style={{ position: 'absolute', left: 12, top: 15, color: 'var(--fma-steel-muted)' }} />
            <input
              id="fma-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError('');
              }}
              placeholder="Contoh: budi.fuel"
              style={{
                width: '100%',
                minHeight: 48,
                padding: '0 12px 0 38px',
                borderRadius: 10,
                border: '2px solid var(--fma-border)',
                fontSize: 16,
                fontWeight: 600,
              }}
            />
          </div>
        </div>

        {matchedUser && (
          <div
            style={{
              background: '#F8FAFC',
              border: '1px solid var(--fma-border)',
              borderRadius: 10,
              padding: '10px 12px',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              {matchedUser.name}{' '}
              <span className="status-badge status-menunggu" style={{ marginLeft: 6 }}>
                {ROLE_LABELS[matchedUser.role]}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--fma-steel-muted)', marginTop: 4 }}>
              {ROLE_DESCRIPTIONS[matchedUser.role]}
            </div>
          </div>
        )}

        {matchedUser?.requiresPassword && (
          <div>
            <label htmlFor="fma-password" style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
              Password ({ROLE_LABELS[matchedUser.role]})
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={18} style={{ position: 'absolute', left: 12, top: 15, color: 'var(--fma-steel-muted)' }} />
              <input
                id="fma-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                placeholder={`Password demo: ${DUMMY_DEMO_PASSWORD}`}
                style={{
                  width: '100%',
                  minHeight: 48,
                  padding: '0 12px 0 38px',
                  borderRadius: 10,
                  border: '2px solid var(--fma-border)',
                  fontSize: 16,
                }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="status-badge status-ditolak" style={{ borderRadius: 10, padding: '10px 12px', fontSize: 13 }}>
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary" style={{ width: '100%', fontSize: 17 }}>
          <LogIn size={20} />
          Masuk
        </button>
      </form>

      {/* Akun Demo Cepat */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fma-steel-muted)', textTransform: 'uppercase' }}>
          Pilih Cepat Akun Demo (5 Peran)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {DUMMY_USERS.map((u) => {
            const active = matchedUser?.username === u.username;
            return (
              <button
                key={u.username}
                type="button"
                onClick={() => {
                  setUsername(u.username);
                  setPassword(u.requiresPassword ? DUMMY_DEMO_PASSWORD : '');
                  setError('');
                }}
                className="touch-target"
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: active ? '2px solid var(--fma-yellow)' : '1px solid var(--fma-border)',
                  background: active ? 'var(--fma-yellow-soft)' : '#FFFFFF',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700 }}>{u.name}</div>
                <div style={{ fontSize: 11, color: 'var(--fma-steel-muted)' }}>
                  {ROLE_LABELS[u.role]}
                  {u.requiresPassword ? ' · Sandi 1234' : ''}
                </div>
              </button>
            );
          })}
        </div>

        {onResetDemo && (
          <button
            type="button"
            onClick={onResetDemo}
            className="btn btn-outline btn-sm"
            style={{ marginTop: 4 }}
          >
            <RotateCcw size={14} />
            Reset Data Demo
          </button>
        )}
      </div>
    </div>
  );
}
