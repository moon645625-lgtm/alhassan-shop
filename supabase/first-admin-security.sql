-- Alhassan Shop: first-admin setup status and least-privilege grants
-- Run once in Supabase SQL Editor as project owner.

-- The browser may ask whether first-time setup is needed, but cannot read profiles directly.
create or replace function public.alhassan_setup_required()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles);
$$;

revoke all on function public.alhassan_setup_required() from public;
grant execute on function public.alhassan_setup_required() to anon, authenticated;

-- Remove anonymous access to private bootstrap/invitation/profile tables.
drop policy if exists full_access on public.admin_bootstrap;
drop policy if exists full_access on public.staff_invites;
revoke all on table public.admin_bootstrap from anon, authenticated;
revoke all on table public.staff_invites from anon, authenticated;
revoke all on table public.profiles from anon;
grant select, update on table public.profiles to authenticated;

-- Preserve shared access for signed-in staff, but never allow the anon role.
do $$
declare t text;
begin
  foreach t in array array['stock','customers','invoices','installments','cash'] loop
    execute format('drop policy if exists full_access on public.%I', t);
    execute format('drop policy if exists full_access_authenticated on public.%I', t);
    execute format(
      'create policy full_access_authenticated on public.%I for all to authenticated using (true) with check (true)',
      t
    );
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  end loop;
end $$;

-- Ensure the trigger's SECURITY DEFINER function remains executable by PostgreSQL's trigger machinery.
-- Do not expose the trigger function as a browser-callable RPC.
revoke all on function public.alhassan_new_profile() from public, anon, authenticated;

-- Verify final grants/policies after running:
select
  table_name,
  grantee,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('admin_bootstrap','staff_invites','profiles','stock','customers','invoices','installments','cash')
  and grantee in ('anon','authenticated')
order by table_name, grantee, privilege_type;

