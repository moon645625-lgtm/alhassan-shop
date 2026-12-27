-- ربط اليومية بمدفوعات العملاء في الاتجاهين، مع منع إنشاء حركة مكررة.
-- ينفذ مرة واحدة بعد migration اليومية الأساسية.
alter table public.daily_entries
  add column if not exists customer_id bigint null references public.customers(id) on delete set null,
  add column if not exists invoice_id bigint null references public.invoices(id) on delete set null,
  add column if not exists payment_id bigint null;

alter table public.payments
  add column if not exists daily_income_type text not null default 'قسط',
  add column if not exists daily_payment_method text not null default 'كاش';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'daily_entries_payment_id_fkey') then
    alter table public.daily_entries
      add constraint daily_entries_payment_id_fkey
      foreign key (payment_id) references public.payments(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_daily_income_type_check') then
    alter table public.payments add constraint payments_daily_income_type_check
      check (daily_income_type in ('قسط','مقدم'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_daily_method_check') then
    alter table public.payments add constraint payments_daily_method_check
      check (daily_payment_method in ('كاش','شبكة'));
  end if;
end $$;

create unique index if not exists daily_entries_payment_id_uidx
  on public.daily_entries(payment_id) where payment_id is not null;
create index if not exists daily_entries_customer_id_idx on public.daily_entries(customer_id);
create index if not exists daily_entries_invoice_id_idx on public.daily_entries(invoice_id);

create or replace function public.alhassan_sync_payment_daily()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id bigint;
  v_customer_name text;
  v_old_invoice_id bigint;
  v_new_invoice_id bigint;
  v_description text;
begin
  if tg_op = 'DELETE' then
    v_old_invoice_id := old.invoice_id;
    -- Keep the existing cash book aligned when the customer screen had created a matching cash row.
    delete from public.cash
      where dir = 1 and description = 'دفعة رقم ' || old.id || ' للفاتورة ' || old.invoice_id;
    if old.legacy_installment_id is not null then
      delete from public.cash
        where dir = 1 and description = 'تحصيل قسط رقم ' ||
          (select n from public.installments where id = old.legacy_installment_id) ||
          ' - فاتورة ' || old.invoice_id;
    end if;
    update public.invoices i
      set remain = greatest(0, coalesce(i.price,0) - coalesce(i.down,0)
        - coalesce((select sum(p.amount) from public.payments p where p.invoice_id = i.id),0)
        + coalesce(i.adjustment,0))
      where i.id = v_old_invoice_id;
    -- payment_id has ON DELETE CASCADE, so its matching daily row disappears with it.
    return old;
  end if;

  v_new_invoice_id := new.invoice_id;
  select i.customer_id, c.name into v_customer_id, v_customer_name
    from public.invoices i
    join public.customers c on c.id = i.customer_id
    where i.id = new.invoice_id;

  update public.invoices i
    set remain = greatest(0, coalesce(i.price,0) - coalesce(i.down,0)
      - coalesce((select sum(p.amount) from public.payments p where p.invoice_id = i.id),0)
      + coalesce(i.adjustment,0))
    where i.id = v_new_invoice_id;

  if tg_op = 'UPDATE' then
    update public.cash
      set amt = new.amount,
          description = 'دفعة رقم ' || new.id || ' للفاتورة ' || new.invoice_id
      where dir = 1 and description = 'دفعة رقم ' || new.id || ' للفاتورة ' || old.invoice_id;
  end if;

  if tg_op = 'UPDATE' then
    if old.invoice_id is distinct from new.invoice_id then
      update public.invoices i
        set remain = greatest(0, coalesce(i.price,0) - coalesce(i.down,0)
          - coalesce((select sum(p.amount) from public.payments p where p.invoice_id = i.id),0)
          + coalesce(i.adjustment,0))
        where i.id = old.invoice_id;
    end if;
  end if;

  -- The daily-entry trigger already owns the row when it creates/updates a payment.
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  v_description := coalesce(nullif(btrim(new.note),''), new.daily_income_type)
    || ' - ' || coalesce(v_customer_name, 'العميل');

  if tg_op = 'INSERT' then
    insert into public.daily_entries
      (entry_date,direction,description,amount,income_type,payment_method,customer_id,invoice_id,payment_id)
    values
      (new.paid_at::date,'income',v_description,new.amount,new.daily_income_type,
       new.daily_payment_method,v_customer_id,new.invoice_id,new.id)
    on conflict (payment_id) where payment_id is not null
    do update set entry_date=excluded.entry_date, direction='income',
      description=excluded.description, amount=excluded.amount,
      income_type=excluded.income_type, payment_method=excluded.payment_method,
      customer_id=excluded.customer_id, invoice_id=excluded.invoice_id;
  else
    update public.daily_entries
      set entry_date=new.paid_at::date,
          description=v_description,
          amount=new.amount,
          income_type=new.daily_income_type,
          payment_method=new.daily_payment_method,
          customer_id=v_customer_id,
          invoice_id=new.invoice_id
      where payment_id=new.id;
  end if;

  return new;
end $$;

create or replace function public.alhassan_sync_daily_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment_id bigint;
  v_customer_id bigint;
  v_invoice_customer_id bigint;
  v_price numeric;
  v_down numeric;
  v_adjustment numeric;
  v_paid numeric;
  v_available numeric;
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then
    if old.payment_id is not null then
      delete from public.payments where id = old.payment_id;
    end if;
    return old;
  end if;

  if new.direction = 'income' and new.income_type in ('قسط','مقدم') then
    if new.customer_id is null or new.invoice_id is null then
      raise exception 'اختر العميل وفاتورته لربط القسط أو المقدم.';
    end if;

    select customer_id, price, down, adjustment
      into v_invoice_customer_id, v_price, v_down, v_adjustment
      from public.invoices where id = new.invoice_id for update;
    if not found or v_invoice_customer_id is distinct from new.customer_id then
      raise exception 'الفاتورة المختارة لا تخص العميل المحدد.';
    end if;

    select coalesce(sum(amount),0) into v_paid
      from public.payments
      where invoice_id = new.invoice_id
        and (new.payment_id is null or id <> new.payment_id);
    v_available := greatest(0, coalesce(v_price,0)-coalesce(v_down,0)
      +coalesce(v_adjustment,0)-v_paid);
    if new.amount > v_available + 0.005 then
      raise exception 'المبلغ أكبر من المتبقي على الفاتورة (% جنيه).', v_available;
    end if;

    if tg_op = 'INSERT' then
      insert into public.payments
        (invoice_id,amount,paid_at,note,daily_income_type,daily_payment_method)
      values
        (new.invoice_id,new.amount,new.entry_date,new.description,new.income_type,new.payment_method)
      returning id into v_payment_id;
      update public.daily_entries set payment_id=v_payment_id where id=new.id;
    elsif old.payment_id is null then
      insert into public.payments
        (invoice_id,amount,paid_at,note,daily_income_type,daily_payment_method)
      values
        (new.invoice_id,new.amount,new.entry_date,new.description,new.income_type,new.payment_method)
      returning id into v_payment_id;
      update public.daily_entries set payment_id=v_payment_id where id=new.id;
    else
      update public.payments
        set invoice_id=new.invoice_id,
            amount=new.amount,
            paid_at=new.entry_date,
            note=new.description,
            daily_income_type=new.income_type,
            daily_payment_method=new.payment_method
        where id=new.payment_id;
      if not found then
        raise exception 'دفعة العميل المرتبطة بهذا البند لم تعد موجودة.';
      end if;
    end if;
  elsif tg_op = 'UPDATE' and old.payment_id is not null then
    raise exception 'لا يمكن تحويل بند قسط/مقدم مرتبط إلى نوع آخر. احذف البند ثم أضف بندًا جديدًا.';
  end if;

  return new;
end $$;

drop trigger if exists alhassan_sync_payment_daily on public.payments;
create trigger alhassan_sync_payment_daily
after insert or update or delete on public.payments
for each row execute function public.alhassan_sync_payment_daily();

drop trigger if exists alhassan_sync_daily_payment on public.daily_entries;
create trigger alhassan_sync_daily_payment
after insert or update or delete on public.daily_entries
for each row execute function public.alhassan_sync_daily_payment();

grant execute on function public.alhassan_sync_payment_daily() to authenticated;
grant execute on function public.alhassan_sync_daily_payment() to authenticated;
