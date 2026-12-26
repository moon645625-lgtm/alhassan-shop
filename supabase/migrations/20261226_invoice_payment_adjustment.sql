-- إضافة فرق المدفوع سابقًا لفواتير التقسيط
ALTER TABLE public.invoices
ADD COLUMN IF NOT EXISTS adjustment numeric NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.invoices.adjustment IS
'فرق المدفوع سابقًا: موجب لتقليل ما تم تسجيله كمدفوع، وسالب عند وجود زيادة في السداد.';
