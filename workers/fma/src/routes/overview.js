import { authenticateRequest, requireRole } from '../auth.js';

export async function handleGetRefs(request, env, { supa }) {
  const auth = await authenticateRequest(request, env, supa);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const userSupa = supa.asUser(auth.jwt);
  const [units, warehouses, recentIssues] = await Promise.all([
    userSupa.select('units', 'is_active=eq.true&select=*&order=code.asc'),
    userSupa.select('warehouses', 'is_active=eq.true&select=*&order=code.asc'),
    userSupa.select('fuel_issues', 'status=not.in.(ditolak,dibatalkan)&select=unit_id,hm,filled_at&order=filled_at.desc&limit=500'),
  ]);

  const latestByUnit = new Map();
  for (const iss of recentIssues || []) {
    if (!iss?.unit_id) continue;
    const prev = latestByUnit.get(iss.unit_id);
    if (!prev || Number(iss.hm || 0) > prev.hm) {
      latestByUnit.set(iss.unit_id, {
        hm: Number(iss.hm || 0),
        filled_at: iss.filled_at || null,
      });
    }
  }

  const enrichedUnits = (units || []).map((u) => {
    const latest = latestByUnit.get(u.id);
    return {
      ...u,
      last_hm: latest ? latest.hm : Number(u.initial_hm ?? 0),
      last_filled_at: latest?.filled_at || u.initial_hm_at || null,
    };
  });

  return Response.json({
    ok: true,
    units: enrichedUnits,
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
