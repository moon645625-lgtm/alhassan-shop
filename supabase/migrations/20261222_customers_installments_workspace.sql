alter table public.customers add column if not exists address text;
alter table public.customers add column if not exists national_id text;
-- Existing confirmed columns:
-- customers(id,name,phone,created_at)
-- invoices(id,customer_id,item,price,down,remain,months,monthly)
-- installments(id,invoice_id,n,amt,due_date,done)
do $$
declare p record;
begin
 for p in select schemaname,tablename,policyname from pg_policies where schemaname='public' and tablename in ('customers','invoices','installments')
 loop execute format('drop policy if exists %I on %I.%I',p.policyname,p.schemaname,p.tablename); end loop;
end $$;
alter table public.customers enable row level security;
alter table public.invoices enable row level security;
alter table public.installments enable row level security;
create policy "authenticated customers access" on public.customers for all to authenticated using (true) with check (true);
create policy "authenticated invoices access" on public.invoices for all to authenticated using (true) with check (true);
create policy "authenticated installments access" on public.installments for all to authenticated using (true) with check (true);
revoke all on table public.customers,public.invoices,public.installments from anon;
grant select,insert,update,delete on table public.customers,public.invoices,public.installments to authenticated;
do $$
declare s record;
begin
 for s in select sequence_schema,sequence_name from information_schema.sequences where sequence_schema='public' and sequence_name in ('customers_id_seq','invoices_id_seq','installments_id_seq')
 loop execute format('grant usage,select on sequence %I.%I to authenticated',s.sequence_schema,s.sequence_name); end loop;
end $$;