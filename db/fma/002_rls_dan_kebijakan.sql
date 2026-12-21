-- ============================================================================
-- FMA (Fuel Management App) — Fase 1: Row Level Security (5 Peran + service_role)
-- Aman dijalankan ulang (idempoten).
-- ============================================================================

-- Helper membaca peran user aktif saat ini
CREATE OR REPLACE FUNCTION fma.current_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
  SELECT role
  FROM fma.profiles
  WHERE id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fma.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM fma.profiles
    WHERE id = auth.uid()
      AND is_active = true
  );
$$;

-- Aktifkan RLS di semua 10 tabel
ALTER TABLE fma.warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.fuel_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.fuel_issue_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.fuel_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.sync_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.sync_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE fma.accurate_refs ENABLE ROW LEVEL SECURITY;

-- Grant dasar schema & tabel ke role Supabase (RLS yang menyaring akses)
GRANT USAGE ON SCHEMA fma TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA fma TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA fma TO authenticated, service_role;
GRANT SELECT ON fma.warehouses, fma.profiles, fma.units, fma.fuel_issues, fma.fuel_issue_events, fma.fuel_receipts, fma.app_settings, fma.accurate_refs, fma.sync_state, fma.sync_log TO authenticated;
GRANT INSERT, UPDATE, DELETE ON fma.warehouses, fma.profiles, fma.units, fma.app_settings TO authenticated;

-- ---- warehouses ----
DROP POLICY IF EXISTS fma_warehouses_select ON fma.warehouses;
CREATE POLICY fma_warehouses_select ON fma.warehouses
  FOR SELECT TO authenticated
  USING (fma.is_active_user());

DROP POLICY IF EXISTS fma_warehouses_admin_all ON fma.warehouses;
CREATE POLICY fma_warehouses_admin_all ON fma.warehouses
  FOR ALL TO authenticated
  USING (fma.current_role() = 'admin')
  WITH CHECK (fma.current_role() = 'admin');

-- ---- profiles ----
DROP POLICY IF EXISTS fma_profiles_select ON fma.profiles;
CREATE POLICY fma_profiles_select ON fma.profiles
  FOR SELECT TO authenticated
  USING (fma.is_active_user());

DROP POLICY IF EXISTS fma_profiles_admin_all ON fma.profiles;
CREATE POLICY fma_profiles_admin_all ON fma.profiles
  FOR ALL TO authenticated
  USING (fma.current_role() = 'admin')
  WITH CHECK (fma.current_role() = 'admin');

-- ---- units ----
DROP POLICY IF EXISTS fma_units_select ON fma.units;
CREATE POLICY fma_units_select ON fma.units
  FOR SELECT TO authenticated
  USING (fma.is_active_user());

DROP POLICY IF EXISTS fma_units_admin_all ON fma.units;
CREATE POLICY fma_units_admin_all ON fma.units
  FOR ALL TO authenticated
  USING (fma.current_role() = 'admin')
  WITH CHECK (fma.current_role() = 'admin');

-- ---- fuel_issues (mutasi wajib melalui RPC SECURITY DEFINER) ----
DROP POLICY IF EXISTS fma_fuel_issues_select ON fma.fuel_issues;
CREATE POLICY fma_fuel_issues_select ON fma.fuel_issues
  FOR SELECT TO authenticated
  USING (fma.is_active_user());

-- ---- fuel_issue_events (read-only bagi user aktif; ditulis via RPC) ----
DROP POLICY IF EXISTS fma_fuel_issue_events_select ON fma.fuel_issue_events;
CREATE POLICY fma_fuel_issue_events_select ON fma.fuel_issue_events
  FOR SELECT TO authenticated
  USING (fma.is_active_user());

-- ---- fuel_receipts ----
DROP POLICY IF EXISTS fma_fuel_receipts_select ON fma.fuel_receipts;
CREATE POLICY fma_fuel_receipts_select ON fma.fuel_receipts
  FOR SELECT TO authenticated
  USING (fma.is_active_user());

-- ---- app_settings ----
DROP POLICY IF EXISTS fma_app_settings_select ON fma.app_settings;
CREATE POLICY fma_app_settings_select ON fma.app_settings
  FOR SELECT TO authenticated
  USING (fma.is_active_user());

DROP POLICY IF EXISTS fma_app_settings_admin_all ON fma.app_settings;
CREATE POLICY fma_app_settings_admin_all ON fma.app_settings
  FOR ALL TO authenticated
  USING (fma.current_role() = 'admin')
  WITH CHECK (fma.current_role() = 'admin');

-- ---- sync_state & sync_log (khusus admin & pengawas_fuel untuk baca) ----
DROP POLICY IF EXISTS fma_sync_state_select ON fma.sync_state;
CREATE POLICY fma_sync_state_select ON fma.sync_state
  FOR SELECT TO authenticated
  USING (fma.current_role() IN ('admin', 'pengawas_fuel'));

DROP POLICY IF EXISTS fma_sync_log_select ON fma.sync_log;
CREATE POLICY fma_sync_log_select ON fma.sync_log
  FOR SELECT TO authenticated
  USING (fma.current_role() IN ('admin', 'pengawas_fuel'));

-- ---- accurate_refs ----
DROP POLICY IF EXISTS fma_accurate_refs_select ON fma.accurate_refs;
CREATE POLICY fma_accurate_refs_select ON fma.accurate_refs
  FOR SELECT TO authenticated
  USING (fma.is_active_user());

-- ---- service_role bypass penuh ----
DROP POLICY IF EXISTS fma_warehouses_service ON fma.warehouses;
CREATE POLICY fma_warehouses_service ON fma.warehouses FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_profiles_service ON fma.profiles;
CREATE POLICY fma_profiles_service ON fma.profiles FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_units_service ON fma.units;
CREATE POLICY fma_units_service ON fma.units FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_fuel_issues_service ON fma.fuel_issues;
CREATE POLICY fma_fuel_issues_service ON fma.fuel_issues FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_fuel_issue_events_service ON fma.fuel_issue_events;
CREATE POLICY fma_fuel_issue_events_service ON fma.fuel_issue_events FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_fuel_receipts_service ON fma.fuel_receipts;
CREATE POLICY fma_fuel_receipts_service ON fma.fuel_receipts FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_app_settings_service ON fma.app_settings;
CREATE POLICY fma_app_settings_service ON fma.app_settings FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_sync_state_service ON fma.sync_state;
CREATE POLICY fma_sync_state_service ON fma.sync_state FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_sync_log_service ON fma.sync_log;
CREATE POLICY fma_sync_log_service ON fma.sync_log FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS fma_accurate_refs_service ON fma.accurate_refs;
CREATE POLICY fma_accurate_refs_service ON fma.accurate_refs FOR ALL TO service_role USING (true) WITH CHECK (true);
