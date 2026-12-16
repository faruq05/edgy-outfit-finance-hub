-- Edgy Outfit V2: refunds to customers for orders that were returned or cancelled.
-- Run in the Supabase SQL editor after deploy/v2-orders-upgrade-setup.sql. Safe to re-run.
--
-- Rules:
--  * A refund is money paid back to the customer. Only an administrator can record one.
--  * Only Returned or Cancelled orders can be refunded. A Delivered order must first be changed
--    from Delivered, which reverses its sale and cost entries.
--  * A refund can't exceed what the customer has paid and not yet been refunded.
--  * Posting: Dr 2300 Customer Advance, Cr the paying account. Refunds are append-only.
--  * Returned orders restore stock through the existing un-delivery reversal.

create table if not exists public.sales_order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sales_orders(id),
  refunded_on date not null,
  amount numeric(14,2) not null check (amount > 0),
  account_code text not null references public.ledger_accounts(code),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists sales_order_refunds_order_idx on public.sales_order_refunds (order_id);

alter table public.sales_order_refunds enable row level security;
drop policy if exists sales_order_refunds_read on public.sales_order_refunds;
create policy sales_order_refunds_read on public.sales_order_refunds
  for select to authenticated using (public.is_member(auth.uid()));
revoke insert, update, delete on public.sales_order_refunds from public, anon, authenticated;

create or replace function public.sales_record_refund(_order uuid, _amount numeric, _refunded_on date,
  _account text, _note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _status text;
  _id uuid := gen_random_uuid();
  _paid numeric(14,2);
  _refunded numeric(14,2);
begin
  if not public.acting_as_admin() then
    raise exception 'only an administrator can record a refund' using errcode = 'insufficient_privilege';
  end if;
  if _amount is null or _amount <= 0 then raise exception 'a refund must be more than zero'; end if;
  if _note is null or btrim(_note) = '' then raise exception 'a reason is required'; end if;
  select status into _status from public.sales_orders where id = _order;
  if not found then raise exception 'order not found'; end if;
  if _status not in ('Returned', 'Cancelled') then
    raise exception 'refunds are only for Returned or Cancelled orders; change the order from Delivered first';
  end if;
  if not exists (select 1 from public.ledger_accounts where code = _account and is_active) then
    raise exception 'unknown account %', _account;
  end if;
  select coalesce(sum(amount), 0) into _paid from public.sales_order_payments where order_id = _order and not voided;
  select coalesce(sum(amount), 0) into _refunded from public.sales_order_refunds where order_id = _order;
  if _amount > _paid - _refunded then
    raise exception 'refund % is more than the amount still held for this order (%)', _amount, _paid - _refunded;
  end if;

  insert into public.sales_order_refunds (id, order_id, refunded_on, amount, account_code, note)
  values (_id, _order, _refunded_on, _amount, _account, _note);

  perform public.sales_post(_order, 'refund', _id::text, _refunded_on,
    jsonb_build_array(
      jsonb_build_object('account_code', '2300', 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', _account, 'debit', 0, 'credit', _amount)),
    'Refund to customer: ' || _note);
  return _id;
end $$;

revoke execute on function public.sales_record_refund(uuid, numeric, date, text, text) from public, anon;
grant execute on function public.sales_record_refund(uuid, numeric, date, text, text) to authenticated, service_role;
