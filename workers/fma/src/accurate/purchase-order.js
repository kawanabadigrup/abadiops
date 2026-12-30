/**
 * Integrasi Purchase Order (PO) Solar & Receive Item (RI) terikat PO di Accurate Online.
 *
 * KONTEKS PROSES BISNIS:
 * - Daftar PO disaring KHUSUS yang memuat barang solar (settings.item_no, default "100001").
 * - Admin dapat membuat PO baru langsung dari LMA (+ Buat PO Solar) dengan format nomor
 *   "LMA - FUEL - PO.YYYY.MM.NNNNN".
 * - Pengawas Fuel / Admin melakukan Receive dari daftar PO Solar yang otomatis mengirim
 *   Receive Item (/receive-item/save.do) terikat pada purchaseOrderNumber tersebut dengan
 *   format nomor "LMA - FUEL - RI.YYYY.MM.NNNNN".
 */
import { formatWibDate, formatWibYearMonth } from './item-adjustment.js';
import { formatWibDateTime, parseWibDateToIso } from './receive-item.js';
import { syncStockSnapshots } from './stock-refs.js';

function normalizeDocPrefix(prefix) {
  const raw = String(prefix || '').trim();
  if (!raw || /^LMA$/i.test(raw) || /^LMA\s+-$/i.test(raw)) {
    return 'LMA - FUEL - ';
  }
  if (/^LMA\b/i.test(raw)) {
    if (/\s-$/.test(raw)) return `${raw} `;
    if (/[\s.-]$/.test(raw)) return raw;
    return `${raw} - `;
  }
  return `LMA - ${raw}`;
}

export function formatPoNumber(prefix, seq, dateOrNow = Date.now()) {
  const lead = normalizeDocPrefix(prefix);
  const ym = formatWibYearMonth(dateOrNow);
  const n = String(Math.max(1, Number(seq) || 1)).padStart(5, '0');
  return `${lead}PO.${ym}.${n}`;
}

export function formatRiNumber(prefix, seq, dateOrNow = Date.now()) {
  const lead = normalizeDocPrefix(prefix);
  const ym = formatWibYearMonth(dateOrNow);
  const n = String(Math.max(1, Number(seq) || 1)).padStart(5, '0');
  return `${lead}RI.${ym}.${n}`;
}

export function normalizePoStatus(statusName, qtyOrdered = 0, qtyReceived = 0) {
  const s = String(statusName || '').toLowerCase();
  if (s.includes('cancel') || s.includes('batal')) return 'CANCELLED';
  if (s.includes('partial') || s.includes('sebagian')) return 'PARTIAL';
  if (
    s.includes('processed') ||
    s.includes('terproses') ||
    s.includes('selesai') ||
    s.includes('closed') ||
    s.includes('ditutup')
  ) {
    return 'PROCESSED';
  }
  if (qtyOrdered > 0 && qtyReceived >= qtyOrdered) return 'PROCESSED';
  if (qtyReceived > 0 && qtyReceived < qtyOrdered) return 'PARTIAL';
  return 'WAITING';
}

