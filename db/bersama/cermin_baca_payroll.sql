-- =============================================================================
-- Isi cermin untuk export payroll: hanya WO yang disahkan di sekitar periode yang diminta, beserta poin,
-- approval, dan rincian skornya. Satu fungsi untuk semua rumah (skema diberikan pemanggil, seperti cermin_baca).
--
-- Kenapa: export payroll memuat SELURUH riwayat (KMB TRA 21 Des 2026: 65 ribu baris poin, 40 ribu approval,
-- 21 ribu WO arsip) padahal yang dipakai satu periode. Worker kehabisan memori (exceededMemory), dan riwayatnya
-- bertambah tiap bulan.
--
-- Fungsi ini TIDAK menghitung apa pun. Kode GAS tetap yang menentukan periode, rate, dan rupiah; di sini barisnya
-- hanya dikurangi. Karena itu saringannya sengaja lebih LONGGAR daripada saringan GAS:
--   • p_dari..p_sampai adalah rentang longgar dari Worker (workers/bersama/gas-rumah.js rentangPayroll);
--   • tanggal WO diperiksa dengan urutan yang sama dengan GAS (disahkan L2, dikirim, dibuat), dan satu saja yang
--     masuk rentang sudah cukup;
--   • tanggal yang bentuknya tidak dikenal (bukan ISO) selalu ikut dimuat, supaya GAS yang memutuskan.
-- WorkOrders dan semua sheet config dimuat utuh. Nama sheet yang barisnya dikurangi ada di "sebagian": Worker tidak
-- pernah menyimpan tulisan ke sheet itu.
--
-- Aman dijalankan ulang. Hanya service_role yang boleh memanggil.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.cermin_baca_payroll(p_skema text, p_hanya text[], p_dari date, p_sampai date)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_meta    text;
  v_semua   text;
  v_versi   text;
  v_bagian  text[] := '{}';
  v_rows    text;
  v_tanggal text;
  v_wo_ids  text[];
  v_arsip   integer[];
  r         record;
BEGIN
  IF p_skema IS NULL OR to_regclass(format('%I.cermin_header', p_skema)) IS NULL THEN
    RAISE EXCEPTION 'skema % bukan cermin', p_skema USING ERRCODE = '22023';
  END IF;
  IF p_hanya IS NULL OR p_dari IS NULL OR p_sampai IS NULL OR p_dari > p_sampai THEN
    RAISE EXCEPTION 'p_hanya dan rentang tanggal wajib diisi' USING ERRCODE = '22023';
  END IF;

  EXECUTE format('SELECT coalesce(jsonb_object_agg(kunci, nilai), ''{}''::jsonb)::text FROM %I.cermin_meta', p_skema) INTO v_meta;
  EXECUTE format('SELECT coalesce(jsonb_agg(sheet ORDER BY sheet), ''[]''::jsonb)::text, coalesce(jsonb_object_agg(sheet, sinkron_at::text), ''{}''::jsonb)::text FROM %I.cermin_header', p_skema)
     INTO v_semua, v_versi;

  -- Baris arsip yang mungkin masuk periode (tanggal ISO dibandingkan sebagai teks YYYY-MM-DD).
  EXECUTE format($q$
    SELECT array_agg(a.baris) FROM %I.work_orders_archive a
     WHERE EXISTS (
       SELECT 1 FROM (VALUES (a.data ->> 'superintendent_approved_at'), (a.data ->> 'submitted_at'), (a.data ->> 'created_at')) t(x)
        WHERE coalesce(x, '') <> ''
          AND (x !~ '^\d{4}-\d{2}-\d{2}T' OR left(x, 10) BETWEEN $1 AND $2))
  $q$, p_skema) INTO v_arsip USING to_char(p_dari, 'YYYY-MM-DD'), to_char(p_sampai, 'YYYY-MM-DD');

  EXECUTE format($q$
    SELECT array_agg(id) FROM (
      SELECT data ->> 'id' AS id FROM %1$I.work_orders
      UNION
      SELECT data ->> 'id' FROM %1$I.work_orders_archive WHERE baris = ANY ($1)
    ) u WHERE id IS NOT NULL
  $q$, p_skema) INTO v_wo_ids USING coalesce(v_arsip, '{}'::integer[]);

  FOR r IN EXECUTE format('SELECT sheet, tabel, headers, tipe, sinkron_at::text AS versi FROM %I.cermin_header WHERE sheet = ANY ($1) ORDER BY sheet', p_skema) USING p_hanya LOOP
    v_tanggal := (SELECT coalesce(jsonb_agg(coalesce(r.tipe ->> u.h, '') LIKE '%tanggal%' ORDER BY u.i), '[]'::jsonb)::text
                    FROM unnest(r.headers) WITH ORDINALITY AS u(h, i));
    IF r.sheet = 'WorkOrders_Archive' THEN
      EXECUTE format('SELECT ''['' || coalesce(string_agg(nilai::text, '','' ORDER BY baris), '''') || '']'' FROM %I.%I WHERE baris = ANY ($1)', p_skema, r.tabel)
         INTO v_rows USING coalesce(v_arsip, '{}'::integer[]);
    ELSIF r.sheet IN ('MechanicPoints', 'Approvals', 'ScoringSnapshots', 'WorkOrderTeam') THEN
      EXECUTE format('SELECT ''['' || coalesce(string_agg(nilai::text, '','' ORDER BY baris), '''') || '']'' FROM %I.%I WHERE data ->> ''wo_id'' = ANY ($1)', p_skema, r.tabel)
         INTO v_rows USING coalesce(v_wo_ids, '{}'::text[]);
    ELSE
      EXECUTE format('SELECT ''['' || coalesce(string_agg(nilai::text, '','' ORDER BY baris), '''') || '']'' FROM %I.%I', p_skema, r.tabel)
         INTO v_rows;
    END IF;
    v_bagian := v_bagian || (to_jsonb(r.sheet)::text || ':{"headers":' || to_jsonb(r.headers)::text
      || ',"tanggal":' || v_tanggal || ',"rows":' || v_rows || ',"sinkron_at":' || to_jsonb(r.versi)::text || '}');
  END LOOP;

  RETURN ('{"meta":' || v_meta || ',"semua_sheet":' || v_semua || ',"versi_sheet":' || v_versi
    || ',"sebagian":["WorkOrders_Archive","MechanicPoints","Approvals","ScoringSnapshots","WorkOrderTeam"]'
    || ',"sheets":{' || array_to_string(v_bagian, ',') || '}}')::json;
END;
$$;

REVOKE ALL ON FUNCTION public.cermin_baca_payroll(text, text[], date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cermin_baca_payroll(text, text[], date, date) TO service_role;
