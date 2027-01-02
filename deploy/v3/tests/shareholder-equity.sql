-- Shareholder and investment rules (Developer Implementation Guide v1.1): the worked examples and the controls.
-- Run on a COPY with part 16 applied and no business records (after v3-reset/15-reset.sql or a fresh install with
-- four partners at 25%). One transaction; always ends with an exception that carries the result, so nothing is kept.
create or replace function pg_temp.etest() returns text language plpgsql as $t$
declare
  log text := ''; s1 uuid; s2 uuid; w uuid; inv uuid; a uuid; b uuid; l uuid; newsh uuid; p jsonb; r public.investments;
  cash0 numeric; liab0 numeric; val0 numeric; cap0 numeric; n int; admin uuid;
begin
  select user_id into admin from public.user_roles where role = 'admin' limit 1;
  perform set_config('request.uid', admin::text, true);
  select id into w from wallets where name = 'Cash in Hand';
  select id into s1 from shareholders where name = 'Shareholder 1';
  select id into s2 from shareholders where name = 'Shareholder 2';
  if (business_valuation()->>'net_business_value')::numeric <> 0 then raise exception 'setup: run on an empty copy'; end if;

  -- zero value stops the automatic calculation
  p := investment_preview(null, 'Investor Z', 'new', 1000);
  if not (p->>'needs_manual')::boolean or p->>'blocked' is null then raise exception 'Z0 zero value not blocked'; end if;
  begin perform record_investment(null, 'Investor Z', null, 'new', 1000, null, w, null, true); raise exception 'Z1 confirmed at zero value';
  exception when others then if sqlerrm like 'Z1%' then raise; end if; end;
  if exists (select 1 from investments where investor_name = 'Investor Z') or exists (select 1 from shareholders where name = 'Investor Z') then raise exception 'Z2 partial record left'; end if;
  a := record_investment(null, 'Investor Z', null, 'new', 1000, null, w, null, true, null, 9000, 'Partners approved a value of 9,000');
  if (select pct_after from investments where id = a) <> 10 then raise exception 'Z3 manual valuation: %', (select pct_after from investments where id = a); end if;
  perform reverse_investment(a, 'test');
  log := log || 'zero value stops, manual approval works; ';

  -- Test 1: four partners, 25% each
  if (select count(*) from shareholders where is_active and ownership_pct = 25 and opening_pct = 25) <> 4 then raise exception 'T1'; end if;
  select sum(capital) into cap0 from shareholder_summary;
  log := log || 'T1 ok (4 x 25 = 100); ';

  -- Assets 160,000, liabilities 20,000, pre-money 140,000
  update wallets set opening_balance = 140000 where id = w;
  perform record_loan('Bank lender', 20000, w, current_date, 'Existing loan');
  if (business_valuation()->>'total_assets')::numeric <> 160000 or (business_valuation()->>'total_liabilities')::numeric <> 20000 then raise exception 'setup %', business_valuation(); end if;

  -- Test 2: new investor 50,000
  p := investment_preview(null, 'Investor E', 'new', 50000);
  if (p->>'pre')::numeric <> 140000 or (p->>'post')::numeric <> 190000 then raise exception 'T2 preview %', p; end if;
  a := record_investment(null, 'Investor E', 'Friend of the partners', 'new', 50000, null, w, 'first equity', true, 140000);
  select shareholder_id into newsh from investments where id = a;
  if (select count(*) from shareholders where is_active and id <> newsh and round(ownership_pct, 2) = 18.42) <> 4 then raise exception 'T2 partners'; end if;
  if (select round(ownership_pct, 2) from shareholders where id = newsh) <> 26.32 then raise exception 'T2 investor'; end if;
  if (select sum(ownership_pct) from shareholders where is_active) <> 100 then raise exception 'T2 total %', (select sum(ownership_pct) from shareholders where is_active); end if;
  select * into r from investments where id = a;
  if r.status <> 'Confirmed' or r.pre_value <> 140000 or r.post_value <> 190000 or r.pct_before <> 0 or round(r.pct_added, 2) <> 26.32 or round(r.pct_after, 2) <> 26.32 or r.investor_type <> 'new' then raise exception 'T2 record %', row_to_json(r); end if;
  if (business_valuation()->>'net_business_value')::numeric <> 190000 then raise exception 'T2 value after'; end if;
  if (select count(*) from wallet_txns where ref_type = 'investment' and ref_id = a) <> 1 or (select note from wallet_txns where ref_type = 'investment' and ref_id = a) not like r.txn_no || ' %' then raise exception 'T2 wallet link'; end if;
  if (select count(*) from ownership_history where investment_id = a) <> 5 then raise exception 'T2 history'; end if;
  if (select count(*) from valuation_snapshots where note like '%' || r.txn_no) <> 2 then raise exception 'T2 snapshots'; end if;
  if (select count(*) from shareholder_summary) <> 5 or (select sum(capital) from shareholder_summary) <> cap0 + 50000 then raise exception 'T2 capital'; end if;
  log := log || 'T2 ok (18.42 x 4, 26.32); ';
  begin perform confirm_investment(a); raise exception 'D1 confirmed twice';
  exception when others then if sqlerrm like 'D1%' then raise; end if; end;

  perform reverse_investment(a, 'test reversal');
  if (select count(*) from shareholders where is_active and ownership_pct = 25) <> 4 or (select is_active from shareholders where id = newsh) then raise exception 'R1 ownership'; end if;
  if (business_valuation()->>'total_assets')::numeric <> 160000 or (select status from investments where id = a) <> 'Reversed' then raise exception 'R1 money'; end if;
  if (select coalesce(sum(case when direction = 'in' then amount else -amount end), 1) from wallet_txns where ref_type = 'investment' and ref_id = a) <> 0 or (select count(*) from wallet_txns where ref_type = 'investment' and ref_id = a) <> 2 then raise exception 'R1 ledger rows'; end if;
  begin perform reverse_investment(a, 'again'); raise exception 'R2 reversed twice';
  exception when others then if sqlerrm like 'R2%' then raise; end if; end;
  log := log || 'reversal restores money and ownership; ';

  -- Test 3: partner 1 invests 50,000
  a := record_investment(s1, null, null, 'new', 50000, null, w, null, true, 140000);
  if (select round(ownership_pct, 2) from shareholders where id = s1) <> 44.74 then raise exception 'T3 s1 %', (select ownership_pct from shareholders where id = s1); end if;
  if (select count(*) from shareholders where is_active and id <> s1 and round(ownership_pct, 2) = 18.42) <> 3 then raise exception 'T3 others'; end if;
  if (select sum(ownership_pct) from shareholders where is_active) <> 100 then raise exception 'T3 total'; end if;
  if (select opening_pct from shareholders where id = s1) <> 25 then raise exception 'T3 opening changed'; end if;
  log := log || 'T3 ok (44.74, 18.42 x 3); ';

  -- Test 4: shareholder loan
  cash0 := (select sum(balance) from wallet_balances); liab0 := (business_valuation()->>'total_liabilities')::numeric; val0 := (business_valuation()->>'net_business_value')::numeric;
  cap0 := (select capital from shareholder_summary where id = s2);
  create temp table before_pct on commit drop as select id, ownership_pct from shareholders;
  l := record_investment(s2, null, null, 'loan', 30000, null, w, 'short loan', true);
  if (select sum(balance) from wallet_balances) <> cash0 + 30000 or (business_valuation()->>'total_liabilities')::numeric <> liab0 + 30000
     or (business_valuation()->>'net_business_value')::numeric <> val0 then raise exception 'T4 money'; end if;
  if exists (select 1 from shareholders s join before_pct b using (id) where s.ownership_pct is distinct from b.ownership_pct) then raise exception 'T4 ownership changed'; end if;
  if (select capital from shareholder_summary where id = s2) <> cap0 then raise exception 'T4 loan counted as capital'; end if;
  if (select count(*) from payables where ref_type = 'investment' and ref_id = l and voided_at is null) <> 1 then raise exception 'T4 liability'; end if;
  begin perform void_payable((select id from payables where ref_id = l), 'test'); raise exception 'T4a loan deleted without its cash';
  exception when others then if sqlerrm like 'T4a%' then raise; end if; end;
  log := log || 'T4 ok (cash and liability up, ownership unchanged); ';

  -- Test 5: sequence, order of reversal, pending, protections
  b := record_investment(s2, null, null, 'new', 10000, null, w, null, true);
  if (select pre_value from investments where id = b) <> 190000 or (select post_value from investments where id = b) <> 200000 then raise exception 'S1 second investment not on the updated value'; end if;
  begin perform reverse_investment(a, 'older first'); raise exception 'S2 older reversed first';
  exception when others then if sqlerrm like 'S2%' then raise; end if; end;
  perform delete_wallet_txn((select id from wallet_txns where ref_type = 'investment' and ref_id = b), 'entered by mistake');
  if (select status from investments where id = b) <> 'Reversed' then raise exception 'S3 wallet delete did not reverse'; end if;
  perform reverse_investment(l, 'loan returned by mistake');
  if (business_valuation()->>'total_liabilities')::numeric <> liab0 then raise exception 'S4 loan liability'; end if;
  perform reverse_investment(a, 'done');
  if (select count(*) from shareholders where is_active and ownership_pct = 25) <> 4 then raise exception 'S5 back to opening'; end if;

  cash0 := (select sum(balance) from wallet_balances);
  a := record_investment(s1, null, null, 'new', 5000, null, w, null, false);
  if (select status from investments where id = a) <> 'Pending' or (select sum(balance) from wallet_balances) <> cash0 or (select ownership_pct from shareholders where id = s1) <> 25 then raise exception 'P1 pending had an effect'; end if;
  begin perform confirm_investment(a, 1); raise exception 'P2 stale preview accepted';
  exception when others then if sqlerrm like 'P2%' then raise; end if; end;
  perform cancel_investment(a, 'not approved');
  begin perform confirm_investment(a); raise exception 'P3 cancelled confirmed';
  exception when others then if sqlerrm like 'P3%' then raise; end if; end;

  select id into inv from investments where shareholder_id = s1 and entry_type = 'opening' and status = 'Confirmed';
  begin perform reverse_investment(inv, 'x y z'); raise exception 'O1 opening reversed';
  exception when others then if sqlerrm like 'O1%' then raise; end if; end;
  begin update shareholders set ownership_pct = 40 where id = s1; raise exception 'O2 percentage typed over';
  exception when others then if sqlerrm like 'O2%' then raise; end if; end;
  begin perform add_shareholder('Typed Person', 10); raise exception 'O3 typed shareholder';
  exception when others then if sqlerrm like 'O3%' then raise; end if; end;
  begin perform post_investment(s1, 'new', 100, current_date, w); raise exception 'O4 old money path open';
  exception when others then if sqlerrm like 'O4%' then raise; end if; end;
  begin perform record_investment(null, 'shareholder 1', null, 'new', 100, null, w, null, true); raise exception 'O5 duplicate person';
  exception when others then if sqlerrm like 'O5%' then raise; end if; end;
  begin perform record_investment(null, 'Lender', null, 'loan', 100, null, w, null, true); raise exception 'O6 loan from unknown';
  exception when others then if sqlerrm like 'O6%' then raise; end if; end;
  perform set_config('request.uid', '22222222-2222-2222-2222-222222222222', true);
  begin perform record_investment(s1, null, null, 'new', 100, null, w, null, true); raise exception 'O7 staff could invest';
  exception when others then if sqlerrm like 'O7%' then raise; end if; end;
  log := log || 'T5 ok (sequence, reversal order, pending, protections); ';
  return 'PASS: ' || log;
end $t$;
do $$ begin raise exception '%', pg_temp.etest(); end $$;
