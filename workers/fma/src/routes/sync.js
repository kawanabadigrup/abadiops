// Endpoint sinkron manual dari UI (K4 & K8), khusus peran pengawas_fuel & admin.
// CATATAN BISNIS: saat mode === 'ri' (tombol "Tarik RI Sekarang" di K4), snapshot stok
// ikut diperbarui dalam satu panggilan agar kolom "Snapshot Accurate" langsung cocok
// dengan "Stok LMA" tanpa harus menunggu jadwal cron 15 menit.
import { requireRole } from '../auth.js';
import { processIaQueue } from '../accurate/item-adjustment.js';
import { syncReceiveItems } from '../accurate/receive-item.js';
import { syncStockSnapshots } from '../accurate/stock-refs.js';

export async function handleSyncRun(request, env, { supa, accurate }) {
  const auth = await requireRole(request, env, supa, ['pengawas_fuel', 'admin']);
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const mode = body.mode || 'all';
  const ctx = await supa.rpc('worker_context');
  const settings = ctx?.settings || {};
  const syncState = ctx?.sync_state || {};
  const result = {};

  if (mode === 'all' || mode === 'ia') {
    result.ia = await processIaQueue({ supa, accurate, settings });
  }
  if (mode === 'all' || mode === 'ri') {
    result.ri = await syncReceiveItems({ supa, accurate, settings, syncState });
  }
  if (mode === 'all' || mode === 'stock' || mode === 'ri') {
    result.stock = await syncStockSnapshots({ supa, accurate, settings });
  }

  await supa.rpc('worker_log', {
    p_job_name: 'manual_sync',
    p_level: 'info',
    p_message: `Sinkron manual (${mode}) dijalankan oleh ${auth.profile.username}.`,
    p_details: result,
    p_actor_id: auth.profile.id,
  });

  return Response.json({ ok: true, mode, result });
}
