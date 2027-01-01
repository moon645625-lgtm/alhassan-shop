-- Secure admin-only staff invitation creation.
-- Stores only the SHA-256 hash; the plaintext code is returned once to the admin.

create or replace function public.alhassan_create_staff_invite()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid()
      and lower(coalesce(role, '')) in ('admin', 'administrator', 'owner', 'مدير', 'المدير')
  ) then
    raise exception 'ADMIN_ONLY';
  end if;

  v_code := upper(encode(extensions.gen_random_bytes(12), 'hex'));

  insert into public.staff_invites (code_hash, created_by, expires_at)
  values (
    encode(extensions.digest(v_code, 'sha256'), 'hex'),
    auth.uid(),
    now() + interval '7 days'
  );

  return v_code;
end;
$$;

revoke all on function public.alhassan_create_staff_invite() from public, anon;
grant execute on function public.alhassan_create_staff_invite() to authenticated;

notify pgrst, 'reload schema';
