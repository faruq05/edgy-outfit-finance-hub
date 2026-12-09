ALTER TABLE public.shareholders
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS joined_on date,
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.shareholders.share_pct IS 'Derived from the share ledger once shares are issued; kept in sync by record_share_transaction/reverse_share_transaction.';

-- Manual assets and liabilities that are not derived from other records
CREATE TABLE public.valuation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('asset','liability')),
  category text NOT NULL,
  description text NOT NULL,
  amount numeric NOT NULL,
  currency text NOT NULL DEFAULT 'BDT',
  effective_date date NOT NULL DEFAULT current_date,
  valuation_basis text NOT NULL DEFAULT 'Book value',
  reference text,
  note text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','void')),
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.valuation_items TO authenticated;
GRANT ALL ON public.valuation_items TO service_role;
ALTER TABLE public.valuation_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team select" ON public.valuation_items FOR SELECT TO authenticated
  USING ((SELECT public.is_member((SELECT auth.uid()))));
CREATE POLICY "admin insert" ON public.valuation_items FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "admin update" ON public.valuation_items FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.stamp_valuation_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END $$;
CREATE TRIGGER valuation_items_stamp BEFORE UPDATE ON public.valuation_items
  FOR EACH ROW EXECUTE FUNCTION public.stamp_valuation_item();

-- Share ledger
CREATE TABLE public.share_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tx_date date NOT NULL,
  tx_type text NOT NULL CHECK (tx_type IN ('opening','issuance','transfer','reversal')),
  from_shareholder_id uuid REFERENCES public.shareholders(id) ON DELETE RESTRICT,
  to_shareholder_id uuid REFERENCES public.shareholders(id) ON DELETE RESTRICT,
  shares numeric(20,4) NOT NULL CHECK (shares > 0),
  price_per_share numeric,
  amount numeric,
  currency text NOT NULL DEFAULT 'BDT',
  wallet text,
  investment_type text,
  pre_money_valuation numeric,
  capital_log_id uuid,
  reference text,
  note text,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','reversed')),
  reverses_id uuid REFERENCES public.share_transactions(id),
  reversed_by uuid,
  reversed_at timestamptz,
  request_id uuid UNIQUE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.share_transactions TO authenticated;
GRANT ALL ON public.share_transactions TO service_role;
ALTER TABLE public.share_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team select" ON public.share_transactions FOR SELECT TO authenticated
  USING ((SELECT public.is_member((SELECT auth.uid()))));

-- Valuation history
CREATE TABLE public.valuation_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_at timestamptz NOT NULL DEFAULT now(),
  method text NOT NULL DEFAULT 'asset_based',
  currency text NOT NULL DEFAULT 'BDT',
  total_assets numeric NOT NULL,
  total_liabilities numeric NOT NULL,
  net_valuation numeric NOT NULL,
  total_shares numeric NOT NULL,
  value_per_share numeric,
  breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,
  ownership jsonb NOT NULL DEFAULT '[]'::jsonb,
  source text NOT NULL,
  source_ref uuid,
  note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.valuation_snapshots TO authenticated;
GRANT ALL ON public.valuation_snapshots TO service_role;
ALTER TABLE public.valuation_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team select" ON public.valuation_snapshots FOR SELECT TO authenticated
  USING ((SELECT public.is_member((SELECT auth.uid()))));

