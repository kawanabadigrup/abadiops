import { authenticateRequest, requireRole } from '../auth.js';

export async function handleGetRefs(request, env, { supa }) {
  const auth = await authenticateRequest(request, env, supa);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const userSupa = supa.asUser(auth.jwt);
  const [units, warehouses] = await Promise.all([
    userSupa.select('units', 'is_active=eq.true&select=*&order=code.asc'),
    userSupa.select('warehouses', 'is_active=eq.true&select=*&order=code.asc'),
  ]);

  return Response.json({
    ok: true,
    units: units || [],
    warehouses: warehouses || [],
  });
}

export async function handleUnitPresets(request, env, { supa }, unitId) {
  const auth = await authenticateRequest(request, env, supa);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const userSupa = supa.asUser(auth.jwt);
  const presets = await userSupa.rpc('liter_presets', { p_unit_id: unitId });

  return Response.json({
    ok: true,
    unit_id: unitId,
    presets: Array.isArray(presets) ? presets : [],
  });
}

export async function handleDashboard(request, env, { supa }) {
  const auth = await authenticateRequest(request, env, supa);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const rawDays = Number.parseInt(String(url.searchParams.get('days') || '7'), 10);
  const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(90, rawDays)) : 7;

  const userSupa = supa.asUser(auth.jwt);
  const dashboard = await userSupa.rpc('dash_overview', { p_days: days });

  return Response.json({
    ok: true,
    dashboard,
  });
}

export async function handleMonitoring(request, env, { supa }) {
  const auth = await authenticateRequest(request, env, supa);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const userSupa = supa.asUser(auth.jwt);
  const monitoring = await userSupa.rpc('monitor_overview');

  return Response.json({
    ok: true,
    monitoring,
  });
}

export async function handleGetReceipts(request, env, { supa }) {
  const auth = await requireRole(request, env, supa, ['pengawas_fuel', 'admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const receipts = await supa.select('fuel_receipts', 'select=*&order=trans_date.desc,created_at.desc&limit=100');
  return Response.json({ ok: true, receipts: receipts || [] });
}
