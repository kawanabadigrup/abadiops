import { requireRole } from '../auth.js';

const UNIT_GROUPS = ['EXCA', 'DOZER', 'DT', 'SUPPORT'];
const WAREHOUSE_KINDS = ['tangki_utama', 'fuel_truck'];

function toNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export async function handleAdminUnits(request, env, { supa }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean); // ['api','admin','units', maybeId]
  const targetId = parts[3] || null;

  if (request.method === 'GET' && !targetId) {
    const units = await supa.select('units', 'select=*&order=code.asc');
    return Response.json({ ok: true, units: units || [] });
  }

  if (request.method === 'POST' && !targetId) {
    const body = await request.json().catch(() => ({}));
    const code = String(body.code || '').trim().toUpperCase();
    const kind = String(body.kind || '').trim();
    const displayGroup = String(body.display_group || '').trim().toUpperCase();

    if (!code || !kind || !UNIT_GROUPS.includes(displayGroup)) {
      return Response.json(
        { ok: false, error: 'code, kind, dan display_group (EXCA/DOZER/DT/SUPPORT) wajib valid.' },
        { status: 400 }
      );
    }

    const rows = await supa.insert('units', {
      code,
      kind,
      display_group: displayGroup,
      accurate_dept: String(body.accurate_dept || code).trim(),
      tank_capacity: Math.max(0, toNum(body.tank_capacity, 0)),
      min_lph: Math.max(0, toNum(body.min_lph, 0)),
      max_lph: Math.max(0, toNum(body.max_lph, 0)),
      initial_hm: Math.max(0, Math.floor(toNum(body.initial_hm, 0))),
      is_active: body.is_active !== false,
    });
    return Response.json({ ok: true, unit: Array.isArray(rows) ? rows[0] : rows }, { status: 201 });
  }

  if (request.method === 'PATCH' && targetId) {
    const body = await request.json().catch(() => ({}));
    const patch = {};
    if (typeof body.code === 'string' && body.code.trim()) patch.code = body.code.trim().toUpperCase();
    if (typeof body.kind === 'string' && body.kind.trim()) patch.kind = body.kind.trim();
    if (typeof body.display_group === 'string' && UNIT_GROUPS.includes(body.display_group.trim().toUpperCase())) {
      patch.display_group = body.display_group.trim().toUpperCase();
    }
    if (typeof body.accurate_dept === 'string' && body.accurate_dept.trim()) {
      patch.accurate_dept = body.accurate_dept.trim();
    }
    if (body.tank_capacity !== undefined) patch.tank_capacity = Math.max(0, toNum(body.tank_capacity, 0));
    if (body.min_lph !== undefined) patch.min_lph = Math.max(0, toNum(body.min_lph, 0));
    if (body.max_lph !== undefined) patch.max_lph = Math.max(0, toNum(body.max_lph, 0));
    if (body.initial_hm !== undefined) patch.initial_hm = Math.max(0, Math.floor(toNum(body.initial_hm, 0)));
    if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;

    if (Object.keys(patch).length === 0) {
      return Response.json({ ok: false, error: 'Tidak ada field valid untuk diperbarui.' }, { status: 400 });
    }
    patch.updated_at = new Date().toISOString();
    const rows = await supa.update('units', `id=eq.${encodeURIComponent(targetId)}`, patch);
    return Response.json({ ok: true, unit: Array.isArray(rows) ? rows[0] : rows });
  }

  return Response.json({ ok: false, error: 'Method atau rute tidak didukung.' }, { status: 405 });
}

