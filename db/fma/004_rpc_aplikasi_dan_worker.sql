-- ============================================================================
-- FMA (Fuel Management App) — Fase 1: 10 RPC Aplikasi & 9 RPC Worker
-- Aman dijalankan ulang (idempoten).
-- ============================================================================

-- ============================================================================
-- BAGIAN A: 10 RPC APLIKASI (authenticated + service_role)
-- ============================================================================

-- 1. Submit pengisian BBM (idempoten berdasarkan client_uuid)
CREATE OR REPLACE FUNCTION fma.submit_fuel_issue(
  p_client_uuid uuid,
  p_unit_id uuid,
  p_warehouse_id uuid,
  p_liter numeric,
  p_hm integer,
  p_filled_at timestamptz,
  p_notes text DEFAULT '',
  p_device_id text DEFAULT ''
)
RETURNS fma.fuel_issues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing fma.fuel_issues%ROWTYPE;
  v_inserted fma.fuel_issues%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT fma.is_active_user() THEN
    RAISE EXCEPTION 'Akses ditolak: pengguna belum login atau tidak aktif.';
  END IF;

  SELECT * INTO v_existing
  FROM fma.fuel_issues
  WHERE client_uuid = p_client_uuid;

  IF FOUND THEN
    RETURN v_existing;
  END IF;

  INSERT INTO fma.fuel_issues (
    client_uuid, code, unit_id, warehouse_id, liter, hm, filled_at,
    notes, device_id, status, created_by
  )
  VALUES (
    p_client_uuid, '', p_unit_id, p_warehouse_id, p_liter, p_hm, p_filled_at,
    COALESCE(p_notes, ''), COALESCE(p_device_id, ''), 'menunggu_l1', v_uid
  )
  RETURNING * INTO v_inserted;

  INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, after_data)
  VALUES (
    v_inserted.id,
    v_uid,
    'submit',
    jsonb_build_object(
      'liter', v_inserted.liter,
      'hm', v_inserted.hm,
      'warehouse_id', v_inserted.warehouse_id,
      'status', v_inserted.status
    )
  );

  RETURN v_inserted;
END;
$$;

