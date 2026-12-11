CREATE OR REPLACE FUNCTION public.sync_share_pct() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _total numeric;
BEGIN
  SELECT COALESCE(SUM(shares), 0) INTO _total FROM public.share_transactions
   WHERE status = 'confirmed' AND tx_type IN ('opening','issuance');
  IF _total > 0 THEN
    UPDATE public.shareholders s SET share_pct = round(public.share_balance(s.id) / _total * 100, 6) WHERE s.id IS NOT NULL;
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_share_pct() FROM PUBLIC, anon, authenticated;