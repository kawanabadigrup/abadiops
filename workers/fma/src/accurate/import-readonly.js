/**
 * Tarik data historis & referensi dari Accurate Online secara READ-ONLY (GET saja).
 * Tidak pernah mengirim / mengubah data di Accurate.
 *
 * KONTEKS PROSES BISNIS (HANDOVER):
 * - Kenapa tidak semua departemen Accurate (61) dijadikan unit?
 *   Karena banyak departemen non-unit/kantor. Impor ini menyaring dari histori
 *   Item Adjustment solar (item_no="100001", ADJUSTMENT_OUT, qty>0, bukan
 *   "paket fuel dispensing") sehingga hanya unit yang benar-benar mengisi solar
 *   (26 unit aktif) yang masuk ke tabel fma.units.
 * - Nama asli departemen Accurate disimpan utuh di kolom `accurate_dept` agar
 *   pengiriman balik IA tetap cocok 100%; kolom `code` dirapikan untuk tampilan lapangan.
 * - Format penamaan departemen baru di Accurate agar otomatis terklasifikasi inferUnitFromDept():
 *   EXCAVATOR-<KODE> / EXC... -> EXCA | BDZ... / DZ... / DOZER -> DOZER
 *   DT_<KODE> / DT-<KODE>     -> DT   | TL_ / LV_ / ELF / BUS -> SUPPORT
 * - Kapasitas tangki & min/max L/jam dari sini hanyalah nilai default awal; angka resmi
 *   pabrikan/engineering disesuaikan Admin lewat menu K5 (Master Unit).
 */

import { parseWibDateToIso, syncReceiveItems } from './receive-item.js';
import { syncAccurateRefs, syncStockSnapshots } from './stock-refs.js';

