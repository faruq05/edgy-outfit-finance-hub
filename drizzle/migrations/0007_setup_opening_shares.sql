CREATE OR REPLACE FUNCTION public.setup_opening_shares(_rows jsonb, _date date) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _r jsonb;
  _n integer := 0;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin') THEN
    RAISE EXCEPTION 'Only administrators can set up the share structure.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('edgy_share_ledger'));
  IF EXISTS (SELECT 1 FROM public.share_transactions WHERE status = 'confirmed' AND tx_type IN ('opening','issuance')) THEN
    RAISE EXCEPTION 'The share structure is already set up.';
  END IF;
  IF _rows IS NULL OR jsonb_typeof(_rows) <> 'array' THEN RAISE EXCEPTION 'Enter the opening shares.'; END IF;
  FOR _r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    IF COALESCE(NULLIF(_r->>'shares','')::numeric, 0) > 0 THEN
      PERFORM public.record_share_transaction(jsonb_build_object(
        'tx_type', 'opening', 'tx_date', _date, 'to_shareholder_id', _r->>'shareholder_id',
        'shares', _r->>'shares', 'note', 'Opening share structure'));
      _n := _n + 1;
    END IF;
  END LOOP;
  IF _n = 0 THEN RAISE EXCEPTION 'Enter at least one shareholder''s opening shares.'; END IF;
  RETURN _n;
END $$;
REVOKE EXECUTE ON FUNCTION public.setup_opening_shares(jsonb, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.setup_opening_shares(jsonb, date) TO authenticated, service_role;