import { authenticateRequest } from '../auth.js';

const SUBMIT_ROLES = ['fuelman', 'pengawas_produksi', 'pengawas_hrga', 'pengawas_fuel'];

function clampInt(val, fallback, min, max) {
  const n = Number.parseInt(String(val ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export async function handleIssues(request, env, { supa }) {
  const auth = await authenticateRequest(request, env, supa);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const userSupa = supa.asUser(auth.jwt);
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean); // ['api', 'issues', ...]
  const seg2 = parts[2] || null;
  const seg3 = parts[3] || null;

  // GET /api/issues
  if (request.method === 'GET' && !seg2) {
    const params = ['select=*', 'order=filled_at.desc'];
    const status = url.searchParams.get('status');
    const unitId = url.searchParams.get('unit_id');
    const warehouseId = url.searchParams.get('warehouse_id');
    const limit = clampInt(url.searchParams.get('limit'), 50, 1, 200);
    const offset = clampInt(url.searchParams.get('offset'), 0, 0, 100000);

    if (status) params.push(`status=eq.${encodeURIComponent(status)}`);
    if (unitId) params.push(`unit_id=eq.${encodeURIComponent(unitId)}`);
    if (warehouseId) params.push(`warehouse_id=eq.${encodeURIComponent(warehouseId)}`);
    params.push(`limit=${limit}`);
    params.push(`offset=${offset}`);

    const issues = (await userSupa.select('fuel_issues', params.join('&'))) || [];
    return Response.json({ ok: true, issues });
  }

  // POST /api/issues
  if (request.method === 'POST' && !seg2) {
    if (!SUBMIT_ROLES.includes(auth.profile.role)) {
      return Response.json(
        { ok: false, error: `Akses ditolak untuk peran ${auth.profile.role}.` },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const required = ['client_uuid', 'unit_id', 'warehouse_id', 'liter', 'hm', 'filled_at'];
    for (const field of required) {
      if (body[field] === undefined || body[field] === null || body[field] === '') {
        return Response.json({ ok: false, error: `Field '${field}' wajib diisi.` }, { status: 400 });
      }
    }

    const liter = Number(body.liter);
    const hm = Number.parseInt(String(body.hm), 10);
    if (!Number.isFinite(liter) || liter <= 0 || !Number.isFinite(hm) || hm < 0) {
      return Response.json({ ok: false, error: 'Nilai liter (>0) dan HM (>=0) harus valid.' }, { status: 400 });
    }

    const issue = await userSupa.rpc('submit_fuel_issue', {
      p_client_uuid: String(body.client_uuid),
      p_unit_id: String(body.unit_id),
      p_warehouse_id: String(body.warehouse_id),
      p_liter: liter,
      p_hm: hm,
      p_filled_at: String(body.filled_at),
      p_notes: body.notes ? String(body.notes) : '',
      p_device_id: body.device_id ? String(body.device_id) : '',
    });

    return Response.json({ ok: true, issue }, { status: 201 });
  }

  // POST /api/issues/bulk-approve
  if (request.method === 'POST' && seg2 === 'bulk-approve' && !seg3) {
    const body = await request.json().catch(() => ({}));
    const issueIds = Array.isArray(body.issue_ids) ? body.issue_ids.filter(Boolean) : [];
    if (issueIds.length === 0) {
      return Response.json({ ok: false, error: 'Daftar issue_ids wajib diisi dan tidak boleh kosong.' }, { status: 400 });
    }

    const approvedCount = await userSupa.rpc('approve_fuel_issues', {
      p_issue_ids: issueIds,
    });
    return Response.json({ ok: true, approved_count: Number(approvedCount || 0) });
  }

  const issueId = seg2;
  if (!issueId) {
    return Response.json({ ok: false, error: 'Endpoint tidak ditemukan.' }, { status: 404 });
  }

  // GET /api/issues/:id
  if (request.method === 'GET' && !seg3) {
    const rows = (await userSupa.select('fuel_issues', `id=eq.${encodeURIComponent(issueId)}&select=*&limit=1`)) || [];
    const issue = Array.isArray(rows) ? rows[0] : null;
    if (!issue) {
      return Response.json({ ok: false, error: 'Transaksi tidak ditemukan.' }, { status: 404 });
    }
    const events = (await userSupa.select(
      'fuel_issue_events',
      `issue_id=eq.${encodeURIComponent(issueId)}&select=*&order=created_at.asc`
    )) || [];
    return Response.json({ ok: true, issue, events });
  }

  // POST /api/issues/:id/approve
  if (request.method === 'POST' && seg3 === 'approve') {
    const body = await request.json().catch(() => ({}));
    const issue = await userSupa.rpc('approve_fuel_issue', {
      p_issue_id: issueId,
      p_liter: body.liter !== undefined && body.liter !== null ? Number(body.liter) : null,
      p_hm: body.hm !== undefined && body.hm !== null ? Number.parseInt(String(body.hm), 10) : null,
      p_warehouse_id: body.warehouse_id || null,
      p_notes: body.notes !== undefined ? body.notes : null,
      p_correction_reason: body.correction_reason !== undefined ? body.correction_reason : null,
    });
    return Response.json({ ok: true, issue });
  }

  // POST /api/issues/:id/reject
  if (request.method === 'POST' && seg3 === 'reject') {
    const body = await request.json().catch(() => ({}));
    const reason = String(body.reason || '').trim();
    if (!reason) {
      return Response.json({ ok: false, error: 'Alasan penolakan wajib diisi.' }, { status: 400 });
    }
    const issue = await userSupa.rpc('reject_fuel_issue', {
      p_issue_id: issueId,
      p_reason: reason,
    });
    return Response.json({ ok: true, issue });
  }

  // POST /api/issues/:id/cancel
  if (request.method === 'POST' && seg3 === 'cancel') {
    const body = await request.json().catch(() => ({}));
    const issue = await userSupa.rpc('cancel_fuel_issue', {
      p_issue_id: issueId,
      p_reason: body.reason ? String(body.reason) : '',
    });
    return Response.json({ ok: true, issue });
  }

  // POST /api/issues/:id/retry-sync
  if (request.method === 'POST' && seg3 === 'retry-sync') {
    const issue = await userSupa.rpc('retry_fuel_sync', {
      p_issue_id: issueId,
    });
    return Response.json({ ok: true, issue });
  }

  // POST /api/issues/:id/mark-synced
  if (request.method === 'POST' && seg3 === 'mark-synced') {
    const body = await request.json().catch(() => ({}));
    const iaNo = String(body.accurate_ia_no || '').trim();
    if (!iaNo) {
      return Response.json({ ok: false, error: 'Nomor bukti IA Accurate wajib diisi.' }, { status: 400 });
    }
    const issue = await userSupa.rpc('mark_fuel_synced', {
      p_issue_id: issueId,
      p_accurate_ia_no: iaNo,
      p_reason: body.reason ? String(body.reason) : 'Ditandai manual oleh Admin',
    });
    return Response.json({ ok: true, issue });
  }

  return Response.json({ ok: false, error: 'Method atau rute tidak didukung.' }, { status: 405 });
}
