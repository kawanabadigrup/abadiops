import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAccurateClient, signAccurateTimestamp } from '../../workers/fma/src/accurate/client.js';
import {
  buildItemAdjustmentPayload,
  computeNextRetry,
  formatHmRibuan,
  formatWibDate,
  processIaQueue,
} from '../../workers/fma/src/accurate/item-adjustment.js';
import { reconcileRecentReceipts, syncReceiveItems } from '../../workers/fma/src/accurate/receive-item.js';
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
