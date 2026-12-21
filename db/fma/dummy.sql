-- ============================================================================
-- FMA (Fuel Management App) — Data Dummy Pengembangan (Site BUPR)
-- Gunakan data palsu untuk uji coba lokal/staging. Aman dijalankan ulang.
-- ============================================================================

-- 2 Gudang Sumber BBM
INSERT INTO fma.warehouses (id, code, name, kind, accurate_warehouse, capacity, opening_balance, opening_date)
VALUES
  ('11111111-1111-4111-8111-000000000001', 'TU-01', 'Tangki Utama 10.000L', 'tangki_utama', 'Tangki Utama', 10000, 7500, CURRENT_DATE - 14),
  ('11111111-1111-4111-8111-000000000002', 'FT-01', 'Fuel Truck 01', 'fuel_truck', 'Fuel Truck 01', 5000, 3200, CURRENT_DATE - 14)
ON CONFLICT (code) DO NOTHING;

-- 5 Akun (1 per peran) dengan UUID deterministik palsu
INSERT INTO fma.profiles (id, username, name, role, is_active, default_warehouse_id)
VALUES
  ('22222222-2222-4222-8222-000000000001', 'fuelman1', 'Budi Lapangan (Dummy)', 'fuelman', true, '11111111-1111-4111-8111-000000000002'),
  ('22222222-2222-4222-8222-000000000002', 'prod1', 'Hendra Produksi (Dummy)', 'pengawas_produksi', true, '11111111-1111-4111-8111-000000000002'),
  ('22222222-2222-4222-8222-000000000003', 'hrga1', 'Sari HRGA (Dummy)', 'pengawas_hrga', true, '11111111-1111-4111-8111-000000000002'),
  ('22222222-2222-4222-8222-000000000004', 'fuelspv', 'Andi Pengawas Fuel (Dummy)', 'pengawas_fuel', true, '11111111-1111-4111-8111-000000000001'),
  ('22222222-2222-4222-8222-000000000005', 'admin1', 'Rina Admin (Dummy)', 'admin', true, '11111111-1111-4111-8111-000000000001')
ON CONFLICT (username) DO NOTHING;

-- 8 Unit Contoh (EXCA, DOZER, DT, SUPPORT)
INSERT INTO fma.units (id, code, kind, display_group, accurate_dept, tank_capacity, min_lph, max_lph, initial_hm, initial_hm_at)
VALUES
  ('33333333-3333-4333-8333-000000000001', 'EX01', 'Excavator', 'EXCA', 'EX01', 400, 20, 30, 12350, now() - interval '20 hours'),
  ('33333333-3333-4333-8333-000000000002', 'EX02', 'Excavator', 'EXCA', 'EX02', 400, 20, 30, 9800, now() - interval '20 hours'),
  ('33333333-3333-4333-8333-000000000003', 'DZ01', 'Dozer', 'DOZER', 'DZ01', 350, 12, 22, 8100, now() - interval '20 hours'),
  ('33333333-3333-4333-8333-000000000004', 'DZ02', 'Dozer', 'DOZER', 'DZ02', 350, 12, 22, 7450, now() - interval '20 hours'),
  ('33333333-3333-4333-8333-000000000005', 'DT01', 'Dump Truck', 'DT', 'DT01', 300, 12, 18, 5400, now() - interval '20 hours'),
  ('33333333-3333-4333-8333-000000000006', 'DT02', 'Dump Truck', 'DT', 'DT02', 300, 12, 18, 6120, now() - interval '20 hours'),
  ('33333333-3333-4333-8333-000000000007', 'GR01', 'Grader', 'SUPPORT', 'GR01', 250, 10, 16, 4300, now() - interval '20 hours'),
  ('33333333-3333-4333-8333-000000000008', 'LV01', 'Light Vehicle', 'SUPPORT', 'LV01', 80, 5, 15, 2200, now() - interval '20 hours')
ON CONFLICT (code) DO NOTHING;

-- Pengaturan awal Site BUPR (sinkronisasi default mati)
UPDATE fma.app_settings
SET site_code = 'BUPR',
    sync_enabled = false
WHERE id = 1;
