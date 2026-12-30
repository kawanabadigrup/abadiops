import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAccurateClient, signAccurateTimestamp } from '../../workers/fma/src/accurate/client.js';
import {
  buildItemAdjustmentPayload,
  computeNextRetry,
  formatHmRibuan,
  formatIaNumber,
  formatWibDate,
  processIaQueue,
} from '../../workers/fma/src/accurate/item-adjustment.js';
import { reconcileRecentReceipts, syncReceiveItems } from '../../workers/fma/src/accurate/receive-item.js';
import {
  buildCreatePoPayload,
  buildReceiveItemFromPoPayload,
  extractSolarPoFromDetail,
  formatPoNumber,
  formatRiNumber,
  syncSolarPurchaseOrders,
} from '../../workers/fma/src/accurate/purchase-order.js';
import { syncStockSnapshots } from '../../workers/fma/src/accurate/stock-refs.js';
import { createWorkerHandler, getWibClock } from '../../workers/fma/src/index.js';

const ROOT = resolve(import.meta.dirname, '../..');
const fixture = (name: string) => JSON.parse(readFileSync(resolve(ROOT, 'tests/fma/fixtures', name), 'utf8'));

const TEST_ENV = {
  SUPABASE_URL: 'https://supabase.example.test',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
  ACCURATE_API_TOKEN: 'test-accurate-token',
  ACCURATE_API_SECRET: 'test-accurate-secret',
};

