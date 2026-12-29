-- ============================================================================
-- FMA (Fuel Management App) — Fase 1: Trigger, Kalkulasi, 8 Peringatan, & Kunci FR-25
-- Aman dijalankan ulang (idempoten).
-- ============================================================================

-- Format angka bulat Indonesia dengan titik ribuan (contoh: 12358 -> '12.358')
CREATE OR REPLACE FUNCTION fma.format_id_int(p_val numeric)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_rounded bigint := round(p_val)::bigint;
  v_sign text := CASE WHEN v_rounded < 0 THEN '-' ELSE '' END;
  v_digits text := abs(v_rounded)::text;
BEGIN
  RETURN v_sign || regexp_replace(v_digits, '(\d)(?=(\d{3})+$)', '\1.', 'g');
END;
$$;

-- Hitung stok sumber BBM saat ini (opening_balance + approved RI - active issues)
-- CATATAN BISNIS (HANDOVER):
-- - Batas tanggal memakai WIB ('Asia/Jakarta') agar selaras dengan tanggal dokumen Accurate.
-- - Accurate Online mengembalikan status RI berbahasa Indonesia ('DITERIMA', 'DIFAKTUR'),
--   jadi semua padanan status aktif harus masuk daftar IN (...) di bawah.
CREATE OR REPLACE FUNCTION fma.warehouse_current_stock(p_warehouse_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
  WITH wh AS (
    SELECT id, opening_balance, opening_date
    FROM fma.warehouses
    WHERE id = p_warehouse_id
  ),
  rcpt AS (
    SELECT COALESCE(SUM(r.qty_liter), 0) AS total_in
    FROM fma.fuel_receipts r
    JOIN wh ON wh.id = r.warehouse_id
    WHERE upper(r.status) IN ('APPROVED', 'DISETUJUI', 'DITERIMA', 'DIFAKTUR', 'RECEIVED', 'BILLED', 'PARTIAL_BILLED')
      AND r.trans_date >= wh.opening_date
  ),
  iss AS (
    SELECT COALESCE(SUM(i.liter), 0) AS total_out
    FROM fma.fuel_issues i
    JOIN wh ON wh.id = i.warehouse_id
    WHERE i.status NOT IN ('ditolak', 'dibatalkan')
      AND (i.filled_at AT TIME ZONE 'Asia/Jakarta')::date >= wh.opening_date
  )
  SELECT COALESCE((SELECT opening_balance FROM wh), 0)
       + COALESCE((SELECT total_in FROM rcpt), 0)
       - COALESCE((SELECT total_out FROM iss), 0);
$$;

-- Evaluasi metrik HM naik, L/jam, & 8 peringatan anomali
CREATE OR REPLACE FUNCTION fma.evaluate_issue_metrics(
  p_unit_id uuid,
  p_warehouse_id uuid,
  p_liter numeric,
  p_hm integer,
  p_filled_at timestamptz,
  p_exclude_issue_id uuid DEFAULT NULL
)
RETURNS TABLE (
  hm_prev integer,
  hm_prev_at timestamptz,
  hm_naik integer,
  l_per_jam numeric,
  warnings jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_unit fma.units%ROWTYPE;
  v_wh fma.warehouses%ROWTYPE;
  v_hm_tolerance numeric := 1.5;
  v_prev_hm integer;
  v_prev_at timestamptz;
  v_is_first boolean := false;
  v_hm_naik integer;
  v_jam_berlalu numeric;
  v_lph numeric;
  v_stock numeric;
  v_warnings jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_unit FROM fma.units WHERE id = p_unit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unit tidak ditemukan: %', p_unit_id;
  END IF;

  SELECT * INTO v_wh FROM fma.warehouses WHERE id = p_warehouse_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gudang/sumber BBM tidak ditemukan: %', p_warehouse_id;
  END IF;

  SELECT COALESCE(hm_tolerance, 1.5) INTO v_hm_tolerance
  FROM fma.app_settings WHERE id = 1;

  -- Cari isian aktif tepat sebelumnya secara kronologis
  SELECT fi.hm, fi.filled_at
  INTO v_prev_hm, v_prev_at
  FROM fma.fuel_issues fi
  WHERE fi.unit_id = p_unit_id
    AND fi.status NOT IN ('ditolak', 'dibatalkan')
    AND (p_exclude_issue_id IS NULL OR fi.id <> p_exclude_issue_id)
    AND fi.filled_at < p_filled_at
  ORDER BY fi.filled_at DESC, fi.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    v_prev_hm := v_unit.initial_hm;
    v_prev_at := v_unit.initial_hm_at;
    v_is_first := true;
  END IF;

  v_hm_naik := p_hm - v_prev_hm;
  v_jam_berlalu := GREATEST(0, EXTRACT(EPOCH FROM (p_filled_at - v_prev_at)) / 3600.0);
  v_lph := CASE WHEN v_hm_naik > 0 THEN ROUND((p_liter / v_hm_naik)::numeric, 2) ELSE NULL END;

  -- Stok sumber saat ini (tidak menghitung ulang transaksi ini jika sudah ada)
  v_stock := fma.warehouse_current_stock(p_warehouse_id);
  IF p_exclude_issue_id IS NOT NULL THEN
    SELECT v_stock + COALESCE(SUM(fi.liter), 0)
    INTO v_stock
    FROM fma.fuel_issues fi
    WHERE fi.id = p_exclude_issue_id
      AND fi.warehouse_id = p_warehouse_id
      AND fi.status NOT IN ('ditolak', 'dibatalkan');
  END IF;

  -- 1. HM mundur
  IF v_hm_naik < 0 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'hm_mundur',
      'severity', 'danger',
      'title', 'HM mundur',
      'message', format('HM lebih kecil dari isi terakhir (%s). Cek angka di unit.', fma.format_id_int(v_prev_hm))
    ));
  END IF;

  -- 2. HM tidak naik
  IF v_hm_naik = 0 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'hm_tidak_naik',
      'severity', 'warning',
      'title', 'HM tidak naik',
      'message', format('HM sama dengan isi terakhir (%s). Cek angka di unit.', fma.format_id_int(v_prev_hm))
    ));
  END IF;

  -- 3. HM naik lebih cepat dari waktu
  IF v_hm_naik > 0 AND v_hm_naik > (v_jam_berlalu * v_hm_tolerance + 0.5) THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'hm_terlalu_cepat',
      'severity', 'warning',
      'title', 'HM naik lebih cepat dari waktu',
      'message', format('HM naik %s jam dalam %s jam. Cek lagi angka HM di unit.',
        fma.format_id_int(v_hm_naik), to_char(ROUND(v_jam_berlalu, 1), 'FM999990.0'))
    ));
  END IF;

  -- 4. HM naik terlalu jauh (> 200 jam pada isian pertama setelah HM awal di master)
  IF v_is_first AND v_hm_naik > 200 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'hm_terlalu_jauh',
      'severity', 'warning',
      'title', 'HM naik terlalu jauh',
      'message', format('HM naik %s jam dari angka terakhir. Cek lagi angka HM di unit.', fma.format_id_int(v_hm_naik))
    ));
  END IF;

  -- 5. Pemakaian di luar batas L/jam
  IF v_lph IS NOT NULL AND (v_lph < v_unit.min_lph OR v_lph > v_unit.max_lph) THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'lph_diluar_batas',
      'severity', 'warning',
      'title', 'Pemakaian di luar batas',
      'message', format('%s L per jam, batas wajar %s %s–%s L per jam.',
        replace(to_char(ROUND(v_lph, 1), 'FM999990.0'), '.', ','),
        lower(v_unit.kind), v_unit.min_lph, v_unit.max_lph)
    ));
  END IF;

  -- 6. Melebihi kapasitas tangki
  IF v_unit.tank_capacity > 0 AND p_liter > v_unit.tank_capacity THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'melebihi_tangki',
      'severity', 'warning',
      'title', 'Melebihi kapasitas tangki',
      'message', format('%s L, kapasitas tangki %s %s L.',
        fma.format_id_int(p_liter), lower(v_unit.kind), fma.format_id_int(v_unit.tank_capacity))
    ));
  END IF;

  -- 7. Melebihi stok sumber
  IF p_liter > v_stock THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'melebihi_stok',
      'severity', 'warning',
      'title', 'Melebihi stok',
      'message', format('Stok %s tinggal %s L.', v_wh.name, fma.format_id_int(v_stock))
    ));
  END IF;

  -- 8. Waktu isi di masa depan (> 10 menit setelah jam server)
  IF p_filled_at > now() + interval '10 minutes' THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'waktu_masa_depan',
      'severity', 'warning',
      'title', 'Waktu isi di masa depan',
      'message', 'Cek tanggal dan jam pengisian.'
    ));
  END IF;

  RETURN QUERY SELECT v_prev_hm, v_prev_at, v_hm_naik, v_lph, v_warnings;
