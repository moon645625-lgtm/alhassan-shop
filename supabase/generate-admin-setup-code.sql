-- Generate a new one-time administrator setup code.
-- Run this query once in Supabase SQL Editor, copy the returned code, and keep it private.
-- Running it again replaces the previous unused code.

with generated as (
  select encode(extensions.gen_random_bytes(24), 'hex') as setup_code
),
saved as (
  insert into public.admin_bootstrap (id, code_hash, used_at)
  select
    1,
    encode(extensions.digest(generated.setup_code, 'sha256'), 'hex'),
    null
  from generated
  on conflict (id) do update
    set code_hash = excluded.code_hash,
        used_at = null
  returning id
)
select generated.setup_code as admin_setup_code
from generated
join saved on saved.id = 1;