function deterministicUuid(seed) {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  let h3 = 0x811c9dc5;
  let h4 = 0x811c9dc5;
  const s = String(seed);
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 2654435761) >>> 0;
    h3 = Math.imul(h3 ^ (c * 3 + 7), 2246822519) >>> 0;
    h4 = Math.imul(h4 ^ (c * 5 + 13), 3266489917) >>> 0;
  }
  const hex = (n) => n.toString(16).padStart(8, '0');
  const raw = hex(h1) + hex(h2) + hex(h3) + hex(h4);
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-4${raw.slice(13, 16)}-8${raw.slice(17, 20)}-${raw.slice(20, 32)}`;
}

export function inferUnitFromDept(deptName) {
  const dept = String(deptName || '').trim();
  const upper = dept.toUpperCase();
  let group = 'SUPPORT';
  let kind = 'Support';
  let tank = 100;
  let minLph = 5;
  let maxLph = 15;

  if (upper.includes('EXCA') || upper.startsWith('EXC')) {
    group = 'EXCA';
    kind = 'Excavator';
    tank = 400;
    minLph = 18;
    maxLph = 35;
  } else if (upper.includes('DOZER') || upper.startsWith('BDZ') || upper.startsWith('DZ')) {
    group = 'DOZER';
    kind = 'Bulldozer';
    tank = 350;
    minLph = 15;
    maxLph = 30;
  } else if (upper.startsWith('DT_') || upper.startsWith('DT-') || upper.includes('DT ')) {
    group = 'DT';
    kind = 'Dump Truck';
    tank = 350;
    minLph = 10;
    maxLph = 25;
  } else if (upper.startsWith('TL_')) {
    kind = 'Tower Lamp';
    tank = 60;
    minLph = 1;
    maxLph = 5;
  } else if (upper.startsWith('LV_')) {
    kind = 'Light Vehicle';
    tank = 80;
    minLph = 3;
    maxLph = 15;
  } else if (upper.includes('BUS') || upper.includes('ELF')) {
    kind = 'Bus / Elf';
    tank = 120;
    minLph = 5;
    maxLph = 15;
  }

  let code = dept;
  if (dept.includes('_')) {
    const [left, right] = dept.split('_');
    const cleanLeft = left.trim();
    const cleanRight = right.trim();
    if (/^(EXCAVATOR|DT|LV|TL)$/i.test(cleanLeft)) {
      code = cleanRight.replace(/\s+/g, '');
    } else if (/^EXCAVATOR-/i.test(dept)) {
      code = dept.replace(/^EXCAVATOR-/i, '');
    } else {
      code = cleanLeft.replace(/\s+/g, '');
    }
  } else {
    code = dept.replace(/^EXCAVATOR-/i, '').replace(/\s+/g, '-');
  }

  return {
    code: code.slice(0, 32).toUpperCase(),
    kind,
    display_group: group,
    accurate_dept: dept,
    tank_capacity: tank,
    min_lph: minLph,
    max_lph: maxLph,
  };
}

export function parseHmFromNotes(notes) {
  const m = String(notes || '').match(/(\d+(?:[.,]\d+)?)/);
  if (!m) return 0;
  const num = Number(m[1].replace(',', '.'));
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
}

export async function importAccurateReadOnly({ supa, accurate, settings, syncState, actorId }) {
  const itemNo = settings?.item_no || '100001';

  // 1. Referensi & stok & RI (semuanya GET read-only)
  const refs = await syncAccurateRefs({ supa, accurate });
  const stock = await syncStockSnapshots({ supa, accurate, settings });
  const ri = await syncReceiveItems({ supa, accurate, settings, syncState });

  // 2. Tarik 30 Item Adjustment terbaru untuk item solar
  const iaList = await accurate.callApi('/item-adjustment/list.do', {
    method: 'GET',
    query: {
      fields: 'id,number,transDate,description',
      'sp.pageSize': '30',
      'sp.sort': 'transDate|desc',
    },
  });

  const headers = Array.isArray(iaList?.d) ? iaList.d : [];
  const localUnits = (await supa.select('units', 'select=*')) || [];
  const localWhs = (await supa.select('warehouses', 'is_active=eq.true&select=*')) || [];

  const unitByDept = new Map();
  const unitByCode = new Map();
  for (const u of localUnits) {
    unitByDept.set(String(u.accurate_dept || '').trim().toLowerCase(), u);
    unitByCode.set(String(u.code || '').trim().toUpperCase(), u);
  }
  const whByName = new Map();
  for (const w of localWhs) {
    whByName.set(String(w.accurate_warehouse || '').trim().toLowerCase(), w);
    whByName.set(String(w.name || '').trim().toLowerCase(), w);
  }
  const fallbackWh = localWhs[0] || null;

  const candidateLines = [];
  for (const h of headers.slice(0, 20)) {
    const det = await accurate.callApi('/item-adjustment/detail.do', {
      method: 'GET',
      query: { id: String(h.id) },
    });
    const detailItems = Array.isArray(det?.d?.detailItem) ? det.d.detailItem : [];
    detailItems.forEach((line, idx) => {
      const lineItemNo = String(line?.item?.no || '');
      const adjType = String(line?.itemAdjustmentType || '');
      const notes = String(line?.detailNotes || h.description || '');
      const qty = Number(line?.quantity || 0);
      const dept = String(line?.department?.name || '').trim();
      if (lineItemNo !== String(itemNo) || adjType !== 'ADJUSTMENT_OUT' || qty <= 0 || !dept) return;
      if (notes.toLowerCase().includes('paket fuel dispensing')) return;

      const isoDate = parseWibDateToIso(h.transDate) || new Date().toISOString().slice(0, 10);
      candidateLines.push({
        client_uuid: deterministicUuid(`${h.id}:${line.seq || idx + 1}:${dept}`),
        ia_id: String(h.id),
        ia_no: String(h.number || ''),
        filled_at: `${isoDate}T05:00:00.000Z`, // 12:00 WIB
        qty,
        hm: parseHmFromNotes(notes),
        dept,
        wh_name: String(line?.warehouse?.name || '').trim(),
        notes,
      });
    });
  }

  // Urutkan dari terlama ke terbaru agar HM & L/jam terhitung berurutan
  candidateLines.sort((a, b) => a.filled_at.localeCompare(b.filled_at));

  let createdUnits = 0;
  let importedIssues = 0;
  let skippedIssues = 0;

  for (const row of candidateLines) {
    if (!fallbackWh) break;

    let unit = unitByDept.get(row.dept.toLowerCase());
    if (!unit) {
      const inferred = inferUnitFromDept(row.dept);
      unit = unitByCode.get(inferred.code);
      if (!unit) {
        const insertedUnit = await supa.insert('units', {
          ...inferred,
          initial_hm: row.hm,
          initial_hm_at: '2026-11-01T00:00:00.000Z',
          is_active: true,
        });
        unit = Array.isArray(insertedUnit) ? insertedUnit[0] : insertedUnit;
        unitByCode.set(unit.code, unit);
        createdUnits += 1;
      }
      unitByDept.set(row.dept.toLowerCase(), unit);
    }

    const existing = await supa.select('fuel_issues', `client_uuid=eq.${row.client_uuid}&select=id&limit=1`);
    if (existing && existing.length > 0) {
      skippedIssues += 1;
      continue;
    }

    const wh = whByName.get(row.wh_name.toLowerCase()) || fallbackWh;
    const insertedIssue = await supa.insert('fuel_issues', {
      client_uuid: row.client_uuid,
      unit_id: unit.id,
      warehouse_id: wh.id,
      liter: row.qty,
      hm: row.hm,
      filled_at: row.filled_at,
      notes: `${row.notes} [Accurate ${row.ia_no}]`.trim(),
      created_by: actorId,
      device_id: 'accurate-import-readonly',
    });
    const issueRow = Array.isArray(insertedIssue) ? insertedIssue[0] : insertedIssue;
    if (issueRow?.id) {
      await supa.update('fuel_issues', `id=eq.${issueRow.id}`, {
        status: 'disetujui',
        sync_status: 'synced',
        accurate_ia_no: row.ia_no,
        accurate_ia_id: row.ia_id,
        accurate_synced_at: new Date().toISOString(),
        l1_approved_by: actorId,
        l1_approved_at: row.filled_at,
        l2_approved_by: actorId,
        l2_approved_at: row.filled_at,
      });
      importedIssues += 1;
    }
  }

  const summary = {
    itemNo,
    departmentsCount: refs.departments.length,
    warehousesCount: refs.warehouses.length,
    stockUpdated: stock.updated,
    riUpserted: ri.upserted,
    createdUnits,
    importedIssues,
    skippedIssues,
  };

  await supa.rpc('worker_log', {
    p_job_name: 'accurate_import_readonly',
    p_level: 'info',
    p_message: `Tarik data Accurate (read-only): ${importedIssues} transaksi baru, ${createdUnits} unit baru, stok diperbarui (${stock.updated}).`,
    p_details: summary,
    p_actor_id: actorId,
  });

  return summary;
}
