import { createSupabaseClient } from './supabase.js';
import { createAccurateClient } from './accurate/client.js';
import { processIaQueue } from './accurate/item-adjustment.js';
import { reconcileRecentReceipts, syncReceiveItems } from './accurate/receive-item.js';
import { syncStockSnapshots } from './accurate/stock-refs.js';
import { handleSyncRun } from './routes/sync.js';
import {
  handleAccurateRefs,
  handleAccurateTest,
  handlePreviewIa,
  handlePreviewRi,
} from './routes/accurate.js';
import { handleAdminUsers } from './routes/admin-users.js';

export function getWibClock(epochMs = Date.now()) {
  const wib = new Date(epochMs + 7 * 3600 * 1000);
  return {
    hour: wib.getUTCHours(),
    minute: wib.getUTCMinutes(),
  };
}

export async function runScheduledTasks(env, { scheduledTime = Date.now(), deps = {} } = {}) {
  const supa = deps.supa || createSupabaseClient(env);
  const accurate = deps.accurate || createAccurateClient(env);
  const ctx = await supa.rpc('worker_context');
  const settings = ctx?.settings || {};
  const syncState = ctx?.sync_state || {};
  const { hour, minute } = getWibClock(scheduledTime);

  const summary = { hour, minute, ia: null, ri: null, stock: null, reconcile: null };

  // Tiap 1 menit: kirim antrean Item Adjustment
  summary.ia = await processIaQueue({ supa, accurate, settings });

  // Tiap 5 menit: tarik Receive Item
  if (minute % 5 === 0) {
    summary.ri = await syncReceiveItems({ supa, accurate, settings, syncState });
  }

  // Tiap 15 menit: snapshot stok per gudang
  if (minute % 15 === 0) {
    summary.stock = await syncStockSnapshots({ supa, accurate, settings });
  }

  // Pukul 02.15 WIB: rekonsiliasi RI 35 hari & bersih log > 90 hari
  if (hour === 2 && minute === 15) {
    summary.reconcile = await reconcileRecentReceipts({ supa, accurate });
  }

  return summary;
}

export function createWorkerHandler(deps = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);

      if (request.method === 'GET' && url.pathname === '/api/sehat') {
        return Response.json(
          {
            ok: true,
            service: 'abadiops-fma',
            site: 'BUPR',
            hasSupabase: Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY),
            hasAccurate: Boolean(env.ACCURATE_API_TOKEN && env.ACCURATE_API_SECRET),
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      if (url.pathname.startsWith('/api/')) {
        const supa = deps.supa || createSupabaseClient(env);
        const accurate = deps.accurate || createAccurateClient(env);
        const clients = { supa, accurate };

        try {
          if (request.method === 'POST' && url.pathname === '/api/sync/run') {
            return await handleSyncRun(request, env, clients);
          }
          if (request.method === 'POST' && url.pathname === '/api/accurate/test') {
            return await handleAccurateTest(request, env, clients);
          }
          if (request.method === 'GET' && url.pathname === '/api/accurate/refs') {
            return await handleAccurateRefs(request, env, clients);
          }
          if (request.method === 'POST' && url.pathname === '/api/accurate/preview-ia') {
            return await handlePreviewIa(request, env, clients);
          }
          if (request.method === 'POST' && url.pathname === '/api/accurate/preview-ri') {
            return await handlePreviewRi(request, env, clients);
          }
          if (url.pathname === '/api/admin/users' || url.pathname.startsWith('/api/admin/users/')) {
            return await handleAdminUsers(request, env, clients);
          }
          return Response.json({ ok: false, error: 'Endpoint tidak ditemukan.' }, { status: 404 });
        } catch (err) {
          return Response.json(
            { ok: false, error: err.message || 'Terjadi kesalahan pada server Worker.' },
            { status: err.status && err.status >= 400 ? err.status : 500 }
          );
        }
      }

      return env.ASSETS.fetch(request);
    },

    async scheduled(event, env, ctx) {
      ctx.waitUntil(runScheduledTasks(env, { scheduledTime: event.scheduledTime || Date.now(), deps }));
    },
  };
}

export default createWorkerHandler();