-- 2. Approve tunggal (dengan koreksi opsional; wajib L1 -> L2 ketat)
CREATE OR REPLACE FUNCTION fma.approve_fuel_issue(
  p_issue_id uuid,
  p_liter numeric DEFAULT NULL,
  p_hm integer DEFAULT NULL,
  p_warehouse_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_correction_reason text DEFAULT NULL
)
RETURNS fma.fuel_issues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := fma.current_role();
  v_issue fma.fuel_issues%ROWTYPE;
  v_new_liter numeric;
  v_new_hm integer;
  v_new_wh uuid;
  v_new_notes text;
  v_has_changes boolean := false;
  v_metrics record;
  v_hm_prev integer;
  v_hm_prev_at timestamptz;
  v_hm_naik integer;
  v_lph numeric;
  v_warnings jsonb;
  v_orig jsonb;
  v_updated fma.fuel_issues%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: pengguna tidak aktif.';
  END IF;

  SELECT * INTO v_issue
  FROM fma.fuel_issues
  WHERE id = p_issue_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.';
  END IF;

  IF v_issue.sync_status IN ('sending', 'synced') THEN
    RAISE EXCEPTION 'Transaksi % sudah terkunci karena sinkron Accurate (FR-25).', v_issue.code;
  END IF;

  IF v_issue.status = 'menunggu_l1' THEN
    IF v_role <> 'pengawas_fuel' THEN
      RAISE EXCEPTION 'Hanya Pengawas Fuel yang dapat melakukan approval L1 (Admin wajib menunggu L1).';
    END IF;
  ELSIF v_issue.status = 'menunggu_l2' THEN
    IF v_role <> 'admin' THEN
      RAISE EXCEPTION 'Hanya Admin yang dapat melakukan approval L2.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Status transaksi (%) tidak dapat di-approve.', v_issue.status;
  END IF;

  v_new_liter := COALESCE(p_liter, v_issue.liter);
  v_new_hm := COALESCE(p_hm, v_issue.hm);
  v_new_wh := COALESCE(p_warehouse_id, v_issue.warehouse_id);
  v_new_notes := COALESCE(p_notes, v_issue.notes);

  v_has_changes := (v_new_liter IS DISTINCT FROM v_issue.liter)
    OR (v_new_hm IS DISTINCT FROM v_issue.hm)
    OR (v_new_wh IS DISTINCT FROM v_issue.warehouse_id)
    OR (v_new_notes IS DISTINCT FROM v_issue.notes);

  v_hm_prev := v_issue.hm_prev;
  v_hm_prev_at := v_issue.hm_prev_at;
  v_hm_naik := v_issue.hm_naik;
  v_lph := v_issue.l_per_jam;
  v_warnings := v_issue.warnings;

  IF v_has_changes THEN
    IF p_correction_reason IS NULL OR btrim(p_correction_reason) = '' THEN
      RAISE EXCEPTION 'Alasan koreksi wajib diisi saat mengubah data transaksi.';
    END IF;

    v_orig := COALESCE(
      v_issue.correction_original,
      jsonb_build_object(
        'liter', v_issue.liter,
        'hm', v_issue.hm,
        'warehouse_id', v_issue.warehouse_id,
        'notes', v_issue.notes
      )
    );

    SELECT * INTO v_metrics
    FROM fma.evaluate_issue_metrics(v_issue.unit_id, v_new_wh, v_new_liter, v_new_hm, v_issue.filled_at, v_issue.id);

    v_hm_prev := v_metrics.hm_prev;
    v_hm_prev_at := v_metrics.hm_prev_at;
    v_hm_naik := v_metrics.hm_naik;
    v_lph := v_metrics.l_per_jam;
    v_warnings := v_metrics.warnings;

    INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, reason, before_data, after_data)
    VALUES (
      v_issue.id,
      v_uid,
      'correct',
      btrim(p_correction_reason),
      jsonb_build_object('liter', v_issue.liter, 'hm', v_issue.hm, 'warehouse_id', v_issue.warehouse_id, 'notes', v_issue.notes),
      jsonb_build_object('liter', v_new_liter, 'hm', v_new_hm, 'warehouse_id', v_new_wh, 'notes', v_new_notes)
    );
  ELSE
    v_orig := v_issue.correction_original;
  END IF;

  IF v_issue.status = 'menunggu_l1' THEN
    UPDATE fma.fuel_issues
    SET liter = v_new_liter,
        hm = v_new_hm,
        warehouse_id = v_new_wh,
        notes = v_new_notes,
        hm_prev = v_hm_prev,
        hm_prev_at = v_hm_prev_at,
        hm_naik = v_hm_naik,
        l_per_jam = v_lph,
        warnings = v_warnings,
        correction_original = v_orig,
        correction_reason = CASE WHEN v_has_changes THEN btrim(p_correction_reason) ELSE correction_reason END,
        corrected_by = CASE WHEN v_has_changes THEN v_uid ELSE corrected_by END,
        corrected_at = CASE WHEN v_has_changes THEN now() ELSE corrected_at END,
        status = 'menunggu_l2',
        l1_approved_by = v_uid,
        l1_approved_at = now()
    WHERE id = v_issue.id
    RETURNING * INTO v_updated;

    INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, after_data)
    VALUES (v_updated.id, v_uid, 'approve_l1', jsonb_build_object('status', 'menunggu_l2'));
  ELSE
    UPDATE fma.fuel_issues
    SET liter = v_new_liter,
        hm = v_new_hm,
        warehouse_id = v_new_wh,
        notes = v_new_notes,
        hm_prev = v_hm_prev,
        hm_prev_at = v_hm_prev_at,
        hm_naik = v_hm_naik,
        l_per_jam = v_lph,
        warnings = v_warnings,
        correction_original = v_orig,
        correction_reason = CASE WHEN v_has_changes THEN btrim(p_correction_reason) ELSE correction_reason END,
        corrected_by = CASE WHEN v_has_changes THEN v_uid ELSE corrected_by END,
        corrected_at = CASE WHEN v_has_changes THEN now() ELSE corrected_at END,
        status = 'disetujui',
        sync_status = 'pending',
        l2_approved_by = v_uid,
        l2_approved_at = now()
    WHERE id = v_issue.id
    RETURNING * INTO v_updated;

    INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, after_data)
    VALUES (v_updated.id, v_uid, 'approve_l2', jsonb_build_object('status', 'disetujui', 'sync_status', 'pending'));
  END IF;

  RETURN v_updated;
END;
$$;