export function extractSolarPoFromDetail(detail, itemNo = '100001') {
  const po = detail?.d || detail?.r || detail || {};
  const lines = Array.isArray(po.detailItem) ? po.detailItem : [];
  const target = String(itemNo || '100001').toUpperCase();
  const solarLines = lines.filter(
    (line) => String(line?.item?.no || line?.itemNo || '').toUpperCase() === target
  );
  if (solarLines.length === 0) return null;

  const qtyOrdered = solarLines.reduce((acc, l) => acc + Number(l.quantity || 0), 0);
  const qtyReceived = solarLines.reduce(
    (acc, l) => acc + Number(l.deliveredQuantity ?? l.receivedQuantity ?? l.quantityReceived ?? 0),
    0
  );
  const firstLine = solarLines[0] || {};
  const unitPrice = firstLine.unitPrice !== undefined && firstLine.unitPrice !== null
    ? Number(firstLine.unitPrice)
    : null;
  const totalAmount = po.totalAmount !== undefined && po.totalAmount !== null
    ? Number(po.totalAmount)
    : unitPrice !== null
      ? unitPrice * qtyOrdered
      : null;
  const statusName = String(po.statusName || po.status || 'Waiting on Process');
  const transDate =
    parseWibDateToIso(po.transDate) ||
    (typeof po.transDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(po.transDate)
      ? po.transDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10));

  const allItems = lines.map((l) => {
    const no = String(l?.item?.no || l?.itemNo || '');
    return {
      item_no: no,
      item_name: String(l?.item?.name || l?.detailName || no || '-'),
      quantity: Number(l?.quantity || 0),
      unit_name: String(l?.itemUnit?.name || l?.unitName || l?.item?.unit1?.name || 'PCS'),
      department_name: String(l?.department?.name || l?.departmentName || ''),
    };
  });

  const departmentName = String(firstLine?.department?.name || firstLine?.departmentName || '');

  return {
    accurate_po_id: po.id ? String(po.id) : null,
    po_number: String(po.number || ''),
    trans_date: transDate,
    vendor_no: String(po?.vendor?.vendorNo || po?.vendor?.no || po.vendorNo || ''),
    vendor_name: String(po?.vendor?.name || po.vendorName || ''),
    description: String(po.description || ''),
    item_no: String(firstLine?.item?.no || firstLine?.itemNo || itemNo),
    qty_ordered: qtyOrdered,
    qty_received: qtyReceived,
    unit_price: unitPrice,
    total_amount: totalAmount,
    status: normalizePoStatus(statusName, qtyOrdered, qtyReceived),
    status_name: statusName,
    source: 'accurate',
    raw_payload: {
      id: po.id,
      number: po.number,
      statusName,
      detailCount: solarLines.length,
      department_name: departmentName,
      items: allItems,
    },
  };
}

export async function syncSolarPurchaseOrders({
  supa,
  accurate,
  settings,
  syncState = {},
  useCursor = false,
  pageSize = 25,
  nowFn = () => Date.now(),
}) {
  const itemNo = settings?.item_no || '100001';
  const cursor = useCursor ? syncState?.purchase_orders?.cursor || null : null;
  const query = {
    fields: 'id,number,transDate,lastUpdate,statusName,vendor,description,totalAmount',
    'sp.pageSize': String(pageSize),
    'sp.sort': 'transDate|desc',
  };

  if (cursor) {
    query['filter.lastUpdate.op'] = 'GREATER_EQUAL_THAN';
    query['filter.lastUpdate.val[0]'] = formatWibDateTime(cursor);
  }

  const listRes = await accurate.callApi('/purchase-order/list.do', {
    method: 'GET',
    query,
  });

  const headers = Array.isArray(listRes?.d) ? listRes.d : [];
  const rowsToUpsert = [];
  let maxLastUpdate = cursor;

  for (const h of headers) {
    if (!h?.id) continue;
    const detail = await accurate.callApi('/purchase-order/detail.do', {
      method: 'GET',
      query: { id: String(h.id) },
    });
    const parsed = extractSolarPoFromDetail(detail, itemNo);
    if (parsed && parsed.po_number) {
      rowsToUpsert.push(parsed);
    }
    if (h.lastUpdate && (!maxLastUpdate || String(h.lastUpdate) > String(maxLastUpdate))) {
      maxLastUpdate = String(h.lastUpdate);
    }
  }

  let upserted = 0;
  if (rowsToUpsert.length > 0) {
    upserted = Number((await supa.rpc('worker_upsert_purchase_orders', { p_rows: rowsToUpsert })) || 0);
  }

  if (useCursor || !syncState?.purchase_orders?.cursor) {
    await supa.rpc('worker_set_state', {
      p_job_name: 'purchase_orders',
      p_cursor: maxLastUpdate || formatWibDateTime(nowFn()),
      p_meta: { checked: headers.length, solarFound: rowsToUpsert.length, upserted },
      p_ok: true,
    });
  }

  return {
    checked: headers.length,
    solarFound: rowsToUpsert.length,
    upserted,
  };
}

