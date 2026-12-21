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

  return { warehousesFound: warehouses.length, updated };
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

  return { departments: depts, warehouses: whs };
}