-- 3. Approve massal (menolak jika ada item berperingatan atau status tidak sesuai tingkat peran)
CREATE OR REPLACE FUNCTION fma.approve_fuel_issues(p_issue_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := fma.current_role();
  v_expected_status text;
  v_issue fma.fuel_issues%ROWTYPE;
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL OR v_role NOT IN ('pengawas_fuel', 'admin') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Pengawas Fuel (L1) atau Admin (L2) yang dapat melakukan approval massal.';
  END IF;

  v_expected_status := CASE WHEN v_role = 'pengawas_fuel' THEN 'menunggu_l1' ELSE 'menunggu_l2' END;

  FOR v_issue IN
    SELECT * FROM fma.fuel_issues
    WHERE id = ANY(p_issue_ids)
    FOR UPDATE
  LOOP
    IF v_issue.status <> v_expected_status THEN
      RAISE EXCEPTION 'Transaksi % berstatus %, tidak sesuai untuk approval massal peran %.', v_issue.code, v_issue.status, v_role;
    END IF;

    IF jsonb_array_length(v_issue.warnings) > 0 THEN
      RAISE EXCEPTION 'Transaksi % memiliki peringatan anomali dan harus diperiksa satu per satu.', v_issue.code;
    END IF;

    PERFORM fma.approve_fuel_issue(v_issue.id, NULL, NULL, NULL, NULL, NULL);
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 4. Tolak transaksi (wajib alasan)
CREATE OR REPLACE FUNCTION fma.reject_fuel_issue(p_issue_id uuid, p_reason text)
RETURNS fma.fuel_issues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := fma.current_role();
  v_issue fma.fuel_issues%ROWTYPE;
  v_updated fma.fuel_issues%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_role NOT IN ('pengawas_fuel', 'admin') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Pengawas Fuel atau Admin yang dapat menolak transaksi.';
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Alasan penolakan wajib diisi.';
  END IF;

  SELECT * INTO v_issue FROM fma.fuel_issues WHERE id = p_issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.';
  END IF;

  IF v_issue.sync_status IN ('sending', 'synced') THEN
    RAISE EXCEPTION 'Transaksi % terkunci karena sinkron Accurate (FR-25).', v_issue.code;
  END IF;

  IF v_role = 'pengawas_fuel' AND v_issue.status <> 'menunggu_l1' THEN
    RAISE EXCEPTION 'Pengawas Fuel hanya dapat menolak transaksi berstatus menunggu_l1.';
  END IF;

  IF v_role = 'admin' AND v_issue.status <> 'menunggu_l2' THEN
    RAISE EXCEPTION 'Admin hanya dapat menolak transaksi berstatus menunggu_l2.';
  END IF;

  UPDATE fma.fuel_issues
  SET status = 'ditolak',
      rejected_by = v_uid,
      rejected_at = now(),
      reject_reason = btrim(p_reason)
  WHERE id = v_issue.id
  RETURNING * INTO v_updated;

  INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, reason)
  VALUES (v_updated.id, v_uid, 'reject', btrim(p_reason));

  RETURN v_updated;
END;
$$;

-- 5. Batalkan transaksi (pemilik sebelum disetujui / pengawas_fuel / admin)
CREATE OR REPLACE FUNCTION fma.cancel_fuel_issue(p_issue_id uuid, p_reason text DEFAULT '')
RETURNS fma.fuel_issues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := fma.current_role();
  v_issue fma.fuel_issues%ROWTYPE;
  v_updated fma.fuel_issues%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: pengguna tidak aktif.';
  END IF;

  SELECT * INTO v_issue FROM fma.fuel_issues WHERE id = p_issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.';
  END IF;

  IF v_issue.sync_status IN ('sending', 'synced') THEN
    RAISE EXCEPTION 'Transaksi % terkunci karena sinkron Accurate (FR-25).', v_issue.code;
  END IF;

  IF v_issue.status IN ('disetujui', 'ditolak', 'dibatalkan') THEN
    RAISE EXCEPTION 'Transaksi berstatus % tidak dapat dibatalkan.', v_issue.status;
  END IF;

  IF v_role IN ('fuelman', 'pengawas_produksi', 'pengawas_hrga') AND v_issue.created_by <> v_uid THEN
    RAISE EXCEPTION 'Anda hanya dapat membatalkan transaksi milik sendiri.';
  END IF;

  IF v_role = 'pengawas_fuel' AND v_issue.status = 'menunggu_l2' AND v_issue.created_by <> v_uid THEN
    RAISE EXCEPTION 'Pengawas Fuel tidak dapat membatalkan transaksi L2 milik pengguna lain.';
  END IF;

  UPDATE fma.fuel_issues
  SET status = 'dibatalkan',
      cancelled_by = v_uid,
      cancelled_at = now(),
      cancel_reason = COALESCE(NULLIF(btrim(p_reason), ''), 'Dibatalkan pengguna')
  WHERE id = v_issue.id
  RETURNING * INTO v_updated;

  INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, reason)
  VALUES (v_updated.id, v_uid, 'cancel', v_updated.cancel_reason);

  RETURN v_updated;
