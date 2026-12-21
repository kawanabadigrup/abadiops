-- ============================================================================
-- FMA (Fuel Management App) — Fase 1: Schema & 10 Tabel Utama
-- Terisolasi penuh di schema `fma` (single-site v1: BUPR).
-- Aman dijalankan ulang (idempoten).
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS fma;

CREATE SEQUENCE IF NOT EXISTS fma.fuel_issue_code_seq START 1;

-- 1. Sumber BBM (Tangki Utama & Fuel Truck)
CREATE TABLE IF NOT EXISTS fma.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tangki_utama', 'fuel_truck')),
  accurate_warehouse text NOT NULL,
  capacity numeric NOT NULL DEFAULT 0 CHECK (capacity >= 0),
  opening_balance numeric NOT NULL DEFAULT 0,
  opening_date date NOT NULL DEFAULT CURRENT_DATE,
  accurate_stock_snapshot numeric,
  accurate_stock_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Profil Pengguna FMA (1:1 dengan auth.users.id)
CREATE TABLE IF NOT EXISTS fma.profiles (
  id uuid PRIMARY KEY,
  username text UNIQUE NOT NULL,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('fuelman', 'pengawas_produksi', 'pengawas_hrga', 'pengawas_fuel', 'admin')),
  is_active boolean NOT NULL DEFAULT true,
  default_warehouse_id uuid REFERENCES fma.warehouses(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fma_profiles_role ON fma.profiles (role);

-- 3. Master Unit Alat Berat
CREATE TABLE IF NOT EXISTS fma.units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  kind text NOT NULL,
  display_group text NOT NULL CHECK (display_group IN ('EXCA', 'DOZER', 'DT', 'SUPPORT')),
  accurate_dept text NOT NULL,
  tank_capacity numeric NOT NULL DEFAULT 0 CHECK (tank_capacity >= 0),
  min_lph numeric NOT NULL DEFAULT 0 CHECK (min_lph >= 0),
  max_lph numeric NOT NULL DEFAULT 0 CHECK (max_lph >= 0),
  initial_hm integer NOT NULL DEFAULT 0 CHECK (initial_hm >= 0),
  initial_hm_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fma_units_display_group ON fma.units (display_group);

-- 4. Transaksi Pengisian BBM (Approval 2 Tingkat Ketat: menunggu_l1 -> menunggu_l2 -> disetujui)
CREATE TABLE IF NOT EXISTS fma.fuel_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_uuid uuid UNIQUE NOT NULL,
  code text UNIQUE NOT NULL,
  unit_id uuid NOT NULL REFERENCES fma.units(id),
  warehouse_id uuid NOT NULL REFERENCES fma.warehouses(id),
  liter numeric NOT NULL CHECK (liter > 0),
  hm integer NOT NULL CHECK (hm >= 0),
  filled_at timestamptz NOT NULL,
  notes text NOT NULL DEFAULT '',
  device_id text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('menunggu_l1', 'menunggu_l2', 'disetujui', 'ditolak', 'dibatalkan')),
  hm_prev integer NOT NULL DEFAULT 0,
  hm_prev_at timestamptz,
  hm_naik integer NOT NULL DEFAULT 0,
  l_per_jam numeric,
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  correction_original jsonb,
  correction_reason text,
  corrected_by uuid REFERENCES fma.profiles(id),
  corrected_at timestamptz,
  created_by uuid NOT NULL REFERENCES fma.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  l1_approved_by uuid REFERENCES fma.profiles(id),
  l1_approved_at timestamptz,
  l2_approved_by uuid REFERENCES fma.profiles(id),
  l2_approved_at timestamptz,
  rejected_by uuid REFERENCES fma.profiles(id),
  rejected_at timestamptz,
  reject_reason text,
  cancelled_by uuid REFERENCES fma.profiles(id),
  cancelled_at timestamptz,
  cancel_reason text,
  sync_status text NOT NULL DEFAULT 'idle' CHECK (sync_status IN ('idle', 'pending', 'sending', 'synced', 'failed')),
  accurate_ia_no text,
  accurate_ia_id text,
  accurate_synced_at timestamptz,
  sync_error text,
  retry_count integer NOT NULL DEFAULT 0,
  next_retry_at timestamptz,
  claimed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fma_fuel_issues_unit_filled
  ON fma.fuel_issues (unit_id, filled_at DESC);

