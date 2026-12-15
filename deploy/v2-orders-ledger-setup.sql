-- Edgy Outfit V2: connects the existing Orders table to the central ledger.
-- Run once in the Supabase SQL editor, after deploy/v2-ledger-setup.sql, deploy/v2-expense-ledger-setup.sql
-- and deploy/v2-purchases-ledger-setup.sql. Safe to re-run.
--
-- Rules (no change to the Orders page is needed):
--   * Only a Delivered order posts. Pending, Confirmed, Processing and Shipped post nothing.
--   * Delivered: Dr Cash/Wallet (if paid) or Accounts Receivable (if not), for qty × price + delivery charge.
--                Cr Sales Revenue (qty × price); Cr Delivery Income (delivery charge).
--   * Delivered: Dr COGS; Cr Product Inventory, at the average purchase cost per piece (all purchases so far).
--   * Delivered: Dr Direct Order Costs; Cr the order's wallet, for courier, design, boosting and other costs.
--     Packaging is not posted: it comes from Supplies stock, already counted when those were bought.
--   * Cancelled or Returned: everything posted for the order is reversed (stock comes back through the reversal).
--   * Any change to a posted order reverses and reposts. Payment received later reposts the sale with cash.
--
-- Assumptions to confirm: COGS uses the average of all purchases to date (a single pool, not per delivery date);
-- direct order costs are paid from the order's wallet; returns reverse the full sale and COGS.

create table if not exists public.order_ledger_state (
  order_id uuid primary key,
  signature text not null,
  step integer not null default 1
);
create table if not exists public.order_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  entry_id uuid not null references public.ledger_entries(id),
  reversed boolean not null default false
);
create index if not exists order_ledger_entries_order_idx on public.order_ledger_entries (order_id);

alter table public.order_ledger_state enable row level security;
alter table public.order_ledger_entries enable row level security;
drop policy if exists "team read" on public.order_ledger_state;
create policy "team read" on public.order_ledger_state for select to authenticated
  using ((select public.is_member((select auth.uid()))));
drop policy if exists "team read" on public.order_ledger_entries;
create policy "team read" on public.order_ledger_entries for select to authenticated
  using ((select public.is_member((select auth.uid()))));
grant select on public.order_ledger_state, public.order_ledger_entries to authenticated;
grant all on public.order_ledger_state, public.order_ledger_entries to service_role;

-- Reverses every standing entry for an order.
create or replace function public.order_reverse_all(_order uuid, _tag text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select * from public.order_ledger_entries where order_id = _order and not reversed loop
    perform public.post_journal_internal(
      'order-reverse:' || r.id::text || ':' || _tag, current_date, 'reversal', _order::text,
      'Correction of order',
      (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
         from public.ledger_lines where entry_id = r.entry_id),
      r.entry_id);
    update public.order_ledger_entries set reversed = true where id = r.id;
  end loop;
end $$;

create or replace function public.order_post(_order uuid, _step integer, _kind text, _date date,
  _lines jsonb, _desc text)
returns void language plpgsql security definer set search_path = public as $$
declare _entry uuid;
begin
  _entry := public.post_journal_internal(
    'order:' || _order::text || ':' || _step::text || ':' || _kind, _date, 'order', _order::text, _desc, _lines, null);
  insert into public.order_ledger_entries (order_id, entry_id) values (_order, _entry);
end $$;

create or replace function public.orders_ledger_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  _sig text;
  _state public.order_ledger_state;
  _wallet text;
  _acct text;
  _sale numeric(14,2);
  _rev numeric(14,2);
  _delivery numeric(14,2);
  _direct numeric(14,2);
  _cpp numeric(14,4);
  _cogs numeric(14,2);
  _step integer;
  _paid_acct text;
begin
  if tg_op = 'DELETE' then
    perform public.order_reverse_all(old.id, 'delete');
    delete from public.order_ledger_state where order_id = old.id;
    return old;
  end if;

  select * into _state from public.order_ledger_state where order_id = new.id;

  if new.status is distinct from 'Delivered' then
    -- Not delivered (pending, or cancelled/returned): nothing may stand.
    -- Keep the step number, so a later re-delivery never reuses a posting key.
    if found and _state.signature <> 'undelivered' then
      perform public.order_reverse_all(new.id, 'undeliver-' || _state.step::text);
      update public.order_ledger_state set signature = 'undelivered' where order_id = new.id;
    end if;
    return new;
  end if;

  _wallet := coalesce(new.wallet, '');
  _paid_acct := public.expense_account_code(new.wallet);
  _sig := md5(concat_ws('|', new.qty, new.unit_price, new.delivery_charge, new.payment_received, _wallet,
                        new.courier_cost, new.design_cost, new.boosting_cost, new.other_cost, new.product_name));

  if found and _state.signature = _sig then
    return new;
  end if;

  _step := coalesce(_state.step, 0) + 1;
  if found then
    perform public.order_reverse_all(new.id, 'step' || _state.step::text);
  end if;

  _rev := round(coalesce(new.qty, 0) * coalesce(new.unit_price, 0), 2);
  _delivery := round(coalesce(new.delivery_charge, 0), 2);
  _sale := _rev + _delivery;
  _direct := round(coalesce(new.courier_cost, 0) + coalesce(new.design_cost, 0) + coalesce(new.boosting_cost, 0)
                   + coalesce(new.other_cost, 0), 2);

  -- Average cost per piece from all purchases so far (single pool).
  select case when coalesce(sum(pieces), 0) > 0 then sum(amount) / sum(pieces) else 0 end
    into _cpp from public.inventory_purchases where product_name = new.product_name;
  _cogs := round(coalesce(new.qty, 0) * coalesce(_cpp, 0), 2);

  if _sale > 0 then
    perform public.order_post(new.id, _step, 'sale', new.order_date,
      jsonb_strip_nulls(jsonb_build_array(
        jsonb_build_object('account_code', case when new.payment_received then _paid_acct else '1100' end, 'debit', _sale, 'credit', 0),
        jsonb_build_object('account_code', '4000', 'debit', 0, 'credit', _rev),
        jsonb_build_object('account_code', '4010', 'debit', 0, 'credit', _delivery))),
      'Sale: ' || new.order_no);
  end if;
  if _cogs > 0 then
    perform public.order_post(new.id, _step, 'cogs', new.order_date,
      jsonb_build_array(
        jsonb_build_object('account_code', '5000', 'debit', _cogs, 'credit', 0),
        jsonb_build_object('account_code', '1200', 'debit', 0, 'credit', _cogs)),
      'Cost of goods: ' || new.order_no);
  end if;
  if _direct > 0 then
    perform public.order_post(new.id, _step, 'direct', new.order_date,
      jsonb_build_array(
        jsonb_build_object('account_code', '5110', 'debit', _direct, 'credit', 0),
        jsonb_build_object('account_code', _paid_acct, 'debit', 0, 'credit', _direct)),
      'Delivery and order costs: ' || new.order_no);
  end if;

  insert into public.order_ledger_state (order_id, signature, step) values (new.id, _sig, _step)
  on conflict (order_id) do update set signature = excluded.signature, step = excluded.step;
  return new;
end $$;

drop trigger if exists orders_ledger_sync on public.orders;
create trigger orders_ledger_sync
  after insert or update or delete on public.orders
  for each row execute function public.orders_ledger_sync();

revoke execute on function public.orders_ledger_sync() from public, anon, authenticated;
revoke execute on function public.order_reverse_all(uuid, text) from public, anon, authenticated;
revoke execute on function public.order_post(uuid, integer, text, date, jsonb, text) from public, anon, authenticated;
