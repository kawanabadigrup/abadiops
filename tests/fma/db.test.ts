import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');
const readSql = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

const IDS = {
  whTu: '11111111-1111-4111-8111-000000000001',
  whFt: '11111111-1111-4111-8111-000000000002',
  fuelman: '22222222-2222-4222-8222-000000000001',
  prod: '22222222-2222-4222-8222-000000000002',
  hrga: '22222222-2222-4222-8222-000000000003',
  spv: '22222222-2222-4222-8222-000000000004',
  admin: '22222222-2222-4222-8222-000000000005',
  ex01: '33333333-3333-4333-8333-000000000001',
  ex02: '33333333-3333-4333-8333-000000000002',
  dt01: '33333333-3333-4333-8333-000000000005',
  lv01: '33333333-3333-4333-8333-000000000008',
};

let db: PGlite;

async function asUser<T>(userId: string | null, role: 'authenticated' | 'service_role', fn: () => Promise<T>): Promise<T> {
  await db.exec('BEGIN;');
  try {
    await db.exec(`SET LOCAL ROLE ${role};`);
    if (userId) {
      await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true);`, [userId]);
    } else {
      await db.query(`SELECT set_config('request.jwt.claim.sub', '', true);`);
    }
    const res = await fn();
    await db.exec('COMMIT;');
    return res;
  } catch (err) {
    await db.exec('ROLLBACK;');
    throw err;
  }
}

describe('Fase 1: Database schema fma (PGlite)', () => {
  beforeAll(async () => {
    db = new PGlite();
    // Shim minimal Supabase auth schema & roles khusus untuk test harness
    await db.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role NOLOGIN BYPASSRLS;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA auth TO authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, service_role;
    `);

    await db.exec(readSql('db/fma/001_schema_dan_tabel.sql'));
    await db.exec(readSql('db/fma/002_rls_dan_kebijakan.sql'));
    await db.exec(readSql('db/fma/003_trigger_dan_kalkulasi.sql'));
    await db.exec(readSql('db/fma/004_rpc_aplikasi_dan_worker.sql'));
    // Uji idempotensi: jalankan ulang 001..004 harus bersih tanpa error
    await db.exec(readSql('db/fma/001_schema_dan_tabel.sql'));
    await db.exec(readSql('db/fma/002_rls_dan_kebijakan.sql'));
    await db.exec(readSql('db/fma/003_trigger_dan_kalkulasi.sql'));
    await db.exec(readSql('db/fma/004_rpc_aplikasi_dan_worker.sql'));
    await db.exec(readSql('db/fma/dummy.sql'));
  });

  it('submit_fuel_issue idempoten by client_uuid dan menetapkan status awal per peran', async () => {
    const uuid1 = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
    const r1 = await asUser(IDS.fuelman, 'authenticated', () =>
      db.query<{ id: string; code: string; status: string; hm_prev: number; hm_naik: number; l_per_jam: string }>(
        `SELECT * FROM fma.submit_fuel_issue($1::uuid, $2::uuid, $3::uuid, 125, 12355, now() - interval '2 hours', 'isi normal', 'dev-1')`,
        [uuid1, IDS.ex01, IDS.whFt]
      )
    );
    expect(r1.rows[0].status).toBe('menunggu_l1');
    expect(r1.rows[0].hm_prev).toBe(12350);
    expect(r1.rows[0].hm_naik).toBe(5);
    expect(Number(r1.rows[0].l_per_jam)).toBe(25);

    // Ulangi dengan UUID sama -> harus kembali baris yang sama tanpa duplikat
    const r1Dup = await asUser(IDS.fuelman, 'authenticated', () =>
      db.query<{ id: string }>(
        `SELECT * FROM fma.submit_fuel_issue($1::uuid, $2::uuid, $3::uuid, 125, 12355, now() - interval '2 hours', 'isi normal', 'dev-1')`,
        [uuid1, IDS.ex01, IDS.whFt]
      )
    );
    expect(r1Dup.rows[0].id).toBe(r1.rows[0].id);

    // Pengawas Fuel submit -> langsung menunggu_l2 (skip L1)
    const uuid2 = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
    const r2 = await asUser(IDS.spv, 'authenticated', () =>
      db.query<{ status: string; l1_approved_by: string }>(
        `SELECT * FROM fma.submit_fuel_issue($1::uuid, $2::uuid, $3::uuid, 150, 9806, now() - interval '2 hours', 'spv isi', 'dev-2')`,
        [uuid2, IDS.ex02, IDS.whFt]
      )
    );
    expect(r2.rows[0].status).toBe('menunggu_l2');
    expect(r2.rows[0].l1_approved_by).toBe(IDS.spv);
  });

  it('menegakkan approval 2 tingkat ketat: admin wajib menunggu L1 dulu', async () => {
    const uuid3 = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003';
    const sub = await asUser(IDS.fuelman, 'authenticated', () =>
      db.query<{ id: string; status: string }>(
        `SELECT * FROM fma.submit_fuel_issue($1::uuid, $2::uuid, $3::uuid, 140, 5410, now() - interval '1 hour', '', 'dev-1')`,
        [uuid3, IDS.dt01, IDS.whFt]
      )
    );
    const issueId = sub.rows[0].id;
    expect(sub.rows[0].status).toBe('menunggu_l1');

    // Admin mencoba approve langsung saat menunggu_l1 -> DITOLAK
    await expect(
      asUser(IDS.admin, 'authenticated', () =>
        db.query(`SELECT * FROM fma.approve_fuel_issue($1::uuid)`, [issueId])
      )
    ).rejects.toThrow(/menunggu L1|Pengawas Fuel/i);

    // Pengawas Fuel approve L1 -> menunggu_l2
    const l1 = await asUser(IDS.spv, 'authenticated', () =>
      db.query<{ status: string }>(
        `SELECT * FROM fma.approve_fuel_issue($1::uuid)`,
        [issueId]
      )
    );
    expect(l1.rows[0].status).toBe('menunggu_l2');

    // Pengawas Fuel mencoba approve L2 -> DITOLAK
    await expect(
      asUser(IDS.spv, 'authenticated', () =>
        db.query(`SELECT * FROM fma.approve_fuel_issue($1::uuid)`, [issueId])
      )
    ).rejects.toThrow(/Admin/i);

    // Admin approve L2 -> disetujui & masuk antrean Accurate (pending)
    const l2 = await asUser(IDS.admin, 'authenticated', () =>
      db.query<{ status: string; sync_status: string }>(
        `SELECT * FROM fma.approve_fuel_issue($1::uuid)`,
        [issueId]
      )
    );
    expect(l2.rows[0].status).toBe('disetujui');
    expect(l2.rows[0].sync_status).toBe('pending');
  });

  it('koreksi wajib alasan dan menyimpan nilai asli; approve massal tolak item berperingatan', async () => {
    const uuidWarn = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000004';
    // HM mundur pada EX01 (last HM 12355 -> 12300) memicu warning hm_mundur
    const subWarn = await asUser(IDS.fuelman, 'authenticated', () =>
      db.query<{ id: string; warnings: Array<{ code: string }> }>(
        `SELECT * FROM fma.submit_fuel_issue($1::uuid, $2::uuid, $3::uuid, 100, 12300, now() - interval '30 minutes', '', 'dev-1')`,
        [uuidWarn, IDS.ex01, IDS.whFt]
      )
    );
    const warnId = subWarn.rows[0].id;
    expect(subWarn.rows[0].warnings.some((w) => w.code === 'hm_mundur')).toBe(true);

    // Approve massal harus menolak item berperingatan
    await expect(
      asUser(IDS.spv, 'authenticated', () =>
        db.query(`SELECT fma.approve_fuel_issues($1::uuid[])`, [[warnId]])
      )
    ).rejects.toThrow(/peringatan/i);

    // Koreksi tanpa alasan -> DITOLAK
    await expect(
      asUser(IDS.spv, 'authenticated', () =>
        db.query(`SELECT * FROM fma.approve_fuel_issue($1::uuid, 100, 12359, NULL, NULL, '')`, [warnId])
      )
    ).rejects.toThrow(/Alasan koreksi wajib/i);

    // Koreksi dengan alasan -> berhasil, simpan nilai asli, warning hm_mundur hilang
    const corrected = await asUser(IDS.spv, 'authenticated', () =>
      db.query<{ status: string; hm: number; correction_original: { hm: number }; warnings: Array<{ code: string }> }>(
        `SELECT * FROM fma.approve_fuel_issue($1::uuid, 100, 12359, NULL, NULL, 'Salah baca digit HM')`,
        [warnId]
      )
    );
    expect(corrected.rows[0].status).toBe('menunggu_l2');
    expect(corrected.rows[0].hm).toBe(12359);
    expect(corrected.rows[0].correction_original.hm).toBe(12300);
    expect(corrected.rows[0].warnings.some((w) => w.code === 'hm_mundur')).toBe(false);
  });

  it('mendeteksi seluruh 8 skenario peringatan anomali', async () => {
    // 1. hm_mundur, 2. hm_tidak_naik, 3. hm_terlalu_cepat, 4. hm_terlalu_jauh,
    // 5. lph_diluar_batas, 6. melebihi_tangki, 7. melebihi_stok, 8. waktu_masa_depan
    const m1 = await db.query<{ warnings: Array<{ code: string }> }>(
      `SELECT warnings FROM fma.evaluate_issue_metrics($1::uuid, $2::uuid, 50, 2190, now(), NULL)`,
      [IDS.lv01, IDS.whFt]
    );
    expect(m1.rows[0].warnings.map((w) => w.code)).toContain('hm_mundur');

    const m2 = await db.query<{ warnings: Array<{ code: string }> }>(
      `SELECT warnings FROM fma.evaluate_issue_metrics($1::uuid, $2::uuid, 50, 2200, now(), NULL)`,
      [IDS.lv01, IDS.whFt]
    );
    expect(m2.rows[0].warnings.map((w) => w.code)).toContain('hm_tidak_naik');

    // LV01 initial_hm=2200 (20h ago), jika HM=2500 (+300 -> >200 & >20*1.5+0.5) & liter=5000 (>tank 80, >stok, >max_lph) & +1 jam masa depan
    const mAll = await db.query<{ warnings: Array<{ code: string }> }>(
      `SELECT warnings FROM fma.evaluate_issue_metrics($1::uuid, $2::uuid, 5000, 2500, now() + interval '1 hour', NULL)`,
      [IDS.lv01, IDS.whFt]
    );
    const codes = mAll.rows[0].warnings.map((w) => w.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'hm_terlalu_cepat',
        'hm_terlalu_jauh',
        'lph_diluar_batas',
        'melebihi_tangki',
        'melebihi_stok',
        'waktu_masa_depan',
      ])
    );
  });

  it('mengevaluasi ulang isian berikutnya saat data offline datang tidak berurutan', async () => {
    const uLater = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000005';
    const uEarlier = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000006';

    // Isian lebih baru masuk duluan (HM 4320, 1 jam lalu) -> hm_prev masih 4300
    const later = await asUser(IDS.fuelman, 'authenticated', () =>
      db.query<{ id: string; hm_prev: number }>(
        `SELECT * FROM fma.submit_fuel_issue($1::uuid, $2::uuid, $3::uuid, 50, 4320, now() - interval '1 hour', '', 'dev-1')`,
        [uLater, '33333333-3333-4333-8333-000000000007', IDS.whFt]
      )
    );
    expect(later.rows[0].hm_prev).toBe(4300);

    // Data offline lebih lama menyusul (HM 4312, 3 jam lalu) -> isian later harus otomatis ter-update hm_prev = 4312
    await asUser(IDS.fuelman, 'authenticated', () =>
      db.query(
        `SELECT * FROM fma.submit_fuel_issue($1::uuid, $2::uuid, $3::uuid, 60, 4312, now() - interval '3 hours', 'offline', 'dev-1')`,
        [uEarlier, '33333333-3333-4333-8333-000000000007', IDS.whFt]
      )
    );

    const checkLater = await db.query<{ hm_prev: number; hm_naik: number }>(
      `SELECT hm_prev, hm_naik FROM fma.fuel_issues WHERE id = $1::uuid`,
      [later.rows[0].id]
    );
    expect(checkLater.rows[0].hm_prev).toBe(4312);
    expect(checkLater.rows[0].hm_naik).toBe(8);
  });

  it('menegakkan RLS lintas peran dan kunci FR-25 setelah masuk Accurate', async () => {
    // Non-admin ditolak mengubah/menambah master units oleh RLS
    const updUnit = await asUser(IDS.fuelman, 'authenticated', () =>
      db.query(`UPDATE fma.units SET tank_capacity = 999 WHERE id = $1::uuid`, [IDS.ex01])
    );
    expect(updUnit.affectedRows).toBe(0);

    await expect(
      asUser(IDS.fuelman, 'authenticated', () =>
        db.query(`INSERT INTO fma.units (code, kind, display_group, accurate_dept) VALUES ('XX01', 'Excavator', 'EXCA', 'XX01')`)
      )
    ).rejects.toThrow(/row-level security/i);

    // Non-service_role ditolak memanggil worker_claim_issues
    await expect(
      asUser(IDS.admin, 'authenticated', () =>
        db.query(`SELECT * FROM fma.worker_claim_issues(8)`)
      )
    ).rejects.toThrow(/permission denied/i);

    // Nyalakan sync_enabled via service_role dan klaim + selesaikan 1 issue yang sudah disetujui
    let targetId = '';
    await asUser(null, 'service_role', async () => {
      await db.query(`UPDATE fma.app_settings SET sync_enabled = true WHERE id = 1`);
      const claimed = await db.query<{ id: string }>(`SELECT id FROM fma.worker_claim_issues(8)`);
      expect(claimed.rows.length).toBeGreaterThan(0);

      targetId = claimed.rows[0].id;
      const done = await db.query<{ sync_status: string; accurate_ia_no: string }>(
        `SELECT * FROM fma.worker_complete_issue($1::uuid, true, 'IA-001', '999', NULL, NULL, true)`,
        [targetId]
      );
      expect(done.rows[0].sync_status).toBe('synced');
      expect(done.rows[0].accurate_ia_no).toBe('IA-001');
    });

    // Kunci FR-25: ubah liter/status atau delete pada transaksi synced harus ditolak
    await expect(
      asUser(null, 'service_role', () =>
        db.query(`UPDATE fma.fuel_issues SET liter = 999 WHERE id = $1::uuid`, [targetId])
      )
    ).rejects.toThrow(/FR-25/i);
    await expect(
      asUser(null, 'service_role', () =>
        db.query(`DELETE FROM fma.fuel_issues WHERE id = $1::uuid`, [targetId])
      )
    ).rejects.toThrow(/FR-25/i);
  });
});
