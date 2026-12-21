-- Alhassan Shop: employee invitations and admin settings
-- Run once in Supabase SQL Editor as project owner.
-- Uses the confirmed staff_invites columns only.

create or replace function public.alhassan_new_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
  v_setup_hash text;
  v_invite_hash text;
  v_invite_id bigint;
begin
  v_full_name := coalesce(new.raw_user_meta_data->>'full_name', '');

  if not exists (select 1 from public.profiles) then
    v_setup_hash := encode(extensions.digest(coalesce(new.raw_user_meta_data->>'admin_setup_code', ''), 'sha256'), 'hex');
    update public.admin_bootstrap set used_at = now()
     where id = 1 and code_hash = v_setup_hash and used_at is null;
    if not found then raise exception 'Administrator setup code is invalid or already used'; end if;
    insert into public.profiles (id, full_name, role) values (new.id, v_full_name, 'admin');
    return new;
  end if;

  v_invite_hash := encode(extensions.digest(coalesce(new.raw_user_meta_data->>'invite_code', ''), 'sha256'), 'hex');
  select id into v_invite_id from public.staff_invites
   where code_hash = v_invite_hash and used_at is null
     and (expires_at is null or expires_at > now())
   for update;
  if v_invite_id is null then raise exception 'STAFF_INVITE_INVALID'; end if;

  update public.staff_invites set used_at = now()
   where id = v_invite_id and used_at is null;
  if not found then raise exception 'STAFF_INVITE_INVALID'; end if;

  insert into public.profiles (id, full_name, role) values (new.id, v_full_name, 'staff');
  return new;
end;
$$;

revoke all on function public.alhassan_new_profile() from public, anon, authenticated;

create or replace function public.alhassan_admin_staff_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'ADMIN_ONLY';
  end if;
  select jsonb_build_object(
    'employees', coalesce((
      select jsonb_agg(jsonb_build_object('id',p.id,'full_name',p.full_name,'email',u.email,'created_at',u.created_at) order by u.created_at desc)
      from public.profiles p join auth.users u on u.id=p.id where p.role='staff'
    ), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',i.id,'expires_at',i.expires_at,
        'status',case when i.used_at is not null then 'مستخدم'
          when i.expires_at is not null and i.expires_at <= now() then 'منتهي'
          else 'متاح' end
      ) order by i.created_at desc) from public.staff_invites i
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.alhassan_admin_staff_overview() from public;
grant execute on function public.alhassan_admin_staff_overview() to authenticated;
notify pgrst, 'reload schema';
