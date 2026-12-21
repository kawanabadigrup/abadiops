import { requireRole } from '../auth.js';

const ALLOWED_ROLES = ['fuelman', 'pengawas_produksi', 'pengawas_hrga', 'pengawas_fuel', 'admin'];

export function usernameToInternalEmail(username) {
  const clean = String(username || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  if (!clean) throw new Error('Username tidak valid.');
  return `${clean}@fma.abadiops.internal`;
}

export async function handleAdminUsers(request, env, { supa }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean); // ['api','admin','users', maybeId]
  const targetId = parts[3] || null;

  if (request.method === 'GET' && !targetId) {
    const users = await supa.select(
      'profiles',
      'select=id,username,name,role,is_active,default_warehouse_id,created_at,updated_at&order=username.asc'
    );
    return Response.json({ ok: true, users: users || [] });
  }

  if (request.method === 'POST' && !targetId) {
    const body = await request.json().catch(() => ({}));
    const username = String(body.username || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const role = String(body.role || '').trim();
    const password = String(body.password || '');

    if (!username || !name || !ALLOWED_ROLES.includes(role)) {
      return Response.json({ ok: false, error: 'Username, nama, dan peran valid wajib diisi.' }, { status: 400 });
    }
    if (password.length < 6) {
      return Response.json({ ok: false, error: 'PIN/password minimal 6 karakter.' }, { status: 400 });
    }

    const email = usernameToInternalEmail(username);
    const created = await supa.authAdminCreateUser({
      email,
      password,
      userMetadata: { username, name, role },
    });
    const userId = created?.id || created?.user?.id;
    if (!userId) {
      return Response.json({ ok: false, error: 'Gagal membuat akun di Supabase Auth.' }, { status: 502 });
    }

    const rows = await supa.insert('profiles', {
      id: userId,
      username,
      name,
      role,
      is_active: body.is_active !== false,
      default_warehouse_id: body.default_warehouse_id || null,
    });

    return Response.json({ ok: true, user: Array.isArray(rows) ? rows[0] : rows }, { status: 201 });
  }

  if (request.method === 'PATCH' && targetId) {
    const body = await request.json().catch(() => ({}));
    const patch = {};
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if (typeof body.role === 'string' && ALLOWED_ROLES.includes(body.role)) patch.role = body.role;
    if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;
    if ('default_warehouse_id' in body) patch.default_warehouse_id = body.default_warehouse_id || null;

    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 6) {
        return Response.json({ ok: false, error: 'PIN/password minimal 6 karakter.' }, { status: 400 });
      }
      await supa.authAdminUpdateUser(targetId, { password: body.password });
    }

    let updated = null;
    if (Object.keys(patch).length > 0) {
      patch.updated_at = new Date().toISOString();
      const rows = await supa.update('profiles', `id=eq.${encodeURIComponent(targetId)}`, patch);
      updated = Array.isArray(rows) ? rows[0] : rows;
    }

    return Response.json({ ok: true, user: updated });
  }

  return Response.json({ ok: false, error: 'Method atau rute tidak didukung.' }, { status: 405 });
}