export function buildCreatePoPayload({
  vendorNo,
  itemNo,
  quantity,
  unitPrice,
  transDate,
  description,
  poNumber,
  projectNo,
  branchName,
}) {
  const form = {
    vendorNo: String(vendorNo || '').trim(),
    transDate: formatWibDate(transDate || Date.now()),
    description: String(description || `Pembelian Fuel ${quantity} L`).trim(),
    'detailItem[0].itemNo': String(itemNo || '100001'),
    'detailItem[0].quantity': String(quantity),
  };
  if (poNumber) {
    form.number = String(poNumber);
  }
  if (unitPrice !== undefined && unitPrice !== null && Number(unitPrice) > 0) {
    form['detailItem[0].unitPrice'] = String(unitPrice);
  }
  if (projectNo) {
    form['detailItem[0].projectNo'] = String(projectNo);
  }
  if (branchName) {
    form.branchName = String(branchName);
  }
  return form;
}

export function buildReceiveItemFromPoPayload({
  vendorNo,
  poNumber,
  itemNo,
  quantity,
  warehouseName,
  departmentName,
  transDate,
  deliveryNoteNo,
  description,
  riNumber,
  projectNo,
  branchName,
}) {
  const sj = String(deliveryNoteNo || '').trim();
  const defaultDesc = sj
    ? `Receive PO ${poNumber} · SJ ${sj} (${quantity} L)`
    : `Receive PO ${poNumber} (${quantity} L)`;
  const form = {
    vendorNo: String(vendorNo || '').trim(),
    transDate: formatWibDate(transDate || Date.now()),
    description: String(description || defaultDesc).trim(),
    'detailItem[0].itemNo': String(itemNo || '100001'),
    'detailItem[0].quantity': String(quantity),
    'detailItem[0].warehouseName': String(warehouseName || 'BUPR'),
    'detailItem[0].purchaseOrderNumber': String(poNumber || ''),
  };
  if (departmentName) {
    form['detailItem[0].departmentName'] = String(departmentName).trim();
  }
  if (riNumber) {
    form.number = String(riNumber);
  }
  if (sj) {
    form.receiveNumber = sj;
  }
  if (projectNo) {
    form['detailItem[0].projectNo'] = String(projectNo);
  }
  if (branchName) {
    form.branchName = String(branchName);
  }
  return form;
}

export async function createSolarPurchaseOrder({ supa, accurate, settings, input, actorId }) {
  const itemNo = settings?.item_no || '100001';
  const transDateIso = input.trans_date || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const seq = Number((await supa.rpc('next_lma_po_seq')) || 1);
  const poNumber = formatPoNumber(settings?.ia_number_prefix, seq, `${transDateIso}T05:00:00Z`);

  const form = buildCreatePoPayload({
    vendorNo: input.vendor_no,
    itemNo,
    quantity: input.quantity,
    unitPrice: input.unit_price,
    transDate: `${transDateIso}T05:00:00Z`,
    description: input.description,
    poNumber,
    projectNo: settings?.project_no || '',
    branchName: settings?.branch_name || '',
  });

  const saved = await accurate.callApi('/purchase-order/save.do', {
    method: 'POST',
    form,
  });

  const poId = saved?.r?.id ?? saved?.d?.id ?? null;
  const savedNo = saved?.r?.number ?? saved?.d?.number ?? poNumber;
  const savedTotal = saved?.r?.totalAmount ?? saved?.d?.totalAmount ?? (input.unit_price ? Number(input.unit_price) * Number(input.quantity) : null);

  const [row] =
    (await supa.insert('purchase_orders', {
      accurate_po_id: poId ? String(poId) : null,
      po_number: String(savedNo),
      trans_date: transDateIso,
      vendor_no: String(input.vendor_no),
      vendor_name: String(input.vendor_name || input.vendor_no),
      description: form.description,
      item_no: itemNo,
      qty_ordered: Number(input.quantity),
      qty_received: 0,
      unit_price: input.unit_price ? Number(input.unit_price) : null,
      total_amount: savedTotal !== null ? Number(savedTotal) : null,
      status: 'WAITING',
      status_name: 'Waiting on Process',
      source: 'lma',
      created_by: actorId || null,
      raw_payload: saved?.r || saved?.d || {},
    })) || [];

  await supa.rpc('worker_log', {
    p_job_name: 'create_po',
    p_level: 'info',
    p_message: `PO Solar dibuat: ${savedNo} (${input.quantity} L).`,
    p_details: { po_number: savedNo, accurate_po_id: poId, quantity: input.quantity },
    p_actor_id: actorId || null,
  });

  return row;
}

