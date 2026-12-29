/**
 * ============================================================================
 * KONTEKS HANDOVER — LMA (Logistic Management App, lma.abadiops.com)
 * ============================================================================
 * Arsitektur end-to-end:
 *   PWA Offline-first (pwa/fma/dist) -> Cloudflare Worker (abadiops-fma)
 *     -> Supabase Gedung 1 (schema `fma`)
 *     -> Accurate Online API (host iris.accurate.id, database BUPR)
 *
 * Jadwal cron otomatis (UTC+0, konversi WIB = UTC+7 di getWibClock):
 *   - Tiap 1 menit  : kirim antrean Item Adjustment (ADJUSTMENT_OUT), tarik RI, & snapshot stok
 *   - Tiap 5 menit  : tarik daftar Purchase Order (PO) khusus solar
 *   - 02:15 WIB     : rekonsiliasi RI 35 hari ke belakang
 *
 * Secrets & Env (JANGAN pernah tulis nilainya di repo):
 *   - SUPABASE_URL, SUPABASE_SECRET_KEY
 *   - ACCURATE_API_TOKEN, ACCURATE_API_SECRET
 *
 * Build & Deploy:
 *   1. cd pwa/fma && npm run build
 *   2. cd workers/fma && npx wrangler deploy
 *
 * File inti terkait:
 *   - workers/fma/src/accurate/item-adjustment.js  (kirim IA keluar, prefix "LMA - ")
 *   - workers/fma/src/accurate/receive-item.js     (tarik RI masuk, cursor WIB)
 *   - workers/fma/src/accurate/import-readonly.js  (impor awal read-only & klasifikasi unit)
 *   - workers/fma/src/routes/sync.js               (trigger manual sync RI/IA/stok)
 *   - db/fma/001..003_*.sql                        (tabel, RLS, kalkulasi stok & anomali)
 * ============================================================================
 */
