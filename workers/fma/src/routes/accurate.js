import { requireRole } from '../auth.js';
import { buildItemAdjustmentPayload } from '../accurate/item-adjustment.js';
import { extractSolarLinesFromRiDetail } from '../accurate/receive-item.js';
import { syncAccurateRefs } from '../accurate/stock-refs.js';
import { importAccurateReadOnly } from '../accurate/import-readonly.js';

export async function handleAccurateTest(request, env, { supa, accurate }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const host = await accurate.resolveHost();
    const whRes = await accurate.callApi('/warehouse/list.do', {
      method: 'GET',
      query: { fields: 'id,name', 'sp.pageSize': '5' },
    });
    return Response.json({
      ok: true,
      host,
      sampleWarehouses: Array.isArray(whRes?.d) ? whRes.d : [],
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err.message, kind: err.kind || 'error' },
      { status: err.status && err.status >= 400 ? err.status : 502 }
    );
  }
}

export async function handleAccurateRefs(request, env, { supa, accurate }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  if (url.searchParams.get('refresh') === '1') {
    const refs = await syncAccurateRefs({ supa, accurate });
    return Response.json({ ok: true, source: 'accurate', ...refs });
  }

  const cached = (await supa.select('accurate_refs', 'select=ref_type,ref_name,ref_code,synced_at&order=ref_name.asc')) || [];
  return Response.json({
    ok: true,
    source: 'cache',
    departments: cached.filter((r) => r.ref_type === 'department'),
    warehouses: cached.filter((r) => r.ref_type === 'warehouse'),
  });
}

export async function handlePreviewIa(request, env, { supa }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = await request.json().catch(() => ({}));
  const ctx = await supa.rpc('worker_context');
  const settings = ctx?.settings || {};

  const sampleIssue = {
    code: body.code || 'FMA-0000001',
    unit_code: body.unit_code || 'EX01',
    accurate_dept: body.accurate_dept || 'EX01',
    accurate_warehouse: body.accurate_warehouse || 'Fuel Truck 01',
    liter: Number(body.liter || 120),
    hm: Number(body.hm || 12358),
    filled_at: body.filled_at || new Date().toISOString(),
  };

  return Response.json({
    ok: true,
    endpoint: '/accurate/api/item-adjustment/save.do',
    payload: buildItemAdjustmentPayload(sampleIssue, settings),
  });
}

export async function handlePreviewRi(request, env, { supa, accurate }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const ctx = await supa.rpc('worker_context');
  const itemNo = ctx?.settings?.item_no || 'SOLAR';
  const listRes = await accurate.callApi('/receive-item/list.do', {
    method: 'GET',
    query: { fields: 'id,number,transDate,statusName', 'sp.pageSize': '5' },
  });

  const headers = Array.isArray(listRes?.d) ? listRes.d : [];
  const items = [];
  for (const h of headers.slice(0, 3)) {
    const detail = await accurate.callApi('/receive-item/detail.do', {
      method: 'GET',
      query: { id: String(h.id) },
    });
    items.push(...extractSolarLinesFromRiDetail(detail, itemNo));
  }

  return Response.json({ ok: true, itemNo, preview: items });
}

export async function handleImportReadOnly(request, env, { supa, accurate }) {
  const auth = await requireRole(request, env, supa, ['admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const ctx = await supa.rpc('worker_context');
    const summary = await importAccurateReadOnly({
      supa,
      accurate,
      settings: ctx?.settings || {},
      syncState: ctx?.sync_state || {},
      actorId: auth.profile.id,
    });
    return Response.json({ ok: true, summary });
  } catch (err) {
    return Response.json(
      { ok: false, error: err.message || 'Gagal menarik data dari Accurate.' },
      { status: err.status && err.status >= 400 ? err.status : 502 }
    );
  }
}
