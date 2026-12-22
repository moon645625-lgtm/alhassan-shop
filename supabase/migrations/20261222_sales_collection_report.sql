-- تاريخ البيع مستقل عن مواعيد الأقساط.
alter table public.invoices
  add column if not exists sale_date date;

-- السجلات القديمة لا تحتوي على تاريخ بيع موثوق؛ نضع تاريخ تنفيذ الترحيل
-- كقيمة افتراضية حتى لا تختفي من التقارير، ولا نغيّر أي مبالغ.
update public.invoices
set sale_date = current_date
where sale_date is null;

alter table public.invoices
  alter column sale_date set default current_date,
  alter column sale_date set not null;

-- تاريخ التحصيل الفعلي للأقساط. للمدفوعات القديمة نستخدم تاريخ الاستحقاق
-- كتاريخ تقديري لأن وقت التحصيل الحقيقي لم يكن محفوظًا سابقًا.
alter table public.installments
  add column if not exists paid_at date;

update public.installments
set paid_at = due_date
where done = true and paid_at is null;
