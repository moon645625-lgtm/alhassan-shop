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

-- Starter suggestions; users can still type any other value in every field.
insert into public.inventory_options(kind,department,category,value) values
('company','أجهزة كهربائية','غسالات','ميديا'),
('company','أجهزة كهربائية','غسالات','LG'),
('company','أجهزة كهربائية','غسالات','سامسونج'),
('company','أجهزة كهربائية','غسالات','توشيبا'),
('company','أجهزة كهربائية','غسالات','فريش'),
('company','أجهزة كهربائية','غسالات','كريازي'),
('company','أجهزة كهربائية','بوتجاز','كريازي'),
('company','أجهزة كهربائية','بوتجاز','فريش'),
('company','أجهزة كهربائية','بوتجاز','يونيفرسال'),
('company','أجهزة كهربائية','بوتجاز','ميديا'),
('product_type','أجهزة كهربائية','غسالات','هاف أوتوماتيك'),
('product_type','أجهزة كهربائية','غسالات','فوق أوتوماتيك'),
('product_type','أجهزة كهربائية','غسالات','تحميل أمامي'),
('product_type','أجهزة كهربائية','غسالات','أطفال'),
('size','أجهزة كهربائية','غسالات','7ك'),
('size','أجهزة كهربائية','غسالات','8ك'),
('size','أجهزة كهربائية','غسالات','10ك'),
('size','أجهزة كهربائية','غسالات','12ك'),
('size','أجهزة كهربائية','غسالات','14ك'),
('size','أجهزة كهربائية','بوتجاز','60×80'),
('size','أجهزة كهربائية','بوتجاز','60×90'),
('burners','أجهزة كهربائية','بوتجاز','4 شعلات'),
('burners','أجهزة كهربائية','بوتجاز','5 شعلات'),
('finish','أجهزة كهربائية','بوتجاز','استانلس كامل'),
('finish','أجهزة كهربائية','بوتجاز','سطح استانلس'),
('finish','أجهزة كهربائية','بوتجاز','زجاج')
on conflict on constraint inventory_options_unique do nothing;
