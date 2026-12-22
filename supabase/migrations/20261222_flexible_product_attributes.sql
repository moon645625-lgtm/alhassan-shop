-- Flexible, editable product attributes and optional prices
alter table public.stock add column if not exists model text;
alter table public.stock add column if not exists specifications text;
alter table public.stock add column if not exists burners text;
alter table public.stock add column if not exists finish text;

-- Purchase and sale prices may be left blank when creating a stock item.
alter table public.stock alter column buy drop not null;
alter table public.stock alter column sell drop not null;

-- Expand the editable option catalog for all product-specific fields.
alter table public.inventory_options drop constraint if exists inventory_options_kind_check;
alter table public.inventory_options
  add constraint inventory_options_kind_check
  check (kind in ('department','category','product_type','material','company','size','model','burners','finish'));