import { createSupabaseClient } from './supabase.js';
import { createAccurateClient } from './accurate/client.js';
import { processIaQueue } from './accurate/item-adjustment.js';
import { reconcileRecentReceipts, syncReceiveItems } from './accurate/receive-item.js';
import { syncSolarPurchaseOrders } from './accurate/purchase-order.js';
import { syncStockSnapshots } from './accurate/stock-refs.js';
import { handleSyncRun } from './routes/sync.js';
import {
  handleAccurateRefs,
  handleAccurateTest,
  handleImportReadOnly,
  handlePreviewIa,
  handlePreviewRi,
} from './routes/accurate.js';
import { handleAdminUsers } from './routes/admin-users.js';
import {
  handleAdminSettings,
  handleAdminSyncLogs,
  handleAdminUnits,
  handleAdminWarehouses,
} from './routes/admin-master.js';
import { handleAuthLogin, handleAuthRefresh, handleGetMe } from './routes/auth.js';
import { handleIssues } from './routes/issues.js';
import { handlePurchaseOrders } from './routes/purchase-orders.js';
import {
  handleDashboard,
  handleGetReceipts,
  handleGetRefs,
  handleMonitoring,
  handleUnitPresets,
} from './routes/overview.js';
import { FMA_OPENAPI_SPEC } from './openapi.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function withCors(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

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

  const summary = { hour, minute, ia: null, ri: null, stock: null, po: null, reconcile: null };

  // Tiap 1 menit: kirim antrean Item Adjustment, tarik Receive Item, & snapshot stok per gudang
  summary.ia = await processIaQueue({ supa, accurate, settings });
  summary.ri = await syncReceiveItems({ supa, accurate, settings, syncState });
  summary.stock = await syncStockSnapshots({ supa, accurate, settings });

  // Tiap 5 menit: tarik daftar PO khusus solar (non-fatal agar tidak mengganggu IA/RI/stok)
  if (minute % 5 === 0) {
    try {
      summary.po = await syncSolarPurchaseOrders({ supa, accurate, settings, pageSize: 20 });
    } catch {
      summary.po = { error: true };
    }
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

      // Alihkan akses browser lama fma.abadiops.com -> lma.abadiops.com (non-API)
      if (
        url.hostname === 'fma.abadiops.com' &&
        !url.pathname.startsWith('/api/') &&
        (request.method === 'GET' || request.method === 'HEAD')
      ) {
        return Response.redirect(`https://lma.abadiops.com${url.pathname}${url.search}`, 301);
      }

      if (url.pathname.startsWith('/api/') && request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      if (request.method === 'GET' && url.pathname === '/api/sehat') {
        return withCors(
          Response.json(
            {
              ok: true,
              service: 'abadiops-fma',
              site: 'BUPR',
              hasSupabase: Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY),
              hasAccurate: Boolean(env.ACCURATE_API_TOKEN && env.ACCURATE_API_SECRET),
            },
            { headers: { 'Cache-Control': 'no-store' } }
          )
        );
      }

      if (request.method === 'GET' && url.pathname === '/api/openapi.json') {
        return withCors(
          Response.json(FMA_OPENAPI_SPEC, { headers: { 'Cache-Control': 'no-store' } })
        );
      }

      if (request.method === 'GET' && (url.pathname === '/api/docs' || url.pathname === '/api/docs/')) {
        const html = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>LMA API Docs — AbadiOps</title>
  </head>
  <body>
    <script id="api-reference" data-url="/api/openapi.json"></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`;
        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }

      if (url.pathname.startsWith('/api/')) {
        const supa = deps.supa || createSupabaseClient(env);
        const accurate = deps.accurate || createAccurateClient(env);
        const clients = { supa, accurate };

        try {
          if (request.method === 'POST' && url.pathname === '/api/auth/login') {
            return withCors(await handleAuthLogin(request, env, clients));
          }
          if (request.method === 'POST' && url.pathname === '/api/auth/refresh') {
            return withCors(await handleAuthRefresh(request, env, clients));
          }
          if (request.method === 'GET' && url.pathname === '/api/me') {
            return withCors(await handleGetMe(request, env, clients));
          }
          if (request.method === 'GET' && url.pathname === '/api/refs') {
            return withCors(await handleGetRefs(request, env, clients));
          }
          const presetMatch = url.pathname.match(/^\/api\/units\/([^/]+)\/presets$/);
          if (request.method === 'GET' && presetMatch) {
            return withCors(await handleUnitPresets(request, env, clients, decodeURIComponent(presetMatch[1])));
          }
          if (request.method === 'GET' && url.pathname === '/api/dashboard') {
            return withCors(await handleDashboard(request, env, clients));
          }
          if (request.method === 'GET' && url.pathname === '/api/monitoring') {
            return withCors(await handleMonitoring(request, env, clients));
          }
          if (request.method === 'GET' && url.pathname === '/api/receipts') {
            return withCors(await handleGetReceipts(request, env, clients));
          }
          if (url.pathname === '/api/purchase-orders' || url.pathname.startsWith('/api/purchase-orders/')) {
            return withCors(await handlePurchaseOrders(request, env, clients));
          }
          if (url.pathname === '/api/issues' || url.pathname.startsWith('/api/issues/')) {
            return withCors(await handleIssues(request, env, clients));
          }
          if (request.method === 'POST' && url.pathname === '/api/sync/run') {
            return withCors(await handleSyncRun(request, env, clients));
          }
          if (request.method === 'POST' && url.pathname === '/api/accurate/test') {
            return withCors(await handleAccurateTest(request, env, clients));
          }
          if (request.method === 'GET' && url.pathname === '/api/accurate/refs') {
            return withCors(await handleAccurateRefs(request, env, clients));
          }
          if (request.method === 'POST' && url.pathname === '/api/accurate/preview-ia') {
            return withCors(await handlePreviewIa(request, env, clients));
          }
          if (request.method === 'POST' && url.pathname === '/api/accurate/preview-ri') {
            return withCors(await handlePreviewRi(request, env, clients));
          }
          if (request.method === 'POST' && url.pathname === '/api/accurate/import-readonly') {
            return withCors(await handleImportReadOnly(request, env, clients));
          }
          if (url.pathname === '/api/admin/users' || url.pathname.startsWith('/api/admin/users/')) {
            return withCors(await handleAdminUsers(request, env, clients));
          }
          if (url.pathname === '/api/admin/units' || url.pathname.startsWith('/api/admin/units/')) {
            return withCors(await handleAdminUnits(request, env, clients));
          }
          if (url.pathname === '/api/admin/warehouses' || url.pathname.startsWith('/api/admin/warehouses/')) {
            return withCors(await handleAdminWarehouses(request, env, clients));
          }
          if (url.pathname === '/api/admin/settings') {
            return withCors(await handleAdminSettings(request, env, clients));
          }
          if (request.method === 'GET' && url.pathname === '/api/admin/sync-logs') {
            return withCors(await handleAdminSyncLogs(request, env, clients));
          }
          return withCors(Response.json({ ok: false, error: 'Endpoint tidak ditemukan.' }, { status: 404 }));
        } catch (err) {
          return withCors(
            Response.json(
              { ok: false, error: err.message || 'Terjadi kesalahan pada server Worker.' },
              { status: err.status && err.status >= 400 ? err.status : 500 }
            )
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