END;
$$;

-- Trigger BEFORE INSERT: generate kode, tetapkan status 2 tingkat, & hitung metrik
CREATE OR REPLACE FUNCTION fma.trg_fuel_issues_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_role text;
  v_metrics record;
BEGIN
  IF NEW.code IS NULL OR btrim(NEW.code) = '' THEN
    NEW.code := 'FMA-' || lpad(nextval('fma.fuel_issue_code_seq')::text, 7, '0');
  END IF;

  SELECT role INTO v_role FROM fma.profiles WHERE id = NEW.created_by;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil pembuat tidak ditemukan: %', NEW.created_by;
  END IF;

  IF v_role = 'admin' THEN
    NEW.status := 'disetujui';
    NEW.l1_approved_by := NEW.created_by;
    NEW.l1_approved_at := COALESCE(NEW.l1_approved_at, now());
    NEW.l2_approved_by := NEW.created_by;
    NEW.l2_approved_at := COALESCE(NEW.l2_approved_at, now());
    IF NEW.sync_status IS NULL OR NEW.sync_status = 'idle' THEN
      NEW.sync_status := 'pending';
    END IF;
  ELSIF v_role = 'pengawas_fuel' THEN
    NEW.status := 'menunggu_l2';
    NEW.l1_approved_by := NEW.created_by;
    NEW.l1_approved_at := COALESCE(NEW.l1_approved_at, now());
    NEW.sync_status := 'idle';
  ELSE
    NEW.status := 'menunggu_l1';
    NEW.sync_status := 'idle';
  END IF;

  SELECT * INTO v_metrics
  FROM fma.evaluate_issue_metrics(NEW.unit_id, NEW.warehouse_id, NEW.liter, NEW.hm, NEW.filled_at, NULL);

  NEW.hm_prev := v_metrics.hm_prev;
  NEW.hm_prev_at := v_metrics.hm_prev_at;
  NEW.hm_naik := v_metrics.hm_naik;
  NEW.l_per_jam := v_metrics.l_per_jam;
  NEW.warnings := v_metrics.warnings;
  NEW.updated_at := now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fma_fuel_issues_bi ON fma.fuel_issues;
