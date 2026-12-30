/**
 * Route API Purchase Order (PO) Solar & Receive Item terikat PO:
 * - GET  /api/purchase-orders           (pengawas_fuel, admin)
 * - POST /api/purchase-orders/sync      (pengawas_fuel, admin)
 * - POST /api/purchase-orders           (admin saja — buat PO Solar baru)
 * - POST /api/purchase-orders/:id/receive (pengawas_fuel, admin — terima solar sesuai PO)
 */
import { requireRole } from '../auth.js';
import {
  createSolarPurchaseOrder,
  receiveSolarPurchaseOrder,
  syncSolarPurchaseOrders,
} from '../accurate/purchase-order.js';

export async function handlePurchaseOrders(request, env, { supa, accurate }) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === 'GET' && path === '/api/purchase-orders') {
    const auth = await requireRole(request, env, supa, ['pengawas_fuel', 'admin']);
    if (!auth.ok) {
      return Response.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const [pos, vendors] = await Promise.all([
      supa.select('purchase_orders', 'select=*&order=trans_date.desc,po_number.desc&limit=200'),
      supa.select('accurate_refs', 'ref_type=eq.vendor&select=ref_name,ref_code&order=ref_name.asc'),
    ]);
    return Response.json({
      ok: true,
      purchase_orders: Array.isArray(pos) ? pos : [],
      vendors: Array.isArray(vendors) ? vendors : [],
    });
  }

  if (request.method === 'POST' && path === '/api/purchase-orders/sync') {
    const auth = await requireRole(request, env, supa, ['pengawas_fuel', 'admin']);
    if (!auth.ok) {
      return Response.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const ctx = await supa.rpc('worker_context');
    const settings = ctx?.settings || {};
    const summary = await syncSolarPurchaseOrders({ supa, accurate, settings });
    try {
      const vendorRes = await accurate.callApi('/vendor/list.do', {
        method: 'GET',
        query: { fields: 'id,name,vendorNo', 'sp.pageSize': '200' },
      });
      const vendorItems = (Array.isArray(vendorRes?.d) ? vendorRes.d : [])
        .map((v) => ({
          name: String(v.name || ''),
          code: String(v.vendorNo || v.no || v.id || ''),
        }))
        .filter((v) => v.name);
      if (vendorItems.length > 0) {
        await supa.rpc('worker_save_refs', { p_ref_type: 'vendor', p_items: vendorItems });
      }
    } catch {
      // Non-fatal: scope vendor_view mungkin belum diaktifkan di token Accurate
    }
    const [pos, vendors] = await Promise.all([
      supa.select('purchase_orders', 'select=*&order=trans_date.desc,po_number.desc&limit=200'),
      supa.select('accurate_refs', 'ref_type=eq.vendor&select=ref_name,ref_code&order=ref_name.asc'),
    ]);
    return Response.json({
      ok: true,
      summary,
      purchase_orders: Array.isArray(pos) ? pos : [],
      vendors: Array.isArray(vendors) ? vendors : [],
    });
  }

  if (request.method === 'POST' && path === '/api/purchase-orders') {
    const auth = await requireRole(request, env, supa, ['admin']);
    if (!auth.ok) {
      return Response.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const body = await request.json().catch(() => ({}));
    const vendorNo = String(body.vendor_no || '').trim();
    const quantity = Number(body.quantity || 0);
    if (!vendorNo) {
      return Response.json({ ok: false, error: 'Vendor / supplier wajib dipilih.' }, { status: 400 });
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return Response.json({ ok: false, error: 'Jumlah liter PO harus lebih dari 0.' }, { status: 400 });
    }

    const ctx = await supa.rpc('worker_context');
    const settings = ctx?.settings || {};
    const created = await createSolarPurchaseOrder({
      supa,
      accurate,
      settings,
      input: {
        vendor_no: vendorNo,
        vendor_name: body.vendor_name ? String(body.vendor_name).trim() : vendorNo,
        quantity,
        unit_price: body.unit_price ? Number(body.unit_price) : null,
        trans_date: body.trans_date ? String(body.trans_date).slice(0, 10) : null,
        description: body.description ? String(body.description).trim() : '',
      },
      actorId: auth.profile.id,
    });

    return Response.json({ ok: true, purchase_order: created }, { status: 201 });
  }

  const receiveMatch = path.match(/^\/api\/purchase-orders\/([^/]+)\/receive$/);
  if (request.method === 'POST' && receiveMatch) {
    const auth = await requireRole(request, env, supa, ['pengawas_fuel', 'admin']);
    if (!auth.ok) {
      return Response.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const id = decodeURIComponent(receiveMatch[1]);
    const body = await request.json().catch(() => ({}));
    const quantity = Number(body.quantity || 0);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return Response.json({ ok: false, error: 'Jumlah liter diterima harus lebih dari 0.' }, { status: 400 });
    }
    const deliveryNoteNo = String(body.delivery_note_no || '').trim();
    const deliveryNotePhoto = String(body.delivery_note_photo || '').trim();
    const receiverSignature = String(body.receiver_signature || '').trim();
    if (!deliveryNoteNo) {
      return Response.json({ ok: false, error: 'Nomor surat jalan wajib diisi.' }, { status: 400 });
    }
    if (!deliveryNotePhoto.startsWith('data:image/')) {
      return Response.json({ ok: false, error: 'Foto surat jalan wajib dilampirkan.' }, { status: 400 });
    }
    if (!receiverSignature.startsWith('data:image/')) {
      return Response.json({ ok: false, error: 'Tanda tangan penerima wajib diisi.' }, { status: 400 });
    }
    if (deliveryNotePhoto.length > 1_500_000 || receiverSignature.length > 1_500_000) {
      return Response.json({ ok: false, error: 'Ukuran foto/tanda tangan terlalu besar (maks 1,5 MB).' }, { status: 400 });
    }

    const rows = (await supa.select('purchase_orders', `id=eq.${encodeURIComponent(id)}&select=*&limit=1`)) || [];
    const poRow = rows[0];
    if (!poRow) {
      return Response.json({ ok: false, error: 'Purchase Order tidak ditemukan.' }, { status: 404 });
    }
    if (poRow.status === 'PROCESSED' || poRow.status === 'CANCELLED') {
      return Response.json({ ok: false, error: `PO ${poRow.po_number} sudah berstatus ${poRow.status}.` }, { status: 409 });
    }
    if (body.po_number && String(body.po_number).trim() !== String(poRow.po_number).trim()) {
      return Response.json({ ok: false, error: 'Nomor PO tidak cocok.' }, { status: 400 });
    }

    let warehouseName = '';
    if (body.warehouse_id) {
      const whRows =
        (await supa.select(
          'warehouses',
          `id=eq.${encodeURIComponent(String(body.warehouse_id))}&select=accurate_warehouse&limit=1`
        )) || [];
      warehouseName = String(whRows[0]?.accurate_warehouse || '').trim();
    }
    if (!warehouseName && body.warehouse_name) {
      warehouseName = String(body.warehouse_name).trim();
    }
    if (!warehouseName) {
      warehouseName = 'BUPR';
    }

    const ctx = await supa.rpc('worker_context');
    const settings = ctx?.settings || {};
    try {
      const result = await receiveSolarPurchaseOrder({
        supa,
        accurate,
        settings,
        poRow,
        input: {
          quantity,
          warehouse_name: warehouseName,
          trans_date: body.trans_date ? String(body.trans_date).slice(0, 10) : null,
          delivery_note_no: deliveryNoteNo,
          delivery_note_photo: deliveryNotePhoto,
          receiver_signature: receiverSignature,
          received_by_name: String(auth.profile.name || auth.profile.username || '').trim(),
          notes: body.notes ? String(body.notes).trim() : '',
        },
        actorId: auth.profile.id,
      });

      return Response.json({ ok: true, ...result });
    } catch (err) {
      const errMsg = err?.message || 'Gagal mengirim Receive Item ke Accurate.';
      try {
        await supa.rpc('worker_log', {
          p_job_name: 'receive_po',
          p_level: 'error',
          p_message: errMsg,
          p_details: {
            po_number: poRow.po_number,
            status: err?.status || 500,
            kind: err?.kind || 'error',
          },
          p_actor_id: auth.profile.id,
        });
      } catch {
        // Jangan timpa pesan error utama jika logging gagal
      }
      const statusCode = err?.status && err.status >= 400 ? err.status : 502;
      return Response.json({ ok: false, error: errMsg }, { status: statusCode });
    }
  }

  return Response.json({ ok: false, error: 'Endpoint PO tidak ditemukan.' }, { status: 404 });
}
