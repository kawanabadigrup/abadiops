import { useState, type FormEvent } from 'react';
import { Fuel, Lock, LogIn, User } from 'lucide-react';

interface L1MasukProps {
  onLiveLogin: (username: string, password: string) => Promise<void>;
  pendingOutboxCount: number;
}

export function L1Masuk({
  onLiveLogin,
  pendingOutboxCount,
}: L1MasukProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Username dan PIN/password wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      await onLiveLogin(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke server.');
    } finally {
      setSubmitting(false);
    }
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
          Fuel Management App · Site BUPR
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
              placeholder="Masukkan username"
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

        <div>
          <label htmlFor="fma-password" style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
            PIN / Password
          </label>
          <div style={{ position: 'relative' }}>
            <Lock size={18} style={{ position: 'absolute', left: 12, top: 15, color: 'var(--fma-steel-muted)' }} />
            <input
              id="fma-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError('');
              }}
              placeholder="Masukkan PIN / password"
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

        {error && (
          <div className="status-badge status-ditolak" style={{ borderRadius: 10, padding: '10px 12px', fontSize: 13 }}>
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%', fontSize: 17 }}>
          <LogIn size={20} />
          {submitting ? 'Memeriksa...' : 'Masuk'}
        </button>
      </form>
    </div>
  );
}
