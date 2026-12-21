import { authenticateRequest } from '../auth.js';
import { usernameToInternalEmail } from './admin-users.js';

export async function handleAuthLogin(request, env, { supa }) {
  const body = await request.json().catch(() => ({}));
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!username || !password) {
    return Response.json(
      { ok: false, error: 'Username dan PIN/password wajib diisi.' },
      { status: 400 }
    );
  }

  let email;
  try {
    email = usernameToInternalEmail(username);
  } catch (err) {
    return Response.json({ ok: false, error: err.message }, { status: 400 });
  }

  let session;
  try {
    session = await supa.authSignInWithPassword({ email, password });
  } catch (err) {
    const status = err.status === 400 || err.status === 401 ? 401 : err.status || 401;
    return Response.json(
      { ok: false, error: status === 401 ? 'Username atau PIN/password salah.' : err.message },
      { status }
    );
  }

  const user = session?.user;
  if (!user?.id || !session?.access_token) {
    return Response.json(
      { ok: false, error: 'Gagal membuat sesi login.' },
      { status: 502 }
    );
  }

  const profiles = await supa.select(
    'profiles',
    `id=eq.${encodeURIComponent(user.id)}&select=id,username,name,role,is_active,default_warehouse_id`
  );
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile || !profile.is_active) {
    return Response.json(
      { ok: false, error: 'Akun FMA tidak ditemukan atau nonaktif.' },
      { status: 403 }
    );
  }

  return Response.json({
    ok: true,
    access_token: session.access_token,
    refresh_token: session.refresh_token || null,
    expires_at: session.expires_at || null,
    user,
    profile,
  });
}

export async function handleAuthRefresh(request, env, { supa }) {
  const body = await request.json().catch(() => ({}));
  const refreshToken = String(body.refresh_token || '').trim();
  if (!refreshToken) {
    return Response.json(
      { ok: false, error: 'refresh_token wajib diisi.' },
      { status: 400 }
    );
  }

  let session;
  try {
    session = await supa.authRefreshSession(refreshToken);
  } catch (err) {
    const status = err.status === 400 || err.status === 401 ? 401 : err.status || 401;
    return Response.json(
      { ok: false, error: status === 401 ? 'Sesi perangkat kedaluwarsa. Silakan login ulang.' : err.message },
      { status }
    );
  }

  const user = session?.user;
  if (!user?.id || !session?.access_token) {
    return Response.json(
      { ok: false, error: 'Gagal memperbarui sesi login.' },
      { status: 502 }
    );
  }

  const profiles = await supa.select(
    'profiles',
    `id=eq.${encodeURIComponent(user.id)}&select=id,username,name,role,is_active,default_warehouse_id`
  );
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile || !profile.is_active) {
    return Response.json(
      { ok: false, error: 'Akun FMA tidak ditemukan atau nonaktif.' },
      { status: 403 }
    );
  }

  return Response.json({
    ok: true,
    access_token: session.access_token,
    refresh_token: session.refresh_token || refreshToken,
    expires_at: session.expires_at || null,
    user,
    profile,
  });
}

export async function handleGetMe(request, env, { supa }) {
  const auth = await authenticateRequest(request, env, supa);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  return Response.json({
    ok: true,
    user: auth.user,
    profile: auth.profile,
  });
}
