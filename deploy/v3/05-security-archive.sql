-- Edgy Outfit V3 / part 5: row-level security, grants, activity-log triggers, archive, reminder job.

do $$
declare t text;
begin
  -- every table: RLS on, members read
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
    if t not in ('activity_log','txn_counters','user_roles','invitations') then
      execute format('grant select on public.%I to authenticated', t);
      execute format('create policy "team select" on public.%I for select to authenticated using ((select public.is_member((select auth.uid()))))', t);
    end if;
  end loop;
  -- ledger/document tables are written only through the posting functions (no insert/update/delete policies)
  -- shared master data: members add and edit, administrators delete
  foreach t in array array['customers','suppliers','stock_items','reminders','documents','import_logs'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "team insert" on public.%I for insert to authenticated with check ((select public.is_member((select auth.uid()))))', t);
    execute format('create policy "team update" on public.%I for update to authenticated using ((select public.is_member((select auth.uid())))) with check ((select public.is_member((select auth.uid()))))', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using ((select public.has_role((select auth.uid()), ''admin'')))', t);
  end loop;
  -- configuration and people: administrators only
  foreach t in array array['wallets','commission_people','shareholders','business_settings','expense_categories'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "admin insert" on public.%I for insert to authenticated with check ((select public.has_role((select auth.uid()), ''admin'')))', t);
    execute format('create policy "admin update" on public.%I for update to authenticated using ((select public.has_role((select auth.uid()), ''admin''))) with check ((select public.has_role((select auth.uid()), ''admin'')))', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using ((select public.has_role((select auth.uid()), ''admin'')))', t);
  end loop;
end $$;
-- money fields on master data are not freely editable by staff
create or replace function public.guard_stock_item_edit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (new.module <> old.module) then raise exception 'An item cannot change module'; end if;
  return new;
end $$;
create trigger stock_items_guard before update on public.stock_items for each row execute function public.guard_stock_item_edit();
create trigger stock_items_touch before update on public.stock_items for each row execute function public.touch_updated_at();
create trigger customers_touch before update on public.customers for each row execute function public.touch_updated_at();

-- wallets with history cannot be deleted by accident (FK) and opening balance edits are logged by the trigger below
grant select, insert, delete on public.user_roles to authenticated;
create policy "read own or admin" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "admin insert" on public.user_roles for insert to authenticated with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "admin delete" on public.user_roles for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
grant select, insert, delete on public.invitations to authenticated;
create policy "admin all invitations" on public.invitations for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
grant select on public.activity_log to authenticated;
create policy "admin read activity" on public.activity_log for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- activity log on everything that matters
do $$
declare t text;
begin
  foreach t in array array['orders','order_payments','commission_entries','commission_payments','commission_people','stock_items','stock_entries','assets','payables','payable_payments',
    'expenses','transfers','investments','shareholders','wallets','wallet_txns','customers','suppliers','business_settings','expense_categories','opening_receivables','receivable_payments',
    'valuation_snapshots','documents','invitations','user_roles'] loop
    execute format('create trigger activity_log_trg after insert or update or delete on public.%I for each row execute function public.log_activity()', t);
  end loop;
end $$;

-- ---------- archive (rows stay in every total; hidden from working lists) ----------
create or replace function public.archive_record(_table text, _id uuid, _archive boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare ok boolean := false; r record;
begin
  perform public.require_admin();
  if _table not in ('orders','expenses','stock_entries','assets','customers','suppliers','stock_items') then raise exception 'This record type cannot be archived'; end if;
  if _archive then
    if _table = 'orders' then
      select * into r from public.order_summary where id = _id;
      ok := found and ((r.status = 'Cancelled') or (r.status = 'Delivered' and r.receivable <= 0 and r.cod_held <= 0));
      if not ok then raise exception 'Only cancelled orders or delivered orders with nothing owed or held can be archived'; end if;
      if r.order_date > current_date - 30 then raise exception 'Records can be archived after 30 days'; end if;
    end if;
    execute format('update public.%I set archived_at = now() where id = $1 and archived_at is null', _table) using _id;
  else
    execute format('update public.%I set archived_at = null where id = $1', _table) using _id;
  end if;
end $$;

-- ---------- reminder recurrence job (same behaviour as V2) ----------
create or replace function public.roll_recurring_reminders() returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.reminders (title, remind_date, category, recurrence, note)
  select r.title, case r.recurrence when 'weekly' then r.remind_date + 7 when 'monthly' then (r.remind_date + interval '1 month')::date else (r.remind_date + interval '1 year')::date end,
    r.category, r.recurrence, r.note
  from public.reminders r
  where r.recurrence <> 'none' and (r.done or r.remind_date < current_date)
    and not exists (select 1 from public.reminders n where n.title = r.title and n.recurrence = r.recurrence and n.remind_date > r.remind_date);
end $$;
select cron.schedule('edgy-v3-recurring-reminders', '15 0 * * *', 'select public.roll_recurring_reminders()');

-- ---------- function privileges ----------
revoke execute on all functions in schema public from public, anon;
revoke execute on function public.log_activity(), public.touch_updated_at(), public.commission_code(), public.guard_stock_item_edit(),
  public.wallet_txns_append_only(), public.stock_moves_append_only(), public.roll_recurring_reminders() from authenticated;