END;
$$;

-- 6. Kirim ulang transaksi gagal Accurate
CREATE OR REPLACE FUNCTION fma.retry_fuel_sync(p_issue_id uuid)
RETURNS fma.fuel_issues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := fma.current_role();
  v_issue fma.fuel_issues%ROWTYPE;
  v_updated fma.fuel_issues%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_role NOT IN ('pengawas_fuel', 'admin') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Pengawas Fuel atau Admin yang dapat mengirim ulang Accurate.';
  END IF;

  SELECT * INTO v_issue FROM fma.fuel_issues WHERE id = p_issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.';
  END IF;

  IF v_issue.status <> 'disetujui' THEN
    RAISE EXCEPTION 'Transaksi belum berstatus disetujui.';
  END IF;

  IF v_issue.sync_status IN ('sending', 'synced') THEN
    RAISE EXCEPTION 'Transaksi sudah terkirim atau sedang dikirim.';
  END IF;

  UPDATE fma.fuel_issues
  SET sync_status = 'pending',
      sync_error = NULL,
      next_retry_at = now()
  WHERE id = v_issue.id
  RETURNING * INTO v_updated;

  INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action)
  VALUES (v_updated.id, v_uid, 'retry_sync');

  RETURN v_updated;
END;
$$;

-- 7. Tandai manual sudah ada di Accurate (khusus Admin)
CREATE OR REPLACE FUNCTION fma.mark_fuel_synced(
  p_issue_id uuid,
  p_accurate_ia_no text,
  p_reason text DEFAULT 'Ditandai manual oleh Admin'
)
RETURNS fma.fuel_issues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := fma.current_role();
  v_issue fma.fuel_issues%ROWTYPE;
  v_updated fma.fuel_issues%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang dapat menandai manual masuk Accurate.';
  END IF;

  IF p_accurate_ia_no IS NULL OR btrim(p_accurate_ia_no) = '' THEN
    RAISE EXCEPTION 'Nomor bukti IA Accurate wajib diisi.';
  END IF;

  SELECT * INTO v_issue FROM fma.fuel_issues WHERE id = p_issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.';
  END IF;

  IF v_issue.status <> 'disetujui' THEN
    RAISE EXCEPTION 'Hanya transaksi disetujui yang dapat ditandai masuk Accurate.';
  END IF;

  UPDATE fma.fuel_issues
  SET sync_status = 'synced',
      accurate_ia_no = btrim(p_accurate_ia_no),
      accurate_synced_at = now(),
      sync_error = NULL
  WHERE id = v_issue.id
  RETURNING * INTO v_updated;

  INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, reason, after_data)
  VALUES (
    v_updated.id,
    v_uid,
    'mark_synced',
    btrim(p_reason),
    jsonb_build_object('accurate_ia_no', v_updated.accurate_ia_no)
  );

  RETURN v_updated;
END;
$$;

