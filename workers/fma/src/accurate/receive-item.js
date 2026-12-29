/**
 * Tarik Receive Item (penerimaan solar) dari Accurate Online & rekonsiliasi 35 hari (02.15 WIB).
 *
 * KONTEKS PROSES BISNIS (HANDOVER):
 * - PENTING: filter.lastUpdate di API Accurate mengharapkan format WIB "dd/MM/yyyy HH:mm:ss",
 *   BUKAN ISO UTC ("2026-...Z"). Karena itu cursor selalu lewat formatWibDateTime().
 * - Status RI dari Accurate Online bernilai bahasa Indonesia ("DITERIMA", "DIFAKTUR", dll.),
 *   bukan hanya "APPROVED"/"DISETUJUI". Pastikan fma.warehouse_current_stock ikut mengenali
 *   status tersebut (lihat db/fma/003_trigger_dan_kalkulasi.sql).
 * - Penambahan solar lewat Purchase Invoice langsung atau ADJUSTMENT_IN tidak muncul di RI,
 *   tetapi tetap tercermin pada snapshot stok (/item/get-stock.do).
 */

import { formatWibDate } from './item-adjustment.js';

export function formatWibDateTime(isoOrDate) {
  const raw = String(isoOrDate || '');
  if (/^\d{2}\/\d{2}\/\d{4}/.test(raw)) return raw;
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return raw;
  const wib = new Date(dt.getTime() + 7 * 3600 * 1000);
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = wib.getUTCFullYear();
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mi = String(wib.getUTCMinutes()).padStart(2, '0');
  const ss = String(wib.getUTCSeconds()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss}`;
}

export function parseWibDateToIso(ddmmyyyy) {
  const m = String(ddmmyyyy || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function extractSolarLinesFromRiDetail(detail, itemNo) {
  const ri = detail?.d || detail?.r || detail || {};
  const lines = Array.isArray(ri.detailItem) ? ri.detailItem : [];
  const transDate = parseWibDateToIso(ri.transDate) || ri.transDateIso || new Date().toISOString().slice(0, 10);
  const status = String(ri.statusName || ri.status || 'APPROVED').toUpperCase();

  return lines
    .filter((line) => String(line?.item?.no || line?.itemNo || '').toUpperCase() === String(itemNo).toUpperCase())
    .map((line, idx) => ({
      ri_id: String(ri.id),
      ri_no: String(ri.number || ''),
      line_no: Number(line.seq || line.lineNo || idx + 1),
      trans_date: transDate,
      warehouse_name: String(line?.warehouse?.name || line?.warehouseName || ''),
      item_no: String(line?.item?.no || line?.itemNo || itemNo),
      qty_liter: Number(line.quantity || 0),
      status,
      last_update: ri.lastUpdate || null,
      raw_payload: line,
    }));
}

export async function syncReceiveItems({ supa, accurate, settings, syncState, nowFn = () => Date.now() }) {
  const itemNo = settings?.item_no || 'SOLAR';
  const cursor = syncState?.receive_items?.cursor || null;
  const query = {
    fields: 'id,number,transDate,lastUpdate,statusName',
    'sp.pageSize': '50',
  };

  if (cursor) {
    query['filter.lastUpdate.op'] = 'GREATER_EQUAL_THAN';
    query['filter.lastUpdate.val[0]'] = formatWibDateTime(cursor);
  } else if (settings?.ri_start_date) {
    const [yyyy, mm, dd] = String(settings.ri_start_date).split('-');
    query['filter.transDate.op'] = 'GREATER_EQUAL_THAN';
    query['filter.transDate.val[0]'] = `${dd}/${mm}/${yyyy}`;
  }

  const listRes = await accurate.callApi('/receive-item/list.do', { method: 'GET', query });
  const headers = Array.isArray(listRes?.d) ? listRes.d : [];
  const rowsToUpsert = [];
  let maxLastUpdate = cursor;

  for (const h of headers) {
    const detail = await accurate.callApi('/receive-item/detail.do', {
      method: 'GET',
      query: { id: String(h.id) },
    });
    const solarLines = extractSolarLinesFromRiDetail(detail, itemNo);
    rowsToUpsert.push(...solarLines);
    if (h.lastUpdate && (!maxLastUpdate || String(h.lastUpdate) > String(maxLastUpdate))) {
      maxLastUpdate = String(h.lastUpdate);
    }
  }

  let upserted = 0;
  if (rowsToUpsert.length > 0) {
    upserted = await supa.rpc('worker_upsert_receipts', { p_rows: rowsToUpsert });
  }

  await supa.rpc('worker_set_state', {
    p_job_name: 'receive_items',
    p_cursor: maxLastUpdate || formatWibDateTime(nowFn()),
    p_meta: { checked: headers.length, upserted },
    p_ok: true,
  });

  return { checked: headers.length, upserted };
}

export async function reconcileRecentReceipts({ supa, accurate, nowFn = () => Date.now() }) {
  const sinceMs = nowFn() - 35 * 24 * 3600 * 1000;
  const sinceWib = formatWibDate(sinceMs);
  const sinceIso = parseWibDateToIso(sinceWib);

  const listRes = await accurate.callApi('/receive-item/list.do', {
    method: 'GET',
    query: {
      fields: 'id,number,transDate',
      'filter.transDate.op': 'GREATER_EQUAL_THAN',
      'filter.transDate.val[0]': sinceWib,
      'sp.pageSize': '200',
    },
  });

  const keepIds = (Array.isArray(listRes?.d) ? listRes.d : []).map((r) => String(r.id));
  const pruned = await supa.rpc('worker_prune_receipts', {
    p_keep_ri_ids: keepIds,
    p_since_date: sinceIso,
  });

  await supa.rpc('worker_log', {
    p_job_name: 'reconcile_daily',
    p_level: 'info',
    p_message: `Rekonsiliasi RI 35 hari selesai: ${pruned} baris dihapus.`,
    p_details: { keepCount: keepIds.length, pruned },
  });

  return { keepCount: keepIds.length, pruned };
}