CREATE TRIGGER trg_fma_fuel_issues_bi
  BEFORE INSERT ON fma.fuel_issues
  FOR EACH ROW
  EXECUTE FUNCTION fma.trg_fuel_issues_before_insert();

-- Trigger BEFORE UPDATE OR DELETE: Kunci FR-25 jika sudah sending/synced ke Accurate
CREATE OR REPLACE FUNCTION fma.trg_fuel_issues_lock_fr25()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.sync_status IN ('sending', 'synced') THEN
      RAISE EXCEPTION 'Transaksi % sudah masuk atau sedang dikirim ke Accurate dan terkunci (FR-25).', OLD.code;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.sync_status IN ('sending', 'synced') THEN
    IF NEW.unit_id IS DISTINCT FROM OLD.unit_id
       OR NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id
       OR NEW.liter IS DISTINCT FROM OLD.liter
       OR NEW.hm IS DISTINCT FROM OLD.hm
       OR NEW.filled_at IS DISTINCT FROM OLD.filled_at
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Transaksi % terkunci karena status sinkron Accurate: % (FR-25).', OLD.code, OLD.sync_status;
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fma_fuel_issues_lock ON fma.fuel_issues;
CREATE TRIGGER trg_fma_fuel_issues_lock
  BEFORE UPDATE OR DELETE ON fma.fuel_issues
  FOR EACH ROW
  EXECUTE FUNCTION fma.trg_fuel_issues_lock_fr25();

-- Trigger AFTER INSERT OR UPDATE: Evaluasi ulang isian setelahnya jika ada data offline susulan
CREATE OR REPLACE FUNCTION fma.trg_fuel_issues_reeval_next()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_row record;
  v_metrics record;
BEGIN
  IF current_setting('fma.skip_reeval', true) = '1' THEN
    RETURN NULL;
  END IF;

  PERFORM set_config('fma.skip_reeval', '1', true);

  FOR v_row IN
    SELECT id, unit_id, warehouse_id, liter, hm, filled_at
    FROM fma.fuel_issues
    WHERE unit_id = NEW.unit_id
      AND id <> NEW.id
      AND filled_at > NEW.filled_at
      AND status NOT IN ('ditolak', 'dibatalkan')
      AND sync_status NOT IN ('sending', 'synced')
    ORDER BY filled_at ASC, created_at ASC
  LOOP
    SELECT * INTO v_metrics
    FROM fma.evaluate_issue_metrics(v_row.unit_id, v_row.warehouse_id, v_row.liter, v_row.hm, v_row.filled_at, v_row.id);

    UPDATE fma.fuel_issues
    SET hm_prev = v_metrics.hm_prev,
        hm_prev_at = v_metrics.hm_prev_at,
        hm_naik = v_metrics.hm_naik,
        l_per_jam = v_metrics.l_per_jam,
        warnings = v_metrics.warnings
    WHERE id = v_row.id;
  END LOOP;

  PERFORM set_config('fma.skip_reeval', '0', true);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_fma_fuel_issues_reeval ON fma.fuel_issues;
CREATE TRIGGER trg_fma_fuel_issues_reeval
  AFTER INSERT OR UPDATE OF liter, hm, filled_at, status, warehouse_id ON fma.fuel_issues
  FOR EACH ROW
  EXECUTE FUNCTION fma.trg_fuel_issues_reeval_next();