export async function handleAdminWarehouses(request, env, { supa }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean); // ['api','admin','warehouses', maybeId]
  const targetId = parts[3] || null;

  if (request.method === 'GET' && !targetId) {
    const warehouses = await supa.select('warehouses', 'select=*&order=code.asc');
    return Response.json({ ok: true, warehouses: warehouses || [] });
  }

  if (request.method === 'POST' && !targetId) {
    const body = await request.json().catch(() => ({}));
    const code = String(body.code || '').trim().toUpperCase();
    const name = String(body.name || '').trim();
    const kind = String(body.kind || '').trim();

    if (!code || !name || !WAREHOUSE_KINDS.includes(kind)) {
      return Response.json(
        { ok: false, error: 'code, name, dan kind (tangki_utama/fuel_truck) wajib valid.' },
        { status: 400 }
      );
    }

    const rows = await supa.insert('warehouses', {
      code,
      name,
      kind,
      accurate_warehouse: String(body.accurate_warehouse || name).trim(),
      capacity: Math.max(0, toNum(body.capacity, 0)),
      opening_balance: Math.max(0, toNum(body.opening_balance, 0)),
      is_active: body.is_active !== false,
    });
    return Response.json({ ok: true, warehouse: Array.isArray(rows) ? rows[0] : rows }, { status: 201 });
  }

  if (request.method === 'PATCH' && targetId) {
    const body = await request.json().catch(() => ({}));
    const patch = {};
    if (typeof body.code === 'string' && body.code.trim()) patch.code = body.code.trim().toUpperCase();
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if (typeof body.kind === 'string' && WAREHOUSE_KINDS.includes(body.kind.trim())) {
      patch.kind = body.kind.trim();
    }
    if (typeof body.accurate_warehouse === 'string' && body.accurate_warehouse.trim()) {
      patch.accurate_warehouse = body.accurate_warehouse.trim();
    }
    if (body.capacity !== undefined) patch.capacity = Math.max(0, toNum(body.capacity, 0));
    if (body.opening_balance !== undefined) patch.opening_balance = Math.max(0, toNum(body.opening_balance, 0));
    if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;

    if (Object.keys(patch).length === 0) {
      return Response.json({ ok: false, error: 'Tidak ada field valid untuk diperbarui.' }, { status: 400 });
    }
    patch.updated_at = new Date().toISOString();
    const rows = await supa.update('warehouses', `id=eq.${encodeURIComponent(targetId)}`, patch);
    return Response.json({ ok: true, warehouse: Array.isArray(rows) ? rows[0] : rows });
  }

  return Response.json({ ok: false, error: 'Method atau rute tidak didukung.' }, { status: 405 });
}

export async function handleAdminSettings(request, env, { supa }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  if (request.method === 'GET') {
    const rows = await supa.select('app_settings', 'id=eq.1&select=*&limit=1');
    const settings = Array.isArray(rows) ? rows[0] || null : rows;
    return Response.json({ ok: true, settings });
  }

  if (request.method === 'PATCH') {
    const body = await request.json().catch(() => ({}));
    const patch = {};
    for (const key of [
      'site_code',
      'item_no',
      'adjustment_account_no',
      'branch_name',
      'project_no',
      'description_template',
      'detail_notes_template',
      'ia_number_prefix',
    ]) {
      if (typeof body[key] === 'string') {
        patch[key] = key === 'ia_number_prefix' ? body[key].trimStart() : body[key].trim();
      }
    }
    if (body.hm_tolerance !== undefined) {
      const tol = Number(body.hm_tolerance);
      if (Number.isFinite(tol) && tol > 0) patch.hm_tolerance = tol;
    }
    if (typeof body.sync_enabled === 'boolean') {
      patch.sync_enabled = body.sync_enabled;
    }
    if (typeof body.ri_start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.ri_start_date.trim())) {
      patch.ri_start_date = body.ri_start_date.trim();
    }
    if (Object.keys(patch).length === 0) {
      return Response.json({ ok: false, error: 'Tidak ada pengaturan valid untuk diperbarui.' }, { status: 400 });
    }
    patch.updated_at = new Date().toISOString();
    const rows = await supa.update('app_settings', 'id=eq.1', patch);
    return Response.json({ ok: true, settings: Array.isArray(rows) ? rows[0] : rows });
  }

  return Response.json({ ok: false, error: 'Method atau rute tidak didukung.' }, { status: 405 });
}

export async function handleAdminSyncLogs(request, env, { supa }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const logs = await supa.select('sync_log', 'select=*&order=created_at.desc&limit=50');
  return Response.json({ ok: true, logs: logs || [] });
}