-- 8. Ringkasan Dasbor Kantor & Beranda Pengawas
CREATE OR REPLACE FUNCTION fma.dash_overview(p_days integer DEFAULT 7)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_days integer := GREATEST(1, LEAST(COALESCE(p_days, 7), 90));
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_res jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT fma.is_active_user() THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  SELECT jsonb_build_object(
    'today_wib', v_today,
    'keluar_hari_ini', COALESCE((
      SELECT SUM(liter) FROM fma.fuel_issues
      WHERE status NOT IN ('ditolak', 'dibatalkan')
        AND (filled_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
    ), 0),
    'transaksi_hari_ini', COALESCE((
      SELECT COUNT(*) FROM fma.fuel_issues
      WHERE status NOT IN ('ditolak', 'dibatalkan')
        AND (filled_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
    ), 0),
    'masuk_hari_ini', COALESCE((
      SELECT SUM(qty_liter) FROM fma.fuel_receipts
      WHERE upper(status) IN ('APPROVED', 'DISETUJUI')
        AND trans_date = v_today
    ), 0),
    'menunggu_l1', COALESCE((SELECT COUNT(*) FROM fma.fuel_issues WHERE status = 'menunggu_l1'), 0),
    'menunggu_l2', COALESCE((SELECT COUNT(*) FROM fma.fuel_issues WHERE status = 'menunggu_l2'), 0),
    'gagal_accurate', COALESCE((SELECT COUNT(*) FROM fma.fuel_issues WHERE status = 'disetujui' AND sync_status = 'failed'), 0),
    'keluar_periode', COALESCE((
      SELECT SUM(liter) FROM fma.fuel_issues
      WHERE status NOT IN ('ditolak', 'dibatalkan')
        AND (filled_at AT TIME ZONE 'Asia/Jakarta')::date >= v_today - (v_days - 1)
    ), 0),
    'warehouses', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', w.id,
        'code', w.code,
        'name', w.name,
        'kind', w.kind,
        'capacity', w.capacity,
        'stock', fma.warehouse_current_stock(w.id),
        'accurate_stock_snapshot', w.accurate_stock_snapshot,
        'accurate_stock_at', w.accurate_stock_at
      ) ORDER BY w.code)
      FROM fma.warehouses w
      WHERE w.is_active = true
    ), '[]'::jsonb)
  ) INTO v_res;

  RETURN v_res;
END;
$$;

-- 9. Ringkasan Monitor BBM (aturan < 4 isian dalam 7 hari = belum cukup data)
CREATE OR REPLACE FUNCTION fma.monitor_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_res jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT fma.is_active_user() THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  WITH last_7d AS (
    SELECT *
    FROM fma.fuel_issues
    WHERE status NOT IN ('ditolak', 'dibatalkan')
      AND filled_at >= now() - interval '7 days'
  ),
  unit_agg AS (
    SELECT
      u.id,
      u.code,
      u.kind,
      u.display_group,
      u.tank_capacity,
      u.min_lph,
      u.max_lph,
      COUNT(l.id)::integer AS fills_7d,
      COALESCE(SUM(l.liter), 0) AS total_liter_7d,
      ROUND(AVG(l.l_per_jam) FILTER (WHERE l.l_per_jam IS NOT NULL AND l.l_per_jam > 0), 1) AS avg_lph,
      MAX(l.filled_at) AS last_filled_at
    FROM fma.units u
    LEFT JOIN last_7d l ON l.unit_id = u.id
    WHERE u.is_active = true
    GROUP BY u.id
  )
  SELECT jsonb_build_object(
    'warehouses', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', w.id,
        'code', w.code,
        'name', w.name,
        'capacity', w.capacity,
        'stock', fma.warehouse_current_stock(w.id)
      ) ORDER BY w.code)
      FROM fma.warehouses w WHERE w.is_active = true
    ), '[]'::jsonb),
    'units', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ua.id,
        'code', ua.code,
        'kind', ua.kind,
        'display_group', ua.display_group,
        'fills_7d', ua.fills_7d,
        'has_enough_data', (ua.fills_7d >= 4),
        'total_liter_7d', ua.total_liter_7d,
        'avg_lph', ua.avg_lph,
        'is_lph_abnormal', (ua.avg_lph IS NOT NULL AND (ua.avg_lph < ua.min_lph OR ua.avg_lph > ua.max_lph)),
        'last_filled_at', ua.last_filled_at
      ) ORDER BY ua.code)
      FROM unit_agg ua
    ), '[]'::jsonb)
  ) INTO v_res;

  RETURN v_res;
END;
$$;

-- 10. Preset liter cepat (persentil 20/50/80 dibulatkan ke 10 L atau 5 L untuk SUPPORT)
CREATE OR REPLACE FUNCTION fma.liter_presets(p_unit_id uuid)
RETURNS integer[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_group text;
  v_step integer;
  v_count integer;
  v_p20 numeric;
  v_p50 numeric;
  v_p80 numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT fma.is_active_user() THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  SELECT display_group INTO v_group FROM fma.units WHERE id = p_unit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unit tidak ditemukan.';
  END IF;

  v_step := CASE WHEN v_group = 'SUPPORT' THEN 5 ELSE 10 END;

  SELECT COUNT(*) INTO v_count
  FROM fma.fuel_issues
  WHERE unit_id = p_unit_id
    AND status NOT IN ('ditolak', 'dibatalkan');

  IF v_count < 5 THEN
    RETURN CASE v_group
      WHEN 'EXCA' THEN ARRAY[120, 180, 240]
      WHEN 'DOZER' THEN ARRAY[100, 150, 200]
      WHEN 'DT' THEN ARRAY[100, 150, 200]
      ELSE ARRAY[40, 60, 80]
    END;
  END IF;

  SELECT
    percentile_cont(0.2) WITHIN GROUP (ORDER BY liter),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY liter),
    percentile_cont(0.8) WITHIN GROUP (ORDER BY liter)
  INTO v_p20, v_p50, v_p80
  FROM fma.fuel_issues
  WHERE unit_id = p_unit_id
    AND status NOT IN ('ditolak', 'dibatalkan');

  RETURN ARRAY[
    GREATEST(v_step, (round(v_p20 / v_step) * v_step)::integer),
    GREATEST(v_step, (round(v_p50 / v_step) * v_step)::integer),
    GREATEST(v_step, (round(v_p80 / v_step) * v_step)::integer)
  ];