CREATE INDEX IF NOT EXISTS idx_fma_fuel_issues_sync_queue
  ON fma.fuel_issues (status, sync_status, next_retry_at);

CREATE INDEX IF NOT EXISTS idx_fma_fuel_issues_filled_at
  ON fma.fuel_issues (filled_at DESC);

-- 5. Jejak Audit Transaksi Pengisian BBM
CREATE TABLE IF NOT EXISTS fma.fuel_issue_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES fma.fuel_issues(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES fma.profiles(id),
  action text NOT NULL CHECK (action IN (
    'submit', 'approve_l1', 'approve_l2', 'correct', 'reject', 'cancel',
    'sync_ok', 'sync_fail', 'retry_sync', 'mark_synced'
  )),
  reason text,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fma_fuel_issue_events_issue_created
  ON fma.fuel_issue_events (issue_id, created_at);

-- 6. Penerimaan Solar (Receive Item dari Accurate)
CREATE TABLE IF NOT EXISTS fma.fuel_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ri_id text NOT NULL,
  ri_no text NOT NULL,
  line_no integer NOT NULL,
  trans_date date NOT NULL,
  warehouse_id uuid REFERENCES fma.warehouses(id),
  warehouse_name text NOT NULL DEFAULT '',
  item_no text NOT NULL,
  qty_liter numeric NOT NULL CHECK (qty_liter >= 0),
  status text NOT NULL,
  last_update timestamptz,
  raw_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ri_id, line_no)
);

CREATE INDEX IF NOT EXISTS idx_fma_fuel_receipts_trans_date
  ON fma.fuel_receipts (trans_date);

-- 7. Pengaturan Aplikasi & Accurate (Singleton Row id = 1)
CREATE TABLE IF NOT EXISTS fma.app_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_code text NOT NULL DEFAULT 'BUPR',
  item_no text NOT NULL DEFAULT 'SOLAR',
  adjustment_account_no text NOT NULL DEFAULT '6-1050',
  branch_name text NOT NULL DEFAULT '',
  project_no text NOT NULL DEFAULT '',
  description_template text NOT NULL DEFAULT 'HM {hm} - {unit} - {code}',
  detail_notes_template text NOT NULL DEFAULT 'HM {hm}',
  ia_number_prefix text NOT NULL DEFAULT '',
  hm_tolerance numeric NOT NULL DEFAULT 1.5,
  sync_enabled boolean NOT NULL DEFAULT false,
  ri_start_date date NOT NULL DEFAULT CURRENT_DATE,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO fma.app_settings (id, site_code)
VALUES (1, 'BUPR')
ON CONFLICT (id) DO NOTHING;

-- 8. Status & Cursor Sinkronisasi Worker
CREATE TABLE IF NOT EXISTS fma.sync_state (
  job_name text PRIMARY KEY,
  cursor text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_run_at timestamptz,
  last_ok_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Log Sinkronisasi Worker
CREATE TABLE IF NOT EXISTS fma.sync_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name text NOT NULL,
  level text NOT NULL CHECK (level IN ('info', 'warn', 'error')),
  message text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id uuid REFERENCES fma.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fma_sync_log_created_at
  ON fma.sync_log (created_at DESC);

-- 10. Cache Referensi Accurate (Departemen & Gudang)
CREATE TABLE IF NOT EXISTS fma.accurate_refs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_type text NOT NULL CHECK (ref_type IN ('department', 'warehouse')),
  ref_name text NOT NULL,
  ref_code text,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ref_type, ref_name)
);