export async function receiveSolarPurchaseOrder({ supa, accurate, settings, poRow, input, actorId }) {
  const itemNo = poRow.item_no || settings?.item_no || '100001';
  const transDateIso = input.trans_date || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const seq = Number((await supa.rpc('next_lma_ri_seq')) || 1);
  const riNumber = formatRiNumber(settings?.ia_number_prefix, seq, `${transDateIso}T05:00:00Z`);
  const quantity = Number(input.quantity);
  const warehouseName = String(input.warehouse_name || 'BUPR');

  // Tentukan Department secara dinamis (wajib diisi pada Receive Item di Accurate):
  // 1) input / cache raw_payload PO, 2) detail PO live dari Accurate, 3) RI terbaru di fma.fuel_receipts.
  const cachedItems = Array.isArray(poRow.raw_payload?.items) ? poRow.raw_payload.items : [];
  const cachedSolarLine = cachedItems.find(
    (it) => String(it?.item_no || '').toUpperCase() === String(itemNo).toUpperCase()
  );
  let departmentName = String(
    input.department_name || poRow.raw_payload?.department_name || cachedSolarLine?.department_name || ''
  ).trim();

  if (!departmentName && poRow.accurate_po_id) {
    try {
      const poDetail = await accurate.callApi('/purchase-order/detail.do', {
        method: 'GET',
        query: { id: String(poRow.accurate_po_id) },
      });
      const parsedPo = extractSolarPoFromDetail(poDetail, itemNo);
      if (parsedPo?.raw_payload?.department_name) {
        departmentName = String(parsedPo.raw_payload.department_name).trim();
      }
    } catch {
      // Lanjut fallback ke riwayat RI
    }
  }

  if (!departmentName) {
    try {
      const recentReceipts =
        (await supa.select('fuel_receipts', 'select=raw_payload&order=trans_date.desc,created_at.desc&limit=10')) || [];
      for (const r of recentReceipts) {
        const d = String(r?.raw_payload?.department?.name || '').trim();
        if (d) {
          departmentName = d;
          break;
        }
      }
    } catch {
      // Biarkan kosong jika tidak tersedia
    }
  }

  const form = buildReceiveItemFromPoPayload({
    vendorNo: poRow.vendor_no,
    poNumber: poRow.po_number,
    itemNo,
    quantity,
    warehouseName,
    departmentName,
    transDate: `${transDateIso}T05:00:00Z`,
    deliveryNoteNo: input.delivery_note_no || '',
    description: input.notes || '',
    riNumber,
    projectNo: settings?.project_no || '',
    branchName: settings?.branch_name || '',
  });

  const saved = await accurate.callApi('/receive-item/save.do', {
    method: 'POST',
    form,
  });

  const riId = saved?.r?.id ?? saved?.d?.id ?? `lma-${riNumber}`;
  const savedRiNo = saved?.r?.number ?? saved?.d?.number ?? riNumber;
  const receivedAtIso = new Date().toISOString();
  const receiveProof = {
    delivery_note_no: String(input.delivery_note_no || '').trim(),
    delivery_note_photo: String(input.delivery_note_photo || ''),
    receiver_signature: String(input.receiver_signature || ''),
    received_by_name: String(input.received_by_name || '').trim(),
    warehouse_name: warehouseName,
    notes: String(input.notes || '').trim(),
    received_at: receivedAtIso,
  };

  // Langsung masukkan ke fma.fuel_receipts agar stok LMA langsung bertambah tanpa menunggu cron RI
  await supa.rpc('worker_upsert_receipts', {
    p_rows: [
      {
        ri_id: String(riId),
        ri_no: String(savedRiNo),
        line_no: 1,
        trans_date: transDateIso,
        warehouse_name: warehouseName,
        item_no: itemNo,
        qty_liter: quantity,
        status: 'DITERIMA',
        last_update: receivedAtIso,
        raw_payload: {
          po_number: poRow.po_number,
          source: 'lma_receive_po',
          notes: receiveProof.notes,
          receive_proof: receiveProof,
        },
      },
    ],
  });

  // Perbarui progres penerimaan PO
  let nextQtyReceived = Number(poRow.qty_received || 0) + quantity;
  let nextStatus = normalizePoStatus('', Number(poRow.qty_ordered || 0), nextQtyReceived);
  let nextStatusName =
    nextStatus === 'PROCESSED'
      ? 'Processed'
      : nextStatus === 'PARTIAL'
        ? 'Partially Processed'
        : 'Waiting on Process';

  let refreshedRaw = null;
  if (poRow.accurate_po_id) {
    try {
      const detail = await accurate.callApi('/purchase-order/detail.do', {
        method: 'GET',
        query: { id: String(poRow.accurate_po_id) },
      });
      const refreshed = extractSolarPoFromDetail(detail, itemNo);
      if (refreshed) {
        nextQtyReceived = Math.max(nextQtyReceived, Number(refreshed.qty_received || 0));
        nextStatus = refreshed.status;
        nextStatusName = refreshed.status_name;
        refreshedRaw = refreshed.raw_payload || null;
      }
    } catch {
      // Gunakan hasil kalkulasi lokal jika refresh detail PO gagal sementara
    }
  }

  const prevRaw = poRow.raw_payload && typeof poRow.raw_payload === 'object' ? poRow.raw_payload : {};
  const [updatedPo] =
    (await supa.update('purchase_orders', `id=eq.${encodeURIComponent(poRow.id)}`, {
      qty_received: nextQtyReceived,
      status: nextStatus,
      status_name: nextStatusName,
      last_received_at: receivedAtIso,
      last_received_by: actorId || null,
      last_ri_no: String(savedRiNo),
      raw_payload: { ...prevRaw, ...(refreshedRaw || {}), receive_proof: receiveProof },
      updated_at: receivedAtIso,
    })) || [];

  // Segarkan snapshot stok Accurate langsung agar K4 langsung cocok
  let stockSync = null;
  try {
    stockSync = await syncStockSnapshots({ supa, accurate, settings });
  } catch {
    stockSync = null;
  }

  await supa.rpc('worker_log', {
    p_job_name: 'receive_po',
    p_level: 'info',
    p_message: `Receive PO ${poRow.po_number} -> ${savedRiNo} (${quantity} L ke ${warehouseName}).`,
    p_details: {
      po_number: poRow.po_number,
      ri_no: savedRiNo,
      ri_id: riId,
      quantity,
      warehouseName,
    },
    p_actor_id: actorId || null,
  });

  return {
    purchase_order: updatedPo || poRow,
    receive_item: {
      ri_id: String(riId),
      ri_no: String(savedRiNo),
      quantity,
      warehouse_name: warehouseName,
      trans_date: transDateIso,
    },
    stock_sync: stockSync,
  };
}
