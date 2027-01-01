-- Keep supplier opening balances separate from purchase invoices and payments.
alter table public.suppliers
  add column if not exists opening_balance numeric(12,2) not null default 0;

comment on column public.suppliers.opening_balance is
  'Prior supplier balance, kept separate from purchase invoice item costs and invoice payments.';