-- Internal helpers
CREATE OR REPLACE FUNCTION public.share_balance(_sid uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(SUM(CASE WHEN to_shareholder_id = _sid THEN shares ELSE 0 END), 0)
       - COALESCE(SUM(CASE WHEN from_shareholder_id = _sid THEN shares ELSE 0 END), 0)
  FROM public.share_transactions
  WHERE status = 'confirmed' AND tx_type <> 'reversal'
$$;
REVOKE EXECUTE ON FUNCTION public.share_balance(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_share_pct() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _total numeric;
BEGIN
  SELECT COALESCE(SUM(shares), 0) INTO _total FROM public.share_transactions
   WHERE status = 'confirmed' AND tx_type IN ('opening','issuance');
  IF _total > 0 THEN
    UPDATE public.shareholders s SET share_pct = round(public.share_balance(s.id) / _total * 100, 6);
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_share_pct() FROM PUBLIC, anon, authenticated;

-- Record an opening balance, a new-share issuance, or a transfer: all or nothing
CREATE OR REPLACE FUNCTION public.record_share_transaction(_p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _type text := _p->>'tx_type';
  _date date := COALESCE(NULLIF(_p->>'tx_date','')::date, current_date);
  _shares numeric := round(NULLIF(_p->>'shares','')::numeric, 4);
  _price numeric := NULLIF(_p->>'price_per_share','')::numeric;
  _amount numeric := round(NULLIF(_p->>'amount','')::numeric, 2);
  _wallet text := NULLIF(btrim(COALESCE(_p->>'wallet','')), '');
  _req uuid := NULLIF(_p->>'request_id','')::uuid;
  _to uuid := NULLIF(_p->>'to_shareholder_id','')::uuid;
  _from uuid := NULLIF(_p->>'from_shareholder_id','')::uuid;
  _new_name text := NULLIF(btrim(COALESCE(_p->>'new_name','')), '');
  _to_name text;
  _total numeric;
  _cap uuid;
  _id uuid;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin') THEN
    RAISE EXCEPTION 'Only administrators can record share transactions.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('edgy_share_ledger'));
  IF _req IS NOT NULL THEN
    SELECT id INTO _id FROM public.share_transactions WHERE request_id = _req;
    IF _id IS NOT NULL THEN RETURN _id; END IF;
  END IF;
  IF _type IS NULL OR _type NOT IN ('opening','issuance','transfer') THEN
    RAISE EXCEPTION 'Unknown share transaction type.';
  END IF;
  IF _shares IS NULL OR _shares <= 0 THEN RAISE EXCEPTION 'The number of shares must be greater than zero.'; END IF;
  IF _date > current_date + 1 THEN RAISE EXCEPTION 'The transaction date cannot be in the future.'; END IF;

  SELECT COALESCE(SUM(shares), 0) INTO _total FROM public.share_transactions
   WHERE status = 'confirmed' AND tx_type IN ('opening','issuance');

  IF _type = 'opening' THEN
    IF EXISTS (SELECT 1 FROM public.share_transactions WHERE status = 'confirmed' AND tx_type IN ('issuance','transfer')) THEN
      RAISE EXCEPTION 'Opening shares can only be set before any issuance or transfer is recorded.';
    END IF;
    _price := NULL; _amount := NULL; _wallet := NULL; _from := NULL;
  ELSIF _type = 'issuance' THEN
    IF _total <= 0 THEN RAISE EXCEPTION 'Set up the opening share structure before issuing new shares.'; END IF;
    IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'The investment amount must be greater than zero.'; END IF;
    IF _price IS NULL OR _price <= 0 THEN RAISE EXCEPTION 'The issue price must be greater than zero.'; END IF;
    IF abs(_shares * _price - _amount) > greatest(0.01, _price * 0.0001) THEN
      RAISE EXCEPTION 'Shares × issue price does not match the investment amount.';
    END IF;
    IF _wallet IS NULL OR NOT EXISTS (SELECT 1 FROM public.wallets WHERE name = _wallet) THEN
      RAISE EXCEPTION 'Choose the wallet that received the money.';
    END IF;
    _from := NULL;
  ELSE
    IF _from IS NULL THEN RAISE EXCEPTION 'Choose the selling shareholder.'; END IF;
    IF _price IS NOT NULL AND _price < 0 THEN RAISE EXCEPTION 'The agreed price cannot be negative.'; END IF;
    IF public.share_balance(_from) < _shares THEN
      RAISE EXCEPTION 'The seller does not own enough shares for this transfer.';
    END IF;
    _amount := CASE WHEN _price IS NULL THEN NULL ELSE round(_shares * _price, 2) END;
    _wallet := NULL;
  END IF;

  IF _to IS NULL THEN
    IF _new_name IS NULL THEN RAISE EXCEPTION 'Choose a shareholder or enter the new investor''s name.'; END IF;
    IF EXISTS (SELECT 1 FROM public.shareholders WHERE lower(name) = lower(_new_name)) THEN
      RAISE EXCEPTION 'A shareholder named "%" already exists. Select them from the list instead.', _new_name;
    END IF;
    INSERT INTO public.shareholders (name, initial_investment, share_pct, phone, email, joined_on, active)
    VALUES (_new_name, 0, 0, NULLIF(btrim(COALESCE(_p->>'new_phone','')), ''), NULLIF(btrim(COALESCE(_p->>'new_email','')), ''), _date, true)
    RETURNING id INTO _to;
  END IF;
  SELECT name INTO _to_name FROM public.shareholders WHERE id = _to;
  IF _to_name IS NULL THEN RAISE EXCEPTION 'The receiving shareholder was not found.'; END IF;
  IF _from IS NOT NULL AND _from = _to THEN RAISE EXCEPTION 'Seller and buyer must be different.'; END IF;

  IF _type = 'issuance' THEN
    INSERT INTO public.capital_log (entry_date, shareholder, entry_type, amount, wallet, note)
    VALUES (_date, _to_name, 'Investment', _amount, _wallet, 'New shares issued: ' || _shares::text || ' @ ' || _price::text)
    RETURNING id INTO _cap;
  END IF;

  INSERT INTO public.share_transactions (tx_date, tx_type, from_shareholder_id, to_shareholder_id, shares, price_per_share,
    amount, wallet, investment_type, pre_money_valuation, capital_log_id, reference, note, request_id, created_by)
  VALUES (_date, _type, _from, _to, _shares, _price, _amount, _wallet, NULLIF(_p->>'investment_type',''),
    NULLIF(_p->>'pre_money_valuation','')::numeric, _cap, NULLIF(_p->>'reference',''), NULLIF(_p->>'note',''), _req, _uid)
  RETURNING id INTO _id;

  PERFORM public.sync_share_pct();
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_share_transaction(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_share_transaction(jsonb) TO authenticated, service_role;

-- Reverse a finalized share transaction with an adjustment record instead of deleting it
CREATE OR REPLACE FUNCTION public.reverse_share_transaction(_id uuid, _reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _t public.share_transactions%ROWTYPE;
  _rev uuid;
  _name text;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin') THEN
    RAISE EXCEPTION 'Only administrators can reverse share transactions.';
  END IF;
  IF _reason IS NULL OR length(btrim(_reason)) < 3 THEN RAISE EXCEPTION 'Enter a reason for the reversal.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('edgy_share_ledger'));
  SELECT * INTO _t FROM public.share_transactions WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction not found.'; END IF;
  IF _t.tx_type = 'reversal' OR _t.status <> 'confirmed' THEN RAISE EXCEPTION 'This transaction cannot be reversed.'; END IF;
  IF public.share_balance(_t.to_shareholder_id) < _t.shares THEN
    RAISE EXCEPTION 'These shares have since moved on; reverse the later transactions first.';
  END IF;
  UPDATE public.share_transactions SET status = 'reversed', reversed_by = _uid, reversed_at = now() WHERE id = _id;
  INSERT INTO public.share_transactions (tx_date, tx_type, from_shareholder_id, to_shareholder_id, shares, price_per_share,
    amount, wallet, reverses_id, note, created_by)
  VALUES (current_date, 'reversal', _t.to_shareholder_id, _t.from_shareholder_id, _t.shares, _t.price_per_share,
    _t.amount, _t.wallet, _id, btrim(_reason), _uid)
  RETURNING id INTO _rev;
  IF _t.capital_log_id IS NOT NULL THEN
    SELECT name INTO _name FROM public.shareholders WHERE id = _t.to_shareholder_id;
    INSERT INTO public.capital_log (entry_date, shareholder, entry_type, amount, wallet, note)
    VALUES (current_date, _name, 'Withdrawal', _t.amount, _t.wallet, 'Reversal of share issuance: ' || btrim(_reason));
  END IF;
  PERFORM public.sync_share_pct();
  RETURN _rev;
END $$;
REVOKE EXECUTE ON FUNCTION public.reverse_share_transaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_share_transaction(uuid, text) TO authenticated, service_role;