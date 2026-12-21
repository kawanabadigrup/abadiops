/**
 * Verifikasi Bearer JWT Supabase Auth & peran aktif dari `fma.profiles`.
 */

export async function authenticateRequest(request, env, supa) {
  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Token otorisasi tidak ditemukan.' };
  }

  const jwt = match[1].trim();
  const user = await supa.authGetUser(jwt);
  if (!user || !user.id) {
    return { ok: false, status: 401, error: 'Sesi login tidak valid atau kedaluwarsa.' };
  }

  const profiles = await supa.select(
    'profiles',
    `id=eq.${encodeURIComponent(user.id)}&select=id,username,name,role,is_active,default_warehouse_id`
  );
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile || !profile.is_active) {
    return { ok: false, status: 403, error: 'Akun FMA tidak ditemukan atau nonaktif.' };
  }

  return { ok: true, user, profile, jwt };
}

export async function requireRole(request, env, supa, allowedRoles) {
  const auth = await authenticateRequest(request, env, supa);
  if (!auth.ok) return auth;

  if (!allowedRoles.includes(auth.profile.role)) {
    return {
      ok: false,
      status: 403,
      error: `Akses ditolak untuk peran ${auth.profile.role}.`,
    };
  }

  return auth;
}
