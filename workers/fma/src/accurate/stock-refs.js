/**
 * Snapshot stok per gudang (`item/get-stock.do`) & tarik daftar departemen/gudang Accurate.
 */

export async function syncStockSnapshots({ supa, accurate, settings }) {
  const itemNo = settings?.item_no || 'SOLAR';
  const res = await accurate.callApi('/item/get-stock.do', {
    method: 'GET',
    query: { no: itemNo },
  });

  const data = res?.d || {};
  const warehouses = Array.isArray(data.warehouseStock)
    ? data.warehouseStock
    : Array.isArray(data.detailWarehouseData)
      ? data.detailWarehouseData
      : [];

  let updated = 0;
  for (const wh of warehouses) {
    const whName = wh.warehouseName || wh.name || '';
    const stock = Number(wh.quantity ?? wh.balance ?? wh.stock ?? 0);
    if (!whName) continue;
    const n = await supa.rpc('worker_set_accurate_stock', {
      p_warehouse_name: String(whName),
      p_stock: stock,
    });
    updated += Number(n || 0);
  }

  let warehousesFound = warehouses.length;
  if (warehousesFound === 0) {
    const localWhs = (await supa.select('warehouses', 'is_active=eq.true&select=accurate_warehouse')) || [];
    for (const row of localWhs) {
      const whName = String(row?.accurate_warehouse || '').trim();
      if (!whName) continue;
      warehousesFound += 1;
      const whRes = await accurate.callApi('/item/get-stock.do', {
        method: 'GET',
        query: { no: itemNo, warehouseName: whName },
      });
      const stock = Number(whRes?.d?.availableStock ?? 0);
      const n = await supa.rpc('worker_set_accurate_stock', {
        p_warehouse_name: whName,
        p_stock: stock,
      });
      updated += Number(n || 0);
    }
  }

  return { warehousesFound, updated };
}

export async function syncAccurateRefs({ supa, accurate }) {
  const [deptRes, whRes] = await Promise.all([
    accurate.callApi('/department/list.do', {
      method: 'GET',
      query: { fields: 'id,name,no', 'sp.pageSize': '200' },
    }),
    accurate.callApi('/warehouse/list.do', {
      method: 'GET',
      query: { fields: 'id,name,description', 'sp.pageSize': '200' },
    }),
  ]);

  const depts = (Array.isArray(deptRes?.d) ? deptRes.d : []).map((d) => ({
    name: String(d.name || ''),
    code: d.no ? String(d.no) : String(d.id || ''),
  }));
  const whs = (Array.isArray(whRes?.d) ? whRes.d : []).map((w) => ({
    name: String(w.name || ''),
    code: String(w.id || ''),
  }));

  await supa.rpc('worker_save_refs', { p_ref_type: 'department', p_items: depts });
  await supa.rpc('worker_save_refs', { p_ref_type: 'warehouse', p_items: whs });

  let vendors = [];
  try {
    const vendorRes = await accurate.callApi('/vendor/list.do', {
      method: 'GET',
      query: { fields: 'id,name,vendorNo', 'sp.pageSize': '200' },
    });
    vendors = (Array.isArray(vendorRes?.d) ? vendorRes.d : [])
      .map((v) => ({
        name: String(v.name || ''),
        code: String(v.vendorNo || v.no || v.id || ''),
      }))
      .filter((v) => v.name);
    if (vendors.length > 0) {
      await supa.rpc('worker_save_refs', { p_ref_type: 'vendor', p_items: vendors });
    }
  } catch {
    // Non-fatal: scope vendor_view mungkin belum diaktifkan di token Accurate
  }

  return { departments: depts, warehouses: whs, vendors };
}
