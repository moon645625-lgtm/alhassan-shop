-- Atomic edit for customer payments, including legacy paid-installment rows.
-- Keeps the payment, actual installment paid_at, invoice balance, and daily ledger in one transaction.
create or replace function public.update_customer_payment_and_daily(
  p_payment_id bigint,
  p_amount numeric,
  p_paid_at date,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_installment_id bigint;
  v_customer_id bigint;
  v_customer_name text;
  v_price numeric;
  v_down numeric;
  v_adjustment numeric;
  v_other_paid numeric;
  v_available numeric;
  v_daily_entry_id bigint;
  v_description text;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول قبل تعديل الدفعة.';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'قيمة الدفعة يجب أن تكون أكبر من صفر.';
  end if;
  if p_paid_at is null then
    raise exception 'تاريخ الدفعة مطلوب.';
  end if;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'الدفعة رقم % غير موجودة أو لم تعد متاحة للتعديل.', p_payment_id;
  end if;

  select i.customer_id, c.name, i.price, i.down, i.adjustment
    into v_customer_id, v_customer_name, v_price, v_down, v_adjustment
  from public.invoices i
  join public.customers c on c.id = i.customer_id
  where i.id = v_payment.invoice_id
  for update of i;

  if not found then
    raise exception 'الفاتورة المرتبطة بالدفعة غير موجودة.';
  end if;

  select coalesce(sum(p.amount), 0)
    into v_other_paid
  from public.payments p
  where p.invoice_id = v_payment.invoice_id
    and p.id <> v_payment.id;

  v_available := greatest(0, coalesce(v_price,0) - coalesce(v_down,0)
    - coalesce(v_other_paid,0) + coalesce(v_adjustment,0));

  if p_amount > v_available + 0.005 then
    raise exception 'قيمة الدفعة أكبر من المتبقي المتاح بعد استبعاد الدفعة الحالية (% جنيه).', v_available;
  end if;

  v_installment_id := v_payment.legacy_installment_id;

  if v_installment_id is not null then
    perform 1
    from public.installments
    where id = v_installment_id and invoice_id = v_payment.invoice_id
    for update;
    if not found then
      raise exception 'القسط المرتبط بالدفعة غير موجود في جدول الأقساط.';
    end if;
  elsif v_payment.note = 'قسط مدفوع سابقًا عند تسجيل العملية القديمة' then
    -- Older legacy payments were inserted without legacy_installment_id.
    -- Their original paid_at is the installment due_date; resolve and persist the link once.
    select id into v_installment_id
    from public.installments
    where invoice_id = v_payment.invoice_id
      and due_date = v_payment.paid_at::date
    order by n
    limit 1
    for update;

    if v_installment_id is null then
      raise exception 'لم أجد القسط المرتبط بهذه الدفعة القديمة. لم يتم تغيير الدفعة أو اليومية.';
    end if;
  end if;

  update public.payments
  set amount = round(p_amount, 2),
      paid_at = p_paid_at,
      note = nullif(btrim(p_note), ''),
      legacy_installment_id = coalesce(legacy_installment_id, v_installment_id)
  where id = p_payment_id
  returning * into v_payment;

  if v_installment_id is not null then
    update public.installments
    set paid_at = p_paid_at
    where id = v_installment_id
      and invoice_id = v_payment.invoice_id;
    if not found then
      raise exception 'تعذر تحديث تاريخ السداد الفعلي للقسط. تم إلغاء العملية بالكامل.';
    end if;
  end if;

  -- The payments trigger updates an existing daily row. This upsert also
  -- repairs older payments that predate daily sync, without making duplicates.
  v_description := coalesce(nullif(btrim(v_payment.note), ''),
      coalesce(nullif(v_payment.daily_income_type, ''), 'قسط'))
      || ' - ' || coalesce(v_customer_name, 'العميل');

  insert into public.daily_entries
    (entry_date, direction, description, amount, income_type, payment_method,
     customer_id, invoice_id, payment_id)
  values
    (v_payment.paid_at::date, 'income', v_description, v_payment.amount,
     coalesce(v_payment.daily_income_type, 'قسط'),
     coalesce(v_payment.daily_payment_method, 'كاش'),
     v_customer_id, v_payment.invoice_id, v_payment.id)
  on conflict (payment_id) where payment_id is not null
  do update set
    entry_date = excluded.entry_date,
    direction = excluded.direction,
    description = excluded.description,
    amount = excluded.amount,
    income_type = excluded.income_type,
    payment_method = excluded.payment_method,
    customer_id = excluded.customer_id,
    invoice_id = excluded.invoice_id,
    updated_at = now()
  returning id into v_daily_entry_id;

  return jsonb_build_object(
    'ok', true,
    'payment_id', v_payment.id,
    'amount', v_payment.amount,
    'paid_at', v_payment.paid_at,
    'legacy_installment_id', v_payment.legacy_installment_id,
    'daily_entry_id', v_daily_entry_id
  );
end;
$$;

revoke all on function public.update_customer_payment_and_daily(bigint, numeric, date, text) from public;
revoke all on function public.update_customer_payment_and_daily(bigint, numeric, date, text) from anon;
grant execute on function public.update_customer_payment_and_daily(bigint, numeric, date, text) to authenticated;