END;
$$;


-- ============================================================================
-- BAGIAN B: 9 RPC WORKER (EKSKLUSIF service_role)
-- ============================================================================

-- 1. Klaim maksimal 8 antrean IA dengan FOR UPDATE SKIP LOCKED
CREATE OR REPLACE FUNCTION fma.worker_claim_issues(p_limit integer DEFAULT 8)
RETURNS TABLE (
  id uuid,
  code text,
  unit_id uuid,
  unit_code text,
  accurate_dept text,
  warehouse_id uuid,
  warehouse_code text,
  accurate_warehouse text,
  liter numeric,
  hm integer,
  filled_at timestamptz,
  notes text,
  retry_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_sync_enabled boolean := false;
  v_lim integer := LEAST(GREATEST(COALESCE(p_limit, 8), 1), 8);
BEGIN
  SELECT s.sync_enabled INTO v_sync_enabled FROM fma.app_settings s WHERE s.id = 1;
  IF NOT COALESCE(v_sync_enabled, false) THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH claimed AS (
    SELECT fi.id
    FROM fma.fuel_issues fi
    WHERE fi.status = 'disetujui'
      AND fi.sync_status IN ('pending', 'failed')
      AND (fi.next_retry_at IS NULL OR fi.next_retry_at <= now())
    ORDER BY fi.l2_approved_at ASC NULLS LAST, fi.created_at ASC
    LIMIT v_lim
    FOR UPDATE SKIP LOCKED
  ),
  upd AS (
    UPDATE fma.fuel_issues fi
    SET sync_status = 'sending',
        claimed_at = now()
    FROM claimed c
    WHERE fi.id = c.id
    RETURNING fi.*
  )
  SELECT
    upd.id,
    upd.code,
    upd.unit_id,
    u.code AS unit_code,
    u.accurate_dept,
    upd.warehouse_id,
    w.code AS warehouse_code,
    w.accurate_warehouse,
    upd.liter,
    upd.hm,
    upd.filled_at,
    upd.notes,
    upd.retry_count
  FROM upd
  JOIN fma.units u ON u.id = upd.unit_id
  JOIN fma.warehouses w ON w.id = upd.warehouse_id;
END;
$$;

-- 2. Selesaikan klaim sync IA (sukses -> synced; gagal -> failed + jadwal retry)
CREATE OR REPLACE FUNCTION fma.worker_complete_issue(
  p_issue_id uuid,
  p_ok boolean,
  p_accurate_ia_no text DEFAULT NULL,
  p_accurate_ia_id text DEFAULT NULL,
  p_error text DEFAULT NULL,
  p_next_retry_at timestamptz DEFAULT NULL,
  p_increment_retry boolean DEFAULT true
)
RETURNS fma.fuel_issues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_updated fma.fuel_issues%ROWTYPE;
BEGIN
  IF p_ok THEN
    UPDATE fma.fuel_issues
    SET sync_status = 'synced',
        accurate_ia_no = NULLIF(btrim(COALESCE(p_accurate_ia_no, '')), ''),
        accurate_ia_id = NULLIF(btrim(COALESCE(p_accurate_ia_id, '')), ''),
        accurate_synced_at = COALESCE(accurate_synced_at, now()),
        sync_error = NULL,
        next_retry_at = NULL
    WHERE id = p_issue_id
    RETURNING * INTO v_updated;

    INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, after_data)
    VALUES (
      v_updated.id,
      NULL,
      'sync_ok',
      jsonb_build_object('accurate_ia_no', v_updated.accurate_ia_no, 'accurate_ia_id', v_updated.accurate_ia_id)
    );
  ELSE
    UPDATE fma.fuel_issues
    SET sync_status = 'failed',
        sync_error = COALESCE(NULLIF(btrim(COALESCE(p_error, '')), ''), 'Gagal kirim ke Accurate'),
        retry_count = CASE WHEN p_increment_retry THEN retry_count + 1 ELSE retry_count END,
        next_retry_at = p_next_retry_at
    WHERE id = p_issue_id
    RETURNING * INTO v_updated;

    INSERT INTO fma.fuel_issue_events (issue_id, actor_id, action, reason)
    VALUES (v_updated.id, NULL, 'sync_fail', v_updated.sync_error);
  END IF;

  RETURN v_updated;
