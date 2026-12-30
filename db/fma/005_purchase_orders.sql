-- ============================================================================
-- LMA (Logistic Management App) — Migrasi 005: Purchase Order Solar & Receive
-- Terisolasi penuh di schema `fma`. Aman dijalankan ulang (idempoten).
-- ============================================================================

-- 1. Perluas ref_type pada fma.accurate_refs agar bisa menyimpan daftar Vendor/Supplier
ALTER TABLE fma.accurate_refs
  DROP CONSTRAINT IF EXISTS accurate_refs_ref_type_check;

ALTER TABLE fma.accurate_refs
  ADD CONSTRAINT accurate_refs_ref_type_check
  CHECK (ref_type IN ('department', 'warehouse', 'vendor'));

-- 2. Sequence nomor dokumen PO & RI yang dibuat dari aplikasi LMA
CREATE SEQUENCE IF NOT EXISTS fma.po_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS fma.ri_number_seq START 1;

-- 3. Cache & pencatatan Purchase Order (KHUSUS barang solar)
CREATE TABLE IF NOT EXISTS fma.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accurate_po_id text UNIQUE,
  po_number text UNIQUE NOT NULL,
  trans_date date NOT NULL,
  vendor_no text NOT NULL DEFAULT '',
  vendor_name text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  item_no text NOT NULL DEFAULT '100001',
  qty_ordered numeric NOT NULL DEFAULT 0 CHECK (qty_ordered >= 0),
  qty_received numeric NOT NULL DEFAULT 0 CHECK (qty_received >= 0),
  unit_price numeric,
  total_amount numeric,
  status text NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'PARTIAL', 'PROCESSED', 'CANCELLED')),
  status_name text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'accurate' CHECK (source IN ('accurate', 'lma')),
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES fma.profiles(id),
  last_received_at timestamptz,
  last_received_by uuid REFERENCES fma.profiles(id),
  last_ri_no text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fma_purchase_orders_trans_date
  ON fma.purchase_orders (trans_date DESC, po_number DESC);

CREATE INDEX IF NOT EXISTS idx_fma_purchase_orders_status
  ON fma.purchase_orders (status);

-- 4. RLS: hanya pengawas_fuel & admin yang boleh membaca daftar PO Solar
ALTER TABLE fma.purchase_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS purchase_orders_select_supervisor ON fma.purchase_orders;
CREATE POLICY purchase_orders_select_supervisor
  ON fma.purchase_orders
  FOR SELECT
  USING (fma.current_role() IN ('pengawas_fuel', 'admin'));

-- 5. RPC sequence & upsert worker
CREATE OR REPLACE FUNCTION fma.next_lma_po_seq()
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = fma, public
AS $$
  SELECT nextval('fma.po_number_seq');
$$;

CREATE OR REPLACE FUNCTION fma.next_lma_ri_seq()
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = fma, public
AS $$
  SELECT nextval('fma.ri_number_seq');
$$;

CREATE OR REPLACE FUNCTION fma.worker_upsert_purchase_orders(p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = fma, public
AS $$
DECLARE
  v_row jsonb;
  v_count integer := 0;
BEGIN
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RETURN 0;
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    INSERT INTO fma.purchase_orders (
      accurate_po_id,
      po_number,
      trans_date,
      vendor_no,
      vendor_name,
      description,
      item_no,
      qty_ordered,
      qty_received,
      unit_price,
      total_amount,
      status,
      status_name,
      source,
      raw_payload,
      updated_at
    ) VALUES (
      NULLIF(COALESCE(v_row->>'accurate_po_id', ''), ''),
      COALESCE(v_row->>'po_number', ''),
      COALESCE(NULLIF(v_row->>'trans_date', '')::date, CURRENT_DATE),
      COALESCE(v_row->>'vendor_no', ''),
      COALESCE(v_row->>'vendor_name', ''),
      COALESCE(v_row->>'description', ''),
      COALESCE(NULLIF(v_row->>'item_no', ''), '100001'),
      COALESCE((v_row->>'qty_ordered')::numeric, 0),
      COALESCE((v_row->>'qty_received')::numeric, 0),
      NULLIF(COALESCE(v_row->>'unit_price', ''), '')::numeric,
      NULLIF(COALESCE(v_row->>'total_amount', ''), '')::numeric,
      COALESCE(NULLIF(v_row->>'status', ''), 'WAITING'),
      COALESCE(v_row->>'status_name', ''),
      CASE WHEN v_row->>'source' = 'lma' THEN 'lma' ELSE 'accurate' END,
      COALESCE(v_row->'raw_payload', '{}'::jsonb),
      now()
    )
    ON CONFLICT (po_number) DO UPDATE SET
      accurate_po_id = COALESCE(EXCLUDED.accurate_po_id, fma.purchase_orders.accurate_po_id),
      trans_date = EXCLUDED.trans_date,
      vendor_no = CASE WHEN EXCLUDED.vendor_no <> '' THEN EXCLUDED.vendor_no ELSE fma.purchase_orders.vendor_no END,
      vendor_name = CASE WHEN EXCLUDED.vendor_name <> '' THEN EXCLUDED.vendor_name ELSE fma.purchase_orders.vendor_name END,
      description = EXCLUDED.description,
      item_no = EXCLUDED.item_no,
      qty_ordered = EXCLUDED.qty_ordered,
      qty_received = GREATEST(fma.purchase_orders.qty_received, EXCLUDED.qty_received),
      unit_price = COALESCE(EXCLUDED.unit_price, fma.purchase_orders.unit_price),
      total_amount = COALESCE(EXCLUDED.total_amount, fma.purchase_orders.total_amount),
      status = EXCLUDED.status,
      status_name = EXCLUDED.status_name,
      raw_payload = COALESCE(fma.purchase_orders.raw_payload, '{}'::jsonb) || COALESCE(EXCLUDED.raw_payload, '{}'::jsonb),
      updated_at = now();

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

GRANT SELECT ON fma.purchase_orders TO authenticated;
GRANT ALL ON fma.purchase_orders TO service_role;
GRANT EXECUTE ON FUNCTION fma.next_lma_po_seq() TO service_role;
GRANT EXECUTE ON FUNCTION fma.next_lma_ri_seq() TO service_role;
GRANT EXECUTE ON FUNCTION fma.worker_upsert_purchase_orders(jsonb) TO service_role;