describe('Fase 2: Cloudflare Worker & Integrasi Accurate', () => {
  it('menghitung HMAC-SHA256 hex dan menerapkan rate limiter serial 140 ms + host cache', async () => {
    const sig = await signAccurateTimestamp('1700000000000', 'my-secret');
    expect(sig).toMatch(/^[0-9a-f]{64}$/);

    const sleeps: number[] = [];
    let clock = 1000;
    const calls: string[] = [];

    const client = createAccurateClient(TEST_ENV, {
      minGapMs: 140,
      nowFn: () => clock,
      sleepFn: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      fetchFn: async (url) => {
        calls.push(String(url));
        if (String(url).includes('/api/api-token.do')) {
          return Response.json(fixture('api-token.json'));
        }
        return Response.json({ s: true, d: [] });
      },
    });

    await Promise.all([
      client.callApi('/warehouse/list.do'),
      client.callApi('/department/list.do'),
    ]);

    expect(calls.filter((u) => u.includes('api-token.do'))).toHaveLength(1);
    expect(calls).toHaveLength(3); // 1 api-token.do + 2 api calls
    expect(sleeps.length).toBeGreaterThanOrEqual(2);
    expect(sleeps.every((s) => s === 140)).toBe(true);
  });

  it('memformat tanggal WIB dd/mm/yyyy dan HM ribuan tanpa koma untuk Item Adjustment', () => {
    // 2026-12-17T20:00:00Z = 2026-12-18 03:00:00 WIB -> harus 18/12/2026
    expect(formatWibDate('2026-12-17T20:00:00Z')).toBe('18/12/2026');
    expect(formatHmRibuan(12358)).toBe('12.358');

    const form = buildItemAdjustmentPayload(
      {
        code: 'FMA-0000001',
        unit_code: 'EX01',
        accurate_dept: 'EX01',
        accurate_warehouse: 'Fuel Truck 01',
        liter: 150,
        hm: 12358,
        filled_at: '2026-12-17T20:00:00Z',
      },
      {
        item_no: 'SOLAR',
        adjustment_account_no: '6-1050',
        description_template: 'HM {hm} - {unit} - {code}',
        detail_notes_template: 'HM {hm}',
      }
    );

    expect(form.transDate).toBe('18/12/2026');
    expect(form['detailItem[0].itemAdjustmentType']).toBe('ADJUSTMENT_OUT');
    expect(form['detailItem[0].quantity']).toBe('150');
    expect(form.description).toBe('HM 12.358 - EX01 - FMA-0000001');
    expect(form.number).toBe('LMA - FUEL - IA.2026.12.00001');

    const withCustomPrefix = buildItemAdjustmentPayload(
      {
        code: 'FMA-0000002',
        unit_code: 'EX01',
        accurate_dept: 'EX01',
        accurate_warehouse: 'Fuel Truck 01',
        liter: 50,
        hm: 100,
        filled_at: '2026-12-17T20:00:00Z',
      },
      { ia_number_prefix: 'BUPR-' }
    );
    expect(withCustomPrefix.number).toBe('LMA - BUPR-IA.2026.12.00002');

    expect(formatIaNumber('', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA - FUEL - IA.2026.12.00001');
    expect(formatIaNumber('LMA', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA - FUEL - IA.2026.12.00001');
    expect(formatIaNumber('LMA -', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA - FUEL - IA.2026.12.00001');
    expect(formatIaNumber('LMA - ', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA - FUEL - IA.2026.12.00001');
    expect(formatIaNumber('LMA - FUEL', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA - FUEL - IA.2026.12.00001');
    expect(formatIaNumber('LMA - FUEL -', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA - FUEL - IA.2026.12.00001');
    expect(formatIaNumber('LMA - FUEL - ', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA - FUEL - IA.2026.12.00001');
    expect(formatIaNumber('LMA-', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA-IA.2026.12.00001');
    expect(formatIaNumber('BUPR-', 'FMA-0000001', '2026-12-17T20:00:00Z')).toBe('LMA - BUPR-IA.2026.12.00001');
    // Batas pergantian tahun WIB: 2026-12-31T20:00:00Z = 2027-01-01 03:00 WIB
    expect(formatIaNumber('LMA - FUEL - ', 'FMA-0000225', '2026-12-31T20:00:00Z')).toBe('LMA - FUEL - IA.2027.01.00225');
  });

  it('mencegah IA dobel saat timeout jaringan lewat lookup item-adjustment/list.do', async () => {
    const completed: Array<Record<string, unknown>> = [];
    const mockSupa = {
      async rpc(fn: string, params: Record<string, unknown>) {
        if (fn === 'worker_claim_issues') {
          return [
            {
              id: 'issue-1',
              code: 'FMA-0000002',
              unit_code: 'EX01',
              accurate_dept: 'EX01',
              accurate_warehouse: 'Fuel Truck 01',
              liter: 120,
              hm: 12358,
              filled_at: '2026-12-17T03:00:00Z',
              retry_count: 0,
            },
          ];
        }
        if (fn === 'worker_complete_issue') {
          completed.push(params);
          return {};
        }
        return null;
      },
    };

    const accurate = createAccurateClient(TEST_ENV, {
      initialHost: 'https://zeus.accurate.id',
      minGapMs: 0,
      fetchFn: async (url) => {
        if (String(url).includes('/item-adjustment/save.do')) {
          throw new Error('ETIMEDOUT');
        }
        if (String(url).includes('/item-adjustment/list.do')) {
          return Response.json(fixture('ia-list-found.json'));
        }
        return Response.json({ s: true, d: [] });
      },
    });

    const res = await processIaQueue({
      supa: mockSupa,
      accurate,
      settings: { sync_enabled: true, item_no: 'SOLAR' },
    });

    expect(res).toEqual({ claimed: 1, synced: 1, failed: 0, skipped: false });
    expect(completed[0]).toMatchObject({
      p_issue_id: 'issue-1',
      p_ok: true,
      p_accurate_ia_no: 'IA.2026.12.0002',
      p_accurate_ia_id: '9002',
    });
  });

  it('menghitung backoff retry bertahap 5 -> 15 -> 60 -> 180 -> 360 menit lalu manual', () => {
    const base = 1_700_000_000_000;
    expect(computeNextRetry(0, 'business', base)).toEqual({
      nextRetryAt: new Date(base + 5 * 60_000).toISOString(),
      incrementRetry: true,
    });
    expect(computeNextRetry(1, 'business', base)).toEqual({
      nextRetryAt: new Date(base + 15 * 60_000).toISOString(),
      incrementRetry: true,
    });
    expect(computeNextRetry(4, 'business', base)).toEqual({
      nextRetryAt: new Date(base + 360 * 60_000).toISOString(),
      incrementRetry: true,
    });
    expect(computeNextRetry(5, 'business', base)).toEqual({
      nextRetryAt: null,
      incrementRetry: true,
    });
    expect(computeNextRetry(2, 'auth', base)).toEqual({
      nextRetryAt: new Date(base + 15 * 60_000).toISOString(),
      incrementRetry: false,
    });
    expect(computeNextRetry(2, 'rate_limit', base)).toEqual({
      nextRetryAt: new Date(base + 60_000).toISOString(),
      incrementRetry: false,
    });
  });

  it('menarik hanya baris barang solar dari Receive Item, prune 35 hari, & snapshot stok', async () => {
    const calls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const mockSupa = {
      async rpc(fn: string, params: Record<string, unknown>) {
        calls.push({ fn, params });
        if (fn === 'worker_upsert_receipts') return (params.p_rows as unknown[]).length;
        if (fn === 'worker_prune_receipts') return 2;
        if (fn === 'worker_set_accurate_stock') return 1;
        return {};
      },
    };

    const accurate = createAccurateClient(TEST_ENV, {
      initialHost: 'https://zeus.accurate.id',
      minGapMs: 0,
      fetchFn: async (url) => {
        const u = String(url);
        if (u.includes('/receive-item/list.do')) return Response.json(fixture('ri-list.json'));
        if (u.includes('/receive-item/detail.do')) return Response.json(fixture('ri-detail.json'));
        if (u.includes('/item/get-stock.do')) return Response.json(fixture('stock.json'));
        return Response.json({ s: true, d: [] });
      },
    });

    const riRes = await syncReceiveItems({
      supa: mockSupa,
      accurate,
      settings: { item_no: 'SOLAR', ri_start_date: '2026-12-01' },
      syncState: {},
    });
    expect(riRes).toEqual({ checked: 1, upserted: 1 });

    const upsertCall = calls.find((c) => c.fn === 'worker_upsert_receipts');
    const rows = upsertCall?.params.p_rows as Array<{ item_no: string; qty_liter: number }>;
    expect(rows).toHaveLength(1); // OLI-15W40 tersaring keluar
    expect(rows[0].item_no).toBe('SOLAR');
    expect(rows[0].qty_liter).toBe(5000);

    const recRes = await reconcileRecentReceipts({ supa: mockSupa, accurate });
    expect(recRes).toEqual({ keepCount: 1, pruned: 2 });

    const stockRes = await syncStockSnapshots({ supa: mockSupa, accurate, settings: { item_no: 'SOLAR' } });
    expect(stockRes).toEqual({ warehousesFound: 2, updated: 2 });

    // Fallback per-gudang saat /item/get-stock.do hanya mengembalikan { availableStock }
    const fallbackSupa = {
      async select(table: string) {
        if (table === 'warehouses') return [{ accurate_warehouse: 'BUPR' }];
        return [];
      },
      async rpc(fn: string, params: Record<string, unknown>) {
        calls.push({ fn, params });
        if (fn === 'worker_set_accurate_stock') return 1;
        return {};
      },
    };
    const fallbackAccurate = createAccurateClient(TEST_ENV, {
      initialHost: 'https://zeus.accurate.id',
      minGapMs: 0,
      fetchFn: async () => Response.json({ s: true, d: { availableStock: 54162 } }),
    });
    const fbStockRes = await syncStockSnapshots({
      supa: fallbackSupa,
      accurate: fallbackAccurate,
      settings: { item_no: '100001' },
    });
    expect(fbStockRes).toEqual({ warehousesFound: 1, updated: 1 });
  });

  it('melindungi endpoint /api/* berdasarkan peran & jam WIB 02.15 benar', async () => {
    // 2026-12-17 02:15 WIB = 2026-12-16 19:15 UTC
    expect(getWibClock(Date.parse('2026-12-16T19:15:00Z'))).toEqual({ hour: 2, minute: 15 });

    const mockSupaFuelman = {
      async authGetUser() {
        return { id: 'u-1' };
      },
      async select() {
        return [{ id: 'u-1', username: 'fuelman1', role: 'fuelman', is_active: true }];
      },
    };

    const handler = createWorkerHandler({ supa: mockSupaFuelman });

    // /api/sehat bebas tanpa token
    const sehat = await handler.fetch(new Request('https://fma.abadiops.com/api/sehat'), TEST_ENV);
    expect(sehat.status).toBe(200);

    // /api/sync/run ditolak tanpa Authorization
    const unauth = await handler.fetch(
      new Request('https://fma.abadiops.com/api/sync/run', { method: 'POST' }),
      TEST_ENV
    );
    expect(unauth.status).toBe(401);

    // /api/accurate/test ditolak untuk fuelman (harus admin)
    const forbidden = await handler.fetch(
      new Request('https://fma.abadiops.com/api/accurate/test', {
        method: 'POST',
        headers: { Authorization: 'Bearer fake-jwt' },
      }),
      TEST_ENV
    );
    expect(forbidden.status).toBe(403);
  });

  it('menyediakan OpenAPI 3.1 identik dengan scalar-docs dan menangani CORS preflight', async () => {
    const handler = createWorkerHandler();
    const res = await handler.fetch(new Request('https://fma.abadiops.com/api/openapi.json'), TEST_ENV);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const liveSpec = await res.json();
    const fileSpec = JSON.parse(readFileSync(resolve(ROOT, 'scalar-docs/openapi/fma.openapi.json'), 'utf8'));
    expect(liveSpec.openapi).toBe('3.1.0');
    expect(liveSpec).toEqual(fileSpec);
    expect(Object.keys(liveSpec.paths)).toEqual(
      expect.arrayContaining([
        '/api/sehat',
        '/api/openapi.json',
        '/api/auth/login',
        '/api/me',
        '/api/refs',
        '/api/units/{id}/presets',
        '/api/dashboard',
        '/api/monitoring',
        '/api/issues',
        '/api/issues/bulk-approve',
        '/api/issues/{id}',
        '/api/issues/{id}/approve',
        '/api/issues/{id}/reject',
        '/api/issues/{id}/cancel',
        '/api/issues/{id}/retry-sync',
        '/api/issues/{id}/mark-synced',
      ])
    );

    const preflight = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues', { method: 'OPTIONS' }),
      TEST_ENV
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('PATCH');

    const docsRes = await handler.fetch(new Request('https://fma.abadiops.com/api/docs'), TEST_ENV);
    expect(docsRes.status).toBe(200);
    expect(docsRes.headers.get('Content-Type')).toContain('text/html');
    const docsHtml = await docsRes.text();
    expect(docsHtml).toContain('/api/openapi.json');
    expect(docsHtml).toContain('@scalar/api-reference');
  });

  it('menangani login username, /api/me, refs, overview, dan seluruh endpoint /api/issues dengan asUser(jwt)', async () => {
    const userRpcCalls: Array<{ jwt: string; fn: string; params: Record<string, unknown> }> = [];
    const userSelectCalls: Array<{ jwt: string; table: string; query: string }> = [];
    let currentRole = 'fuelman';
    let lastSignInEmail = '';

    const mockSupa = {
      async authSignInWithPassword({ email }: { email: string; password: string }) {
        lastSignInEmail = email;
        return {
          access_token: 'jwt-user-token',
          refresh_token: 'refresh-token',
          expires_at: 1900000000,
          user: { id: 'u-1', email },
        };
      },
      async authRefreshSession(refreshToken: string) {
        if (refreshToken !== 'refresh-token') {
          const err = new Error('Invalid refresh token') as Error & { status?: number };
          err.status = 401;
          throw err;
        }
        return {
          access_token: 'jwt-user-token',
          refresh_token: 'refresh-token-2',
          expires_at: 1900003600,
          user: { id: 'u-1', email: 'fuelman1@fma.abadiops.internal' },
        };
      },
      async authGetUser(jwt: string) {
        return jwt === 'jwt-user-token' ? { id: 'u-1', email: 'fuelman1@fma.abadiops.internal' } : null;
      },
      async select() {
        return [{ id: 'u-1', username: 'fuelman1', name: 'Fuelman Satu', role: currentRole, is_active: true }];
      },
      asUser(jwt: string) {
        return {
          async rpc(fn: string, params: Record<string, unknown>) {
            userRpcCalls.push({ jwt, fn, params });
            if (fn === 'approve_fuel_issues') return 2;
            if (fn === 'liter_presets') return [120, 180, 240];
            if (fn === 'dash_overview') return { keluar_hari_ini: 300 };
            if (fn === 'monitor_overview') return { units: [] };
            return { id: 'issue-1', code: 'FMA-0000001', ...params };
          },
          async select(table: string, query: string) {
            userSelectCalls.push({ jwt, table, query });
            if (table === 'fuel_issues' && query.includes('id=eq.missing')) return [];
            if (table === 'fuel_issues') return [{ id: 'issue-1', code: 'FMA-0000001' }];
            if (table === 'fuel_issue_events') return [{ id: 'ev-1', action: 'submit' }];
            if (table === 'units') return [{ id: 'unit-1', code: 'EX01' }];
            if (table === 'warehouses') return [{ id: 'wh-1', code: 'FT01' }];
            return [];
          },
        };
      },
    };

    const handler = createWorkerHandler({ supa: mockSupa });
    const authHeader = { Authorization: 'Bearer jwt-user-token', 'Content-Type': 'application/json' };

    // Login username -> @fma.abadiops.internal
    const loginRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Fuelman1', password: '123456' }),
      }),
      TEST_ENV
    );
    expect(loginRes.status).toBe(200);
    expect(lastSignInEmail).toBe('fuelman1@fma.abadiops.internal');
    expect((await loginRes.json()).access_token).toBe('jwt-user-token');

    // /api/auth/refresh
    const refreshRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: 'refresh-token' }),
      }),
      TEST_ENV
    );
    expect(refreshRes.status).toBe(200);
    expect((await refreshRes.json()).refresh_token).toBe('refresh-token-2');

    const badRefreshRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: 'invalid' }),
      }),
      TEST_ENV
    );
    expect(badRefreshRes.status).toBe(401);

    // /api/me
    const meRes = await handler.fetch(new Request('https://fma.abadiops.com/api/me', { headers: authHeader }), TEST_ENV);
    expect(meRes.status).toBe(200);
    expect((await meRes.json()).profile.username).toBe('fuelman1');

    // /api/refs, /api/units/:id/presets, /api/dashboard, /api/monitoring
    const refsRes = await handler.fetch(new Request('https://fma.abadiops.com/api/refs', { headers: authHeader }), TEST_ENV);
    expect(refsRes.status).toBe(200);
    expect((await refsRes.json()).units).toHaveLength(1);

    const presetsRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/units/unit-1/presets', { headers: authHeader }),
      TEST_ENV
    );
    expect((await presetsRes.json()).presets).toEqual([120, 180, 240]);

    const dashRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/dashboard?days=14', { headers: authHeader }),
      TEST_ENV
    );
    expect((await dashRes.json()).dashboard.keluar_hari_ini).toBe(300);

    const monRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/monitoring', { headers: authHeader }),
      TEST_ENV
    );
    expect(monRes.status).toBe(200);

    // POST /api/issues (fuelman ok -> 201, calls submit_fuel_issue via asUser)
    const createRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues', {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({
          client_uuid: '11111111-1111-4111-8111-111111111111',
          unit_id: 'unit-1',
          warehouse_id: 'wh-1',
          liter: 120,
          hm: 12358,
          filled_at: '2026-12-21T06:00:00Z',
        }),
      }),
      TEST_ENV
    );
    expect(createRes.status).toBe(201);

    // POST /api/issues (admin -> 403)
    currentRole = 'admin';
    const adminCreateRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues', {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({
          client_uuid: '11111111-1111-4111-8111-111111111112',
          unit_id: 'unit-1',
          warehouse_id: 'wh-1',
          liter: 100,
          hm: 12359,
          filled_at: '2026-12-21T07:00:00Z',
        }),
      }),
      TEST_ENV
    );
    expect(adminCreateRes.status).toBe(403);

    // GET /api/issues, GET /api/issues/:id, GET /api/issues/missing
    const listRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues?status=menunggu_l1&limit=10', { headers: authHeader }),
      TEST_ENV
    );
    expect((await listRes.json()).issues).toHaveLength(1);

    const detailRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues/issue-1', { headers: authHeader }),
      TEST_ENV
    );
    const detailJson = await detailRes.json();
    expect(detailJson.issue.id).toBe('issue-1');
    expect(detailJson.events).toHaveLength(1);

    const missingRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues/missing', { headers: authHeader }),
      TEST_ENV
    );
    expect(missingRes.status).toBe(404);

    // approve, bulk-approve, reject, cancel, retry-sync, mark-synced
    const approveRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues/issue-1/approve', {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ liter: 125, correction_reason: 'Koreksi flow meter' }),
      }),
      TEST_ENV
    );
    expect(approveRes.status).toBe(200);

    const bulkRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues/bulk-approve', {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ issue_ids: ['issue-1', 'issue-2'] }),
      }),
      TEST_ENV
    );
    expect((await bulkRes.json()).approved_count).toBe(2);

    const rejectRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues/issue-1/reject', {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ reason: 'Salah unit' }),
      }),
      TEST_ENV
    );
    expect(rejectRes.status).toBe(200);

    const cancelRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues/issue-1/cancel', {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ reason: 'Duplikat' }),
      }),
      TEST_ENV
    );
    expect(cancelRes.status).toBe(200);

    const retryRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues/issue-1/retry-sync', {
        method: 'POST',
        headers: authHeader,
      }),
      TEST_ENV
    );
    expect(retryRes.status).toBe(200);

    const markRes = await handler.fetch(
      new Request('https://fma.abadiops.com/api/issues/issue-1/mark-synced', {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ accurate_ia_no: 'IA-2026-0001' }),
      }),
      TEST_ENV
    );
    expect(markRes.status).toBe(200);

    expect(userRpcCalls.every((c) => c.jwt === 'jwt-user-token')).toBe(true);
    expect(userSelectCalls.every((c) => c.jwt === 'jwt-user-token')).toBe(true);
    expect(userRpcCalls.map((c) => c.fn)).toEqual([
      'liter_presets',
      'dash_overview',
      'monitor_overview',
      'submit_fuel_issue',
      'approve_fuel_issue',
      'approve_fuel_issues',
      'reject_fuel_issue',
      'cancel_fuel_issue',
      'retry_fuel_sync',
      'mark_fuel_synced',
    ]);
  });

  it('melindungi dan melayani endpoint Admin Master Data (units, warehouses, settings)', async () => {
    let currentRole = 'admin';
    const mockSupa = {
      async authGetUser() {
        return { id: 'u-admin' };
      },
      async select(table: string) {
        if (table === 'profiles') return [{ id: 'u-admin', username: 'admin1', role: currentRole, is_active: true }];
        if (table === 'units') return [{ id: 'unit-1', code: 'EX01' }];
        if (table === 'warehouses') return [{ id: 'wh-1', code: 'FT01' }];
        if (table === 'app_settings') return [{ id: 1, site_code: 'BUPR', item_no: 'SOLAR' }];
        if (table === 'fuel_receipts') return [{ id: 'ri-1', ri_no: 'RI.001', qty_liter: 5000 }];
        if (table === 'sync_log') return [{ id: 'log-1', job_name: 'manual_sync', level: 'info', message: 'OK' }];
        return [];
      },
      async insert(table: string, payload: Record<string, unknown>) {
        return [{ id: `${table}-new`, ...payload }];
      },
      async update(table: string, _query: string, payload: Record<string, unknown>) {
        return [{ id: `${table}-upd`, ...payload }];
      },
    };
    const handler = createWorkerHandler({ supa: mockSupa });
    const headers = { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' };

    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/units', { headers }), TEST_ENV)).status).toBe(200);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/units', {
      method: 'POST', headers, body: JSON.stringify({ code: 'ex02', kind: 'PC200', display_group: 'EXCA' }),
    }), TEST_ENV)).status).toBe(201);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/units/unit-1', {
      method: 'PATCH', headers, body: JSON.stringify({ tank_capacity: 400 }),
    }), TEST_ENV)).status).toBe(200);

    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/warehouses', { headers }), TEST_ENV)).status).toBe(200);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/warehouses', {
      method: 'POST', headers, body: JSON.stringify({ code: 'ft02', name: 'Fuel Truck 02', kind: 'fuel_truck' }),
    }), TEST_ENV)).status).toBe(201);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/warehouses/wh-1', {
      method: 'PATCH', headers, body: JSON.stringify({ capacity: 6000 }),
    }), TEST_ENV)).status).toBe(200);

    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/settings', { headers }), TEST_ENV)).status).toBe(200);
    const updSettingsRes = await handler.fetch(new Request('https://fma.abadiops.com/api/admin/settings', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ item_no: 'BIO-SOLAR', sync_enabled: true, hm_tolerance: 2, ia_number_prefix: 'LMA - ' }),
    }), TEST_ENV);
    expect(updSettingsRes.status).toBe(200);
    const updSettingsBody = (await updSettingsRes.json()) as {
      settings: { sync_enabled: boolean; hm_tolerance: number; ia_number_prefix: string };
    };
    expect(updSettingsBody.settings.sync_enabled).toBe(true);
    expect(updSettingsBody.settings.hm_tolerance).toBe(2);
    expect(updSettingsBody.settings.ia_number_prefix).toBe('LMA - ');

    const receiptsRes = await handler.fetch(new Request('https://fma.abadiops.com/api/receipts', { headers }), TEST_ENV);
    expect(receiptsRes.status).toBe(200);
    const receiptsBody = (await receiptsRes.json()) as { receipts: unknown[] };
    expect(receiptsBody.receipts).toHaveLength(1);

    const logsRes = await handler.fetch(new Request('https://fma.abadiops.com/api/admin/sync-logs', { headers }), TEST_ENV);
    expect(logsRes.status).toBe(200);
    const logsBody = (await logsRes.json()) as { logs: unknown[] };
    expect(logsBody.logs).toHaveLength(1);

    currentRole = 'pengawas_fuel';
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/receipts', { headers }), TEST_ENV)).status).toBe(200);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/sync-logs', { headers }), TEST_ENV)).status).toBe(403);

    currentRole = 'fuelman';
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/units', { headers }), TEST_ENV)).status).toBe(403);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/warehouses', { headers }), TEST_ENV)).status).toBe(403);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/settings', { headers }), TEST_ENV)).status).toBe(403);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/receipts', { headers }), TEST_ENV)).status).toBe(403);
    expect((await handler.fetch(new Request('https://fma.abadiops.com/api/admin/sync-logs', { headers }), TEST_ENV)).status).toBe(403);
  });

  it('menyaring hanya PO Solar, memformat nomor PO/RI LMA, dan menjaga RBAC /api/purchase-orders', async () => {
    expect(formatPoNumber('LMA - FUEL - ', 1, '2026-12-29T05:00:00Z')).toBe('LMA - FUEL - PO.2026.12.00001');
    expect(formatRiNumber('LMA - FUEL - ', 7, '2026-12-29T05:00:00Z')).toBe('LMA - FUEL - RI.2026.12.00007');

    // PO non-solar (mis. tiang listrik) harus disaring keluar -> null
    expect(
      extractSolarPoFromDetail(
        {
          d: {
            id: 10,
            number: 'PO.SKA.2026.12.00053',
            transDate: '23/12/2026',
            statusName: 'Processed',
            vendor: { vendorNo: 'V-01', name: 'CV Electric' },
            detailItem: [{ item: { no: '999999' }, quantity: 5 }],
          },
        },
        '100001'
      )
    ).toBeNull();

    // PO solar (item 100001) harus lolos & dihitung sisa terimanya
    const solarPo = extractSolarPoFromDetail(
      {
        d: {
          id: 44,
          number: 'PO.SKA.2026.12.00044',
          transDate: '12/12/2026',
          statusName: 'Partially Processed',
          description: 'Pembelian Fuel 10kl BUPR',
          vendor: { vendorNo: 'V-02', name: 'PT Global Arta Borneo' },
          totalAmount: 225150000,
          detailItem: [
            { item: { no: '100001', name: 'Fuel (site)' }, itemUnit: { name: 'PCS' }, quantity: 10000, deliveredQuantity: 4000, unitPrice: 22515 },
            { item: { no: 'PBBKB', name: 'PBBKB' }, itemUnit: { name: 'PCS' }, quantity: 10000 },
            { item: { no: 'OAT', name: 'OAT' }, itemUnit: { name: 'LTR' }, quantity: 10000 },
          ],
        },
      },
      '100001'
    );
    expect(solarPo).toMatchObject({
      accurate_po_id: '44',
      po_number: 'PO.SKA.2026.12.00044',
      trans_date: '2026-12-12',
      vendor_no: 'V-02',
      vendor_name: 'PT Global Arta Borneo',
      item_no: '100001',
      qty_ordered: 10000,
      qty_received: 4000,
      status: 'PARTIAL',
    });
    expect(solarPo?.raw_payload.items).toEqual([
      { item_no: '100001', item_name: 'Fuel (site)', quantity: 10000, unit_name: 'PCS', department_name: '' },
      { item_no: 'PBBKB', item_name: 'PBBKB', quantity: 10000, unit_name: 'PCS', department_name: '' },
      { item_no: 'OAT', item_name: 'OAT', quantity: 10000, unit_name: 'LTR', department_name: '' },
    ]);

    const poForm = buildCreatePoPayload({
      vendorNo: 'V-02',
      itemNo: '100001',
      quantity: 10000,
      unitPrice: 20000,
      transDate: '2026-12-29T05:00:00Z',
      description: 'Pembelian Fuel 10.000 L',
      poNumber: 'LMA - FUEL - PO.2026.12.00001',
      projectNo: 'BUPR',
    });
    expect(poForm.number).toBe('LMA - FUEL - PO.2026.12.00001');
    expect(poForm['detailItem[0].itemNo']).toBe('100001');
    expect(poForm['detailItem[0].quantity']).toBe('10000');

    const riForm = buildReceiveItemFromPoPayload({
      vendorNo: 'V-02',
      poNumber: 'PO.SKA.2026.12.00044',
      itemNo: '100001',
      quantity: 6000,
      warehouseName: 'BUPR',
      departmentName: 'FT - 001B',
      transDate: '2026-12-29T05:00:00Z',
      deliveryNoteNo: 'SJ-00123',
      riNumber: 'LMA - FUEL - RI.2026.12.00001',
    });
    expect(riForm.number).toBe('LMA - FUEL - RI.2026.12.00001');
    expect(riForm.receiveNumber).toBe('SJ-00123');
    expect(riForm['detailItem[0].purchaseOrderNumber']).toBe('PO.SKA.2026.12.00044');
    expect(riForm['detailItem[0].warehouseName']).toBe('BUPR');
    expect(riForm['detailItem[0].departmentName']).toBe('FT - 001B');
    expect(riForm['detailItem[0].quantity']).toBe('6000');

    // RBAC endpoint /api/purchase-orders
    let currentRole = 'fuelman';
    const mockSupa = {
      async authGetUser() {
        return { id: 'u-1' };
      },
      async select(table: string) {
        if (table === 'profiles') return [{ id: 'u-1', username: 'user1', role: currentRole, is_active: true }];
        if (table === 'purchase_orders') return [{ id: 'po-1', po_number: 'PO.SKA.2026.12.00044', status: 'WAITING' }];
        return [];
      },
    };
    const handler = createWorkerHandler({ supa: mockSupa });
    const headers = { Authorization: 'Bearer jwt', 'Content-Type': 'application/json' };

    expect((await handler.fetch(new Request('https://lma.abadiops.com/api/purchase-orders', { headers }), TEST_ENV)).status).toBe(403);

    currentRole = 'pengawas_fuel';
    expect((await handler.fetch(new Request('https://lma.abadiops.com/api/purchase-orders', { headers }), TEST_ENV)).status).toBe(200);
    expect((await handler.fetch(new Request('https://lma.abadiops.com/api/purchase-orders', {
      method: 'POST', headers, body: JSON.stringify({ vendor_no: 'V-02', quantity: 1000 }),
    }), TEST_ENV)).status).toBe(403);

    currentRole = 'admin';
    expect((await handler.fetch(new Request('https://lma.abadiops.com/api/purchase-orders', { headers }), TEST_ENV)).status).toBe(200);

    // Receive tanpa surat jalan / foto / tanda tangan harus ditolak (HTTP 400)
    expect((await handler.fetch(new Request('https://lma.abadiops.com/api/purchase-orders/po-1/receive', {
      method: 'POST', headers, body: JSON.stringify({ quantity: 1000 }),
    }), TEST_ENV)).status).toBe(400);
    expect((await handler.fetch(new Request('https://lma.abadiops.com/api/purchase-orders/po-1/receive', {
      method: 'POST', headers, body: JSON.stringify({ quantity: 1000, delivery_note_no: 'SJ-1' }),
    }), TEST_ENV)).status).toBe(400);
    expect((await handler.fetch(new Request('https://lma.abadiops.com/api/purchase-orders/po-1/receive', {
      method: 'POST', headers, body: JSON.stringify({
        quantity: 1000,
        delivery_note_no: 'SJ-1',
        delivery_note_photo: 'data:image/jpeg;base64,AAA',
      }),
    }), TEST_ENV)).status).toBe(400);

    // Uji syncSolarPurchaseOrders dengan cursor lastUpdate WIB (hemat 1 request saat kosong)
    const poUrls: string[] = [];
    const poStateCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const poSupa = {
      async rpc(fn: string, params: Record<string, unknown>) {
        poStateCalls.push({ fn, params });
        return 0;
      },
    };
    const poAccurate = createAccurateClient(TEST_ENV, {
      initialHost: 'https://zeus.accurate.id',
      minGapMs: 0,
      fetchFn: async (url) => {
        poUrls.push(String(url));
        return Response.json({ s: true, d: [] });
      },
    });
    const cursorRes = await syncSolarPurchaseOrders({
      supa: poSupa,
      accurate: poAccurate,
      settings: { item_no: '100001' },
      syncState: { purchase_orders: { cursor: '2026-12-29T09:00:00Z' } },
      useCursor: true,
      pageSize: 20,
    });
    expect(cursorRes).toEqual({ checked: 0, solarFound: 0, upserted: 0 });
    expect(poUrls).toHaveLength(1);
    expect(poUrls[0]).toContain('filter.lastUpdate.op=GREATER_EQUAL_THAN');
    expect(poUrls[0]).toContain('29%2F12%2F2026+16%3A00%3A00'); // WIB +7
    expect(poStateCalls[0]).toMatchObject({
      fn: 'worker_set_state',
      params: { p_job_name: 'purchase_orders', p_ok: true },
    });
  });

  it('memprioritaskan accurate_warehouse dari warehouse_id dan menggabungkan items PO saat Receive', async () => {
    const updatedRows: Array<Record<string, unknown>> = [];
    let savedRiForm = '';
    const mockSupa = {
      async authGetUser() {
        return { id: 'u-pengawas' };
      },
      async select(table: string) {
        if (table === 'profiles') {
          return [{ id: 'u-pengawas', username: 'pengawas1', name: 'Budi Pengawas', role: 'pengawas_fuel', is_active: true }];
        }
        if (table === 'purchase_orders') {
          return [
            {
              id: 'po-1',
              accurate_po_id: '777',
              po_number: 'PO.SKA.2026.12.00044',
              vendor_no: 'V-02',
              vendor_name: 'PT Pertamina',
              item_no: '100001',
              qty_ordered: 10000,
              qty_received: 0,
              status: 'WAITING',
              raw_payload: { id: 777, number: 'PO.SKA.2026.12.00044' }, // PO lama tanpa raw_payload.items
            },
          ];
        }
        if (table === 'warehouses') {
          return [{ id: 'wh-1', code: 'TANGKI-01', accurate_warehouse: 'BUPR' }];
        }
        return [];
      },
      async update(table: string, _query: string, patch: Record<string, unknown>) {
        if (table === 'purchase_orders') {
          updatedRows.push(patch);
          return [{ id: 'po-1', po_number: 'PO.SKA.2026.12.00044', ...patch }];
        }
        return [];
      },
      async rpc(fn: string) {
        if (fn === 'worker_context') return { settings: { item_no: '100001', ia_number_prefix: 'LMA - FUEL - ' } };
        if (fn === 'next_lma_ri_seq') return 12;
        if (fn === 'worker_upsert_receipts') return 1;
        if (fn === 'worker_log') return null;
        return null;
      },
    };
    const mockAccurate = createAccurateClient(TEST_ENV, {
      initialHost: 'https://zeus.accurate.id',
      minGapMs: 0,
      fetchFn: async (url, init) => {
        const u = String(url);
        if (u.includes('/receive-item/save.do')) {
          savedRiForm = String(init?.body || '');
          return Response.json({ s: true, r: { id: 9001, number: 'LMA - FUEL - RI.2026.12.00012' } });
        }
        if (u.includes('/purchase-order/detail.do')) {
          return Response.json({
            s: true,
            d: {
              id: 777,
              number: 'PO.SKA.2026.12.00044',
              statusName: 'Partially Processed',
              detailItem: [
                { item: { no: '100001', name: 'Fuel (site)' }, quantity: 10000, deliveredQuantity: 4000, itemUnit: { name: 'LITER' } },
                { item: { no: 'OAT-01', name: 'Ongkos Angkut' }, quantity: 1, deliveredQuantity: 0, itemUnit: { name: 'TRIP' } },
              ],
            },
          });
        }
        if (u.includes('/item/get-stock.do')) return Response.json({ s: true, d: { quantity: 14000 } });
        return Response.json({ s: true, d: [] });
      },
    });
    const handler = createWorkerHandler({ supa: mockSupa, accurate: mockAccurate });
    const res = await handler.fetch(
      new Request('https://lma.abadiops.com/api/purchase-orders/po-1/receive', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          po_number: 'PO.SKA.2026.12.00044',
          quantity: 4000,
          warehouse_id: 'wh-1',
          warehouse_name: 'TANGKI-01', // berbeda dari accurate_warehouse 'BUPR'
          trans_date: '2026-12-30',
          delivery_note_no: 'SJ-00123',
          delivery_note_photo: 'data:image/jpeg;base64,AAA',
          receiver_signature: 'data:image/png;base64,BBB',
          notes: 'Parsial pertama',
        }),
      }),
      TEST_ENV
    );

    expect(res.status).toBe(200);
    const formParams = new URLSearchParams(savedRiForm);
    expect(formParams.get('detailItem[0].warehouseName')).toBe('BUPR');
    expect(formParams.get('receiveNumber')).toBe('SJ-00123');
    expect(formParams.get('number')).toBe('LMA - FUEL - RI.2026.12.00012');

    expect(updatedRows).toHaveLength(1);
    const rawPayload = updatedRows[0].raw_payload as {
      items?: Array<{ item_no: string; item_name: string; quantity: number; unit_name: string }>;
      receive_proof?: { warehouse_name: string; received_by_name: string; delivery_note_no: string };
    };
    expect(rawPayload.items).toEqual([
      { item_no: '100001', item_name: 'Fuel (site)', quantity: 10000, unit_name: 'LITER', department_name: '' },
      { item_no: 'OAT-01', item_name: 'Ongkos Angkut', quantity: 1, unit_name: 'TRIP', department_name: '' },
    ]);
    expect(rawPayload.receive_proof).toMatchObject({
      warehouse_name: 'BUPR',
      received_by_name: 'Budi Pengawas',
      delivery_note_no: 'SJ-00123',
    });
  });

  it('tidak ada kredensial Accurate/Supabase yang di-hardcode di workers/fma/src', () => {
    const srcFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = resolve(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.js')) srcFiles.push(full);
      }
    };
    walk(resolve(ROOT, 'workers/fma/src'));

    for (const file of srcFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/eyJhbGciOi/); // Supabase JWT literal
      expect(content).not.toMatch(/sb_secret_/);
    }
  });
});