END;
$$;

-- 3. Upsert baris Receive Item dari Accurate
CREATE OR REPLACE FUNCTION fma.worker_upsert_receipts(p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_item jsonb;
  v_wh_id uuid;
  v_count integer := 0;
BEGIN
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RETURN 0;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    SELECT id INTO v_wh_id
    FROM fma.warehouses
    WHERE lower(accurate_warehouse) = lower(COALESCE(v_item->>'warehouse_name', ''))
    LIMIT 1;

    INSERT INTO fma.fuel_receipts (
      ri_id, ri_no, line_no, trans_date, warehouse_id, warehouse_name,
      item_no, qty_liter, status, last_update, raw_payload
    )
    VALUES (
      v_item->>'ri_id',
      v_item->>'ri_no',
      COALESCE((v_item->>'line_no')::integer, 1),
      (v_item->>'trans_date')::date,
      v_wh_id,
      COALESCE(v_item->>'warehouse_name', ''),
      COALESCE(v_item->>'item_no', ''),
      COALESCE((v_item->>'qty_liter')::numeric, 0),
      COALESCE(v_item->>'status', 'APPROVED'),
      NULLIF(v_item->>'last_update', '')::timestamptz,
      v_item->'raw_payload'
    )
    ON CONFLICT (ri_id, line_no) DO UPDATE SET
      ri_no = EXCLUDED.ri_no,
      trans_date = EXCLUDED.trans_date,
      warehouse_id = COALESCE(EXCLUDED.warehouse_id, fma.fuel_receipts.warehouse_id),
      warehouse_name = EXCLUDED.warehouse_name,
      item_no = EXCLUDED.item_no,
      qty_liter = EXCLUDED.qty_liter,
      status = EXCLUDED.status,
      last_update = EXCLUDED.last_update,
      raw_payload = EXCLUDED.raw_payload,
      updated_at = now();

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 4. Rekonsiliasi RI 35 hari (hapus yang sudah tidak ada di Accurate)
CREATE OR REPLACE FUNCTION fma.worker_prune_receipts(p_keep_ri_ids text[], p_since_date date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM fma.fuel_receipts
  WHERE trans_date >= p_since_date
    AND NOT (ri_id = ANY(COALESCE(p_keep_ri_ids, ARRAY[]::text[])));

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

-- 5. Simpan snapshot stok Accurate per gudang
CREATE OR REPLACE FUNCTION fma.worker_set_accurate_stock(p_warehouse_name text, p_stock numeric)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_updated integer := 0;
BEGIN
  UPDATE fma.warehouses
  SET accurate_stock_snapshot = p_stock,
      accurate_stock_at = now(),
      updated_at = now()
  WHERE lower(accurate_warehouse) = lower(p_warehouse_name);

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

-- 6. Simpan cache referensi Accurate (departemen / gudang)
CREATE OR REPLACE FUNCTION fma.worker_save_refs(p_ref_type text, p_items jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_item jsonb;
  v_count integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RETURN 0;
  END IF;

  DELETE FROM fma.accurate_refs WHERE ref_type = p_ref_type;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO fma.accurate_refs (ref_type, ref_name, ref_code, raw_payload, synced_at)
    VALUES (
      p_ref_type,
      v_item->>'name',
      v_item->>'code',
      v_item,
      now()
    )
    ON CONFLICT (ref_type, ref_name) DO UPDATE SET
      ref_code = EXCLUDED.ref_code,
      raw_payload = EXCLUDED.raw_payload,
      synced_at = now();

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 7. Ambil konteks Worker (app_settings, warehouses, sync_state)
CREATE OR REPLACE FUNCTION fma.worker_context()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
  SELECT jsonb_build_object(
    'settings', (SELECT to_jsonb(s) FROM fma.app_settings s WHERE s.id = 1),
    'warehouses', COALESCE((
      SELECT jsonb_agg(to_jsonb(w) ORDER BY w.code)
      FROM fma.warehouses w
      WHERE w.is_active = true
    ), '[]'::jsonb),
    'sync_state', COALESCE((
      SELECT jsonb_object_agg(ss.job_name, to_jsonb(ss))
      FROM fma.sync_state ss
    ), '{}'::jsonb)
  );
$$;

-- 8. Simpan posisi cursor & status job Worker
CREATE OR REPLACE FUNCTION fma.worker_set_state(
  p_job_name text,
  p_cursor text DEFAULT NULL,
  p_meta jsonb DEFAULT '{}'::jsonb,
  p_ok boolean DEFAULT true
)
RETURNS fma.sync_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_row fma.sync_state%ROWTYPE;
BEGIN
  INSERT INTO fma.sync_state (job_name, cursor, meta, last_run_at, last_ok_at, updated_at)
  VALUES (
    p_job_name,
    p_cursor,
    COALESCE(p_meta, '{}'::jsonb),
    now(),
    CASE WHEN p_ok THEN now() ELSE NULL END,
    now()
  )
  ON CONFLICT (job_name) DO UPDATE SET
    cursor = COALESCE(EXCLUDED.cursor, fma.sync_state.cursor),
    meta = COALESCE(EXCLUDED.meta, fma.sync_state.meta),
    last_run_at = now(),
    last_ok_at = CASE WHEN p_ok THEN now() ELSE fma.sync_state.last_ok_at END,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- 9. Tulis log Worker & bersihkan log lama (> 90 hari)
CREATE OR REPLACE FUNCTION fma.worker_log(
  p_job_name text,
  p_level text,
  p_message text,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_actor_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO fma.sync_log (job_name, level, message, details, actor_id)
  VALUES (p_job_name, p_level, p_message, COALESCE(p_details, '{}'::jsonb), p_actor_id)
  RETURNING id INTO v_id;

  IF p_job_name = 'reconcile_daily' THEN
    DELETE FROM fma.sync_log WHERE created_at < now() - interval '90 days';
  END IF;

  RETURN v_id;
END;
$$;


-- ============================================================================
-- HAK AKSES RPC (KEAMANAN KETAT)
-- ============================================================================

-- RPC Aplikasi: authenticated + service_role
GRANT EXECUTE ON FUNCTION
  fma.submit_fuel_issue(uuid, uuid, uuid, numeric, integer, timestamptz, text, text),
  fma.approve_fuel_issue(uuid, numeric, integer, uuid, text, text),
  fma.approve_fuel_issues(uuid[]),
  fma.reject_fuel_issue(uuid, text),
  fma.cancel_fuel_issue(uuid, text),
  fma.retry_fuel_sync(uuid),
  fma.mark_fuel_synced(uuid, text, text),
  fma.dash_overview(integer),
  fma.monitor_overview(),
  fma.liter_presets(uuid),
  fma.warehouse_current_stock(uuid),
  fma.evaluate_issue_metrics(uuid, uuid, numeric, integer, timestamptz, uuid)
TO authenticated, service_role;

-- RPC Worker: EKSKLUSIF service_role (tolak public, anon, authenticated)
REVOKE ALL ON FUNCTION
  fma.worker_claim_issues(integer),
  fma.worker_complete_issue(uuid, boolean, text, text, text, timestamptz, boolean),
  fma.worker_upsert_receipts(jsonb),
  fma.worker_prune_receipts(text[], date),
  fma.worker_set_accurate_stock(text, numeric),
  fma.worker_save_refs(text, jsonb),
  fma.worker_context(),
  fma.worker_set_state(text, text, jsonb, boolean),
  fma.worker_log(text, text, text, jsonb, uuid)
FROM PUBLIC, authenticated;

GRANT EXECUTE ON FUNCTION
  fma.worker_claim_issues(integer),
  fma.worker_complete_issue(uuid, boolean, text, text, text, timestamptz, boolean),
  fma.worker_upsert_receipts(jsonb),
  fma.worker_prune_receipts(text[], date),
  fma.worker_set_accurate_stock(text, numeric),
  fma.worker_save_refs(text, jsonb),
  fma.worker_context(),
  fma.worker_set_state(text, text, jsonb, boolean),
  fma.worker_log(text, text, text, jsonb, uuid)
TO service_role;
