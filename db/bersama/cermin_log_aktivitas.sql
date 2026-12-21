-- Baca 100 aktivitas terbaru dari sheet AuditLogs tanpa mengirim seluruh riwayat.
-- Hanya skema rumah yang tercatat sebagai cermin dan service_role yang boleh memakai fungsi ini.
CREATE OR REPLACE FUNCTION public.cermin_log_aktivitas(p_skema text)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_audit_tercermin boolean;
  v_log json;
BEGIN
  IF p_skema IS NULL OR to_regclass(format('%I.cermin_header', p_skema)) IS NULL
     OR to_regclass(format('%I.audit_logs', p_skema)) IS NULL THEN
    RAISE EXCEPTION 'skema % bukan cermin AuditLogs', p_skema USING ERRCODE = '22023';
  END IF;

  EXECUTE format(
    'SELECT EXISTS (SELECT 1 FROM %I.cermin_header WHERE sheet = $1 AND tabel = $2)',
    p_skema
  ) INTO v_audit_tercermin USING 'AuditLogs', 'audit_logs';
  IF NOT v_audit_tercermin THEN
    RAISE EXCEPTION 'AuditLogs tidak tercatat pada cermin %', p_skema USING ERRCODE = '22023';
  END IF;

  EXECUTE format(
    'SELECT COALESCE(json_agg(json_build_object(''baris'', q.baris, ''data'', q.data) ORDER BY q.baris DESC), ''[]''::json)
       FROM (SELECT baris, data FROM %I.audit_logs ORDER BY baris DESC LIMIT 100) q',
    p_skema
  ) INTO v_log;

  RETURN COALESCE(v_log, '[]'::json);
END;
$$;

REVOKE ALL ON FUNCTION public.cermin_log_aktivitas(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cermin_log_aktivitas(text) TO service_role;
