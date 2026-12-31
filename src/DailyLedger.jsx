import React, { useEffect, useMemo, useState } from 'react';

const todayLocal = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const money = value => Number(value || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const incomeTypes = ['بيع', 'قسط', 'مقدم'];
const paymentMethods = ['كاش', 'شبكة'];
const linkedType = type => type === 'قسط' || type === 'مقدم';

export default function DailyLedger({ supabase }) {
  const [date, setDate] = useState(todayLocal);
  const [rows, setRows] = useState([]);
  const [closing, setClosing] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [direction, setDirection] = useState('income');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [incomeType, setIncomeType] = useState('بيع');
  const [paymentMethod, setPaymentMethod] = useState('كاش');
  const [customerId, setCustomerId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reportMode, setReportMode] = useState('month');
  const [reportMonth, setReportMonth] = useState(todayLocal().slice(0, 7));
  const [reportYear, setReportYear] = useState(todayLocal().slice(0, 4));
  const [reportRows, setReportRows] = useState([]);
  const [reportLoading, setReportLoading] = useState(false);

  async function loadReferences() {
    const [customerResult, invoiceResult, paymentResult] = await Promise.all([
      supabase.from('customers').select('id,name').order('name'),
      supabase.from('invoices').select('id,customer_id,item,price,down,remain,adjustment').order('id', { ascending: false }),
      supabase.from('payments').select('invoice_id,amount')
    ]);
    if (customerResult.error || invoiceResult.error || paymentResult.error) {
      setError(customerResult.error?.message || invoiceResult.error?.message || paymentResult.error?.message || 'تعذر تحميل قائمة العملاء والفواتير.');
      return;
    }
    const paidByInvoice = new Map();
    for (const payment of paymentResult.data || []) { const key=String(payment.invoice_id); paidByInvoice.set(key,(paidByInvoice.get(key)||0)+Number(payment.amount||0)); }
    setCustomers(customerResult.data || []);
    setInvoices((invoiceResult.data || []).map(iv=>({...iv,remain:Number(Math.max(0,Number(iv.price||0)-Number(iv.down||0)-(paidByInvoice.get(String(iv.id))||0)-Number(iv.adjustment||0)).toFixed(2))})));
  }

  async function loadDay() {
    setLoading(true);
    setError('');
    const [entries, closed] = await Promise.all([
      supabase.from('daily_entries')
        .select('id,entry_date,direction,description,amount,income_type,payment_method,customer_id,invoice_id,payment_id,created_at')
        .eq('entry_date', date).order('created_at', { ascending: true }),
      supabase.from('daily_closings')
        .select('entry_date,income_total,expense_total,net_total,closed_at')
        .eq('entry_date', date).maybeSingle()
    ]);
    if (entries.error || closed.error) {
      setError(entries.error?.message || closed.error?.message || 'تعذر تحميل اليومية.');
      setRows([]);
      setClosing(null);
    } else {
      setRows(entries.data || []);
      setClosing(closed.data || null);
    }
    setLoading(false);
  }

  useEffect(() => { loadReferences(); }, []);
  useEffect(() => { loadDay(); }, [date]);

  const selectedCustomerInvoices = useMemo(() =>
    invoices.filter(iv => String(iv.customer_id) === String(customerId) && Number(iv.remain || 0) > 0.005),
    [invoices, customerId]
  );

  const totals = useMemo(() => {
    const incomeRows = rows.filter(x => x.direction === 'income');
    const expenseRows = rows.filter(x => x.direction === 'expense');
    const income = incomeRows.reduce((s, x) => s + Number(x.amount || 0), 0);
    const expense = expenseRows.reduce((s, x) => s + Number(x.amount || 0), 0);
    return {
      income, expense, net: income - expense,
      byType: incomeTypes.map(type => ({ type, amount: incomeRows.filter(x => x.income_type === type).reduce((s, x) => s + Number(x.amount || 0), 0) })),
      byMethod: paymentMethods.map(method => ({ method, amount: incomeRows.filter(x => x.payment_method === method).reduce((s, x) => s + Number(x.amount || 0), 0) }))
    };
  }, [rows]);

  function resetForm() {
    setEditing(null);
    setDirection('income');
    setDescription('');
    setAmount('');
    setIncomeType('بيع');
    setPaymentMethod('كاش');
    setCustomerId('');
    setInvoiceId('');
  }

  function startEdit(row) {
    setEditing(row.id);
    setDirection(row.direction);
    setDescription(row.description);
    setAmount(String(row.amount));
    setIncomeType(row.income_type || 'بيع');
    setPaymentMethod(row.payment_method || 'كاش');
    setCustomerId(row.customer_id ? String(row.customer_id) : '');
    setInvoiceId(row.invoice_id ? String(row.invoice_id) : '');
    setError('');
    setNotice('');
    document.querySelector('.daily-ledger-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function saveEntry(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    const value = Number(amount);
    if (!description.trim()) return setError('اكتب اسم البند.');
    if (!Number.isFinite(value) || value <= 0) return setError('اكتب مبلغًا أكبر من صفر.');
    if (direction === 'income' && linkedType(incomeType)) {
      if (!customerId) return setError('اختر العميل لهذا القسط أو المقدم.');
      if (!invoiceId) return setError('اختر فاتورة العميل التي سيتم خصم المبلغ من رصيدها.');
      const invoice = invoices.find(iv => String(iv.id) === String(invoiceId));
      if (!invoice || String(invoice.customer_id) !== String(customerId)) return setError('الفاتورة المختارة لا تخص العميل المحدد.');
    }
    const linked = direction === 'income' && linkedType(incomeType);
    const payload = {
      entry_date: date,
      direction,
      description: description.trim(),
      amount: Number(value.toFixed(2)),
      income_type: direction === 'income' ? incomeType : null,
      payment_method: direction === 'income' ? paymentMethod : null,
      customer_id: linked ? Number(customerId) : null,
      invoice_id: linked ? Number(invoiceId) : null
    };
    setBusy(true);
    const result = editing
      ? await supabase.from('daily_entries').update(payload).eq('id', editing)
      : await supabase.from('daily_entries').insert(payload);
    setBusy(false);
    if (result.error) { setError(result.error.message); return; }
    setNotice(editing ? 'تم تعديل البند وتحديث دفعة العميل ورصيده.' : linked ? 'تمت إضافة البند وتسجيل الدفعة وخصمها من رصيد العميل.' : 'تمت إضافة البند لليومية.');
    resetForm();
    await Promise.all([loadDay(), loadReferences()]);
  }

  async function removeEntry(id) {
    if (!window.confirm('هل تريد حذف هذا البند؟ إذا كان مرتبطًا بعميل فسيتم حذف الدفعة وإعادة المبلغ إلى رصيده.')) return;
    setError('');
    setNotice('');
    const { error: removeError } = await supabase.from('daily_entries').delete().eq('id', id);
    if (removeError) { setError(removeError.message); return; }
    if (editing === id) resetForm();
    setNotice('تم حذف البند ومزامنة دفعة العميل ورصيده إن وُجدت.');
    await Promise.all([loadDay(), loadReferences()]);
  }

  async function closeDay() {
    setError('');
    setNotice('');
    setBusy(true);
    const payload = {
      entry_date: date,
      income_total: Number(totals.income.toFixed(2)),
      expense_total: Number(totals.expense.toFixed(2)),
      net_total: Number(totals.net.toFixed(2)),
      closed_at: new Date().toISOString()
    };
    const { error: closeError } = await supabase.from('daily_closings').upsert(payload, { onConflict: 'entry_date' });
    setBusy(false);
    if (closeError) { setError(closeError.message); return; }
    setNotice('تم حفظ تقفيلة اليوم. يمكنك الرجوع لأي يوم سابق في أي وقت.');
    await loadDay();
  }

  async function loadReport() {
    setReportLoading(true);
    setError('');
    const start = reportMode === 'month' ? reportMonth + '-01' : reportYear + '-01-01';
    const endDate = reportMode === 'month'
      ? reportMonth + '-' + String(new Date(Number(reportMonth.slice(0, 4)), Number(reportMonth.slice(5, 7)), 0).getDate()).padStart(2, '0')
      : reportYear + '-12-31';
    const { data, error: reportError } = await supabase.from('daily_entries')
      .select('entry_date,direction,description,amount,income_type,payment_method')
      .gte('entry_date', start).lte('entry_date', endDate);
    setReportLoading(false);
    if (reportError) { setError(reportError.message); setReportRows([]); return; }
    setReportRows(data || []);
  }

  useEffect(() => { loadReport(); }, [reportMode, reportMonth, reportYear]);

  const reportTotals = useMemo(() => {
    const incomeRows = reportRows.filter(x => x.direction === 'income');
    const expenseRows = reportRows.filter(x => x.direction === 'expense');
    const income = incomeRows.reduce((s, x) => s + Number(x.amount || 0), 0);
    const expense = expenseRows.reduce((s, x) => s + Number(x.amount || 0), 0);
    const categories = incomeTypes.map(type => ({ type, amount: incomeRows.filter(x => x.income_type === type).reduce((s, x) => s + Number(x.amount || 0), 0) }));
    const months = Array.from({ length: reportMode === 'year' ? 12 : 0 }, (_, i) => {
      const key = reportYear + '-' + String(i + 1).padStart(2, '0');
      const list = reportRows.filter(x => x.entry_date?.slice(0, 7) === key);
      const inc = list.filter(x => x.direction === 'income').reduce((s, x) => s + Number(x.amount || 0), 0);
      const exp = list.filter(x => x.direction === 'expense').reduce((s, x) => s + Number(x.amount || 0), 0);
      const byType = incomeTypes.map(type => list.filter(x => x.direction === 'income' && x.income_type === type).reduce((s, x) => s + Number(x.amount || 0), 0));
      return { key, label: new Date(Number(reportYear), i, 1).toLocaleDateString('ar-EG', { month: 'long' }), income: inc, sale: byType[0], installment: byType[1], down: byType[2], expense: exp, net: inc - exp };
    });
    return { income, expense, net: income - expense, categories, months };
  }, [reportRows, reportMode, reportYear]);

  return <section className="empty-panel daily-ledger" dir="rtl">
    <div className="section-heading"><div><h2>اليومية</h2><p>دفتر مستقل، مع ربط دفعات الأقساط والمقدمات بملف العميل تلقائيًا.</p></div><button type="button" className="refresh-button" onClick={loadDay}>تحديث اليوم</button></div>
    <div className="daily-date-bar"><label>اليوم المختار<input type="date" value={date} onChange={e=>{setDate(e.target.value);resetForm();setNotice('');}}/></label><span className={closing ? 'daily-closed' : 'daily-open'}>{closing ? 'تمت تقفيلة هذا اليوم' : 'اليوم غير مقفول'}</span></div>
    <div className="stat-grid daily-stats">
      <article className="stat"><span>إجمالي المدخول</span><strong>{money(totals.income)} ج</strong></article>
      <article className="stat"><span>إجمالي المصروفات</span><strong>{money(totals.expense)} ج</strong></article>
      <article className="stat"><span>صافي اليوم</span><strong>{money(totals.net)} ج</strong></article>
    </div>
    <div className="daily-breakdown"><div><b>المدخول حسب النوع</b>{totals.byType.map(x=><span key={x.type}>{x.type}: {money(x.amount)} ج</span>)}</div><div><b>المدخول حسب الدفع</b>{totals.byMethod.map(x=><span key={x.method}>{x.method}: {money(x.amount)} ج</span>)}</div></div>
    <form className="inventory-option-panel daily-ledger-form" onSubmit={saveEntry}>
      <h3>{editing ? 'تعديل بند اليومية' : 'إضافة بند جديد'}</h3>
      <div className="daily-direction-tabs"><button type="button" className={direction==='income'?'active':''} onClick={()=>setDirection('income')}>مدخول</button><button type="button" className={direction==='expense'?'active':''} onClick={()=>{setDirection('expense');setCustomerId('');setInvoiceId('');}}>مصروفات</button></div>
      <div className="inventory-form-grid">
        <label>اسم البند<input value={description} onChange={e=>setDescription(e.target.value)} placeholder="مثال: قسط، ريموت، سلك دش، مقدم أجهزة" required/></label>
        <label>المبلغ بالجنيه<input type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="اكتب المبلغ" required/></label>
        {direction==='income' && <><label>نوع المدخول<select value={incomeType} onChange={e=>{setIncomeType(e.target.value);setCustomerId('');setInvoiceId('');}}>{incomeTypes.map(x=><option key={x}>{x}</option>)}</select></label><label>طريقة الدفع<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}>{paymentMethods.map(x=><option key={x}>{x}</option>)}</select></label></>}
        {direction==='income' && linkedType(incomeType) && <div className="daily-customer-fields">
          <label>العميل<select value={customerId} onChange={e=>{setCustomerId(e.target.value);setInvoiceId('');}}><option value="">اختر العميل</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>فاتورة العميل<select value={invoiceId} onChange={e=>setInvoiceId(e.target.value)} disabled={!customerId}><option value="">اختر الفاتورة</option>{selectedCustomerInvoices.map(iv=><option key={iv.id} value={iv.id}>فاتورة {iv.id} · {iv.item || 'بدون وصف'} · المتبقي {money(iv.remain)} ج</option>)}</select></label>
        </div>}
      </div>
      <div className="inventory-actions"><button className="primary" disabled={busy}>{busy?'جارٍ الحفظ...':editing?'حفظ التعديل':'إضافة لليومية'}</button>{editing&&<button type="button" className="refresh-button" onClick={resetForm}>إلغاء التعديل</button>}</div>
      <small className="muted">بنود البيع والمصروفات يدوية ومستقلة. القسط والمقدم فقط يرتبطان بفاتورة العميل ويُسجلان كدفعة واحدة.</small>
    </form>
    {error&&<div className="error">{error}</div>}{notice&&<div className="success">{notice}</div>}
    <div className="daily-entries-heading"><h3>حركات يوم {new Date(date+'T12:00:00').toLocaleDateString('ar-EG',{weekday:'long',year:'numeric',month:'long',day:'numeric'})}</h3><b>{rows.length} بند</b></div>
    {loading?<p className="muted">جارٍ تحميل اليومية...</p>:rows.length?<div className="data-list daily-entries">{rows.map(row=><article className="data-row daily-entry" key={row.id}><div><b>{row.description}</b><small>{row.direction==='income'?'مدخول':'مصروف'}{row.direction==='income'?' · '+row.income_type+' · '+row.payment_method:''}{row.customer_id?' · '+(customers.find(c=>String(c.id)===String(row.customer_id))?.name||'عميل'):''}{row.invoice_id?' · فاتورة '+row.invoice_id:''}</small></div><strong className={row.direction==='income'?'daily-income':'daily-expense'}>{row.direction==='income'?'+':'−'}{money(row.amount)} ج</strong><div className="inventory-actions"><button type="button" className="refresh-button" onClick={()=>startEdit(row)}>تعديل</button><button type="button" className="refresh-button daily-delete" onClick={()=>removeEntry(row.id)}>حذف</button></div></article>)}</div>:<p className="muted">لا توجد بنود مسجلة في هذا اليوم.</p>}
    <div className="daily-close-row"><div><b>تقفيلة اليوم</b><small>{closing?.closed_at ? 'آخر تقفيلة: '+new Date(closing.closed_at).toLocaleString('ar-EG') : 'احفظ إجماليات اليوم عند الانتهاء.'}</small></div><button type="button" className="primary" disabled={busy||loading} onClick={closeDay}>{busy?'جارٍ الحفظ...':closing?'تحديث التقفيلة':'تقفيل اليوم'}</button></div>
    <section className="daily-reports"><div className="section-heading"><div><h3>تقارير اليومية</h3><p>إجماليات شهرية وسنوية تشمل الدفعات المرتبطة بالعملاء مرة واحدة فقط.</p></div><div className="daily-report-switch"><button type="button" className={reportMode==='month'?'active':''} onClick={()=>setReportMode('month')}>شهري</button><button type="button" className={reportMode==='year'?'active':''} onClick={()=>setReportMode('year')}>سنوي</button></div></div>
      {reportMode==='month'?<label className="daily-report-date">اختار الشهر<input type="month" value={reportMonth} onChange={e=>setReportMonth(e.target.value)}/></label>:<label className="daily-report-date">اختار السنة<input type="number" min="2000" max="2100" value={reportYear} onChange={e=>setReportYear(e.target.value)}/></label>}
      {reportLoading?<p className="muted">جارٍ إعداد التقرير...</p>:<><div className="stat-grid daily-stats"><article className="stat"><span>مدخول الفترة</span><strong>{money(reportTotals.income)} ج</strong></article><article className="stat"><span>المصروفات</span><strong>{money(reportTotals.expense)} ج</strong></article><article className="stat"><span>الصافي</span><strong>{money(reportTotals.net)} ج</strong></article></div>
        <div className="daily-breakdown"><div><b>تفصيل المدخول</b>{reportTotals.categories.map(x=><span key={x.type}>{x.type}: {money(x.amount)} ج</span>)}</div><div><b>طرق الدفع</b>{paymentMethods.map(method=><span key={method}>{method}: {money(reportRows.filter(x=>x.direction==='income'&&x.payment_method===method).reduce((s,x)=>s+Number(x.amount||0),0))} ج</span>)}</div></div>
        {reportMode==='year'&&<div className="daily-report-table-wrap"><table className="daily-report-table"><thead><tr><th>الشهر</th><th>بيع</th><th>قسط</th><th>مقدم</th><th>إجمالي المدخول</th><th>مصروفات</th><th>الصافي</th></tr></thead><tbody>{reportTotals.months.map(m=><tr key={m.key}><td>{m.label}</td><td>{money(m.sale)}</td><td>{money(m.installment)}</td><td>{money(m.down)}</td><td>{money(m.income)}</td><td>{money(m.expense)}</td><td>{money(m.net)}</td></tr>)}</tbody></table></div>}
      </>}
    </section>
  </section>;
}
