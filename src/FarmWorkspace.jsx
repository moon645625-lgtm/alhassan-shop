import React, { useEffect, useMemo, useState } from 'react';

const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const money = value => Number(value || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const labels = { rent: 'إيجار الأرض', expense: 'مصروفات الأرض والمحصول', revenue: 'إيراد بيع المحصول' };

export default function FarmWorkspace({ supabase }) {
  const [rows, setRows] = useState([]);
  const [mode, setMode] = useState('month');
  const [period, setPeriod] = useState(today().slice(0, 7));
  const [date, setDate] = useState(today());
  const [type, setType] = useState('expense');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const range = useMemo(() => {
    if (mode === 'month') {
      const [y, m] = period.split('-').map(Number);
      return { start: period + '-01', end: period + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0') };
    }
    return { start: period + '-01-01', end: period + '-12-31' };
  }, [mode, period]);

  async function load() {
    setLoading(true);
    setError('');
    const { data, error: readError } = await supabase.from('farm_entries')
      .select('id,entry_date,entry_type,category,description,amount,feddans,created_at')
      .gte('entry_date', range.start).lte('entry_date', range.end)
      .order('entry_date', { ascending: false }).order('id', { ascending: false });
    if (readError) {
      setError('تعذر تحميل دفتر الأرض. تأكد من تنفيذ SQL إنشاء جدول farm_entries: ' + readError.message);
      setRows([]);
    } else setRows(data || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, [range.start, range.end]);

  const totals = useMemo(() => {
    const sum = key => rows.filter(x => x.entry_type === key).reduce((s, x) => s + Number(x.amount || 0), 0);
    const rent = sum('rent');
    const expenses = sum('expense');
    const revenue = sum('revenue');
    return { rent, expenses, revenue, net: revenue - rent - expenses };
  }, [rows]);

  function reset() {
    setEditing(null); setDate(today()); setType('expense');
    setCategory(''); setDescription(''); setAmount('');
  }

  function edit(row) {
    setEditing(row.id); setDate(row.entry_date); setType(row.entry_type);
    setCategory(row.category || ''); setDescription(row.description || '');
    setAmount(String(row.amount)); setError(''); setNotice('');
    document.querySelector('.farm-entry-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function save(e) {
    e.preventDefault();
    setError(''); setNotice('');
    const value = Number(amount);
    if (!description.trim()) return setError('اكتب بيان الحركة.');
    if (!Number.isFinite(value) || value <= 0) return setError('أدخل مبلغًا أكبر من صفر.');
    const payload = {
      entry_date: date, entry_type: type, category: category.trim() || null,
      description: description.trim(), amount: Number(value.toFixed(2)), feddans: 10
    };
    setBusy(true);
    const result = editing
      ? await supabase.from('farm_entries').update(payload).eq('id', editing)
      : await supabase.from('farm_entries').insert(payload);
    setBusy(false);
    if (result.error) { setError(result.error.message); return; }
    setNotice(editing ? 'تم تعديل الحركة.' : 'تم تسجيل الحركة في دفتر الأرض فقط.');
    reset();
    await load();
  }

  async function remove(row) {
    if (!window.confirm('حذف الحركة «' + row.description + '» من دفتر الأرض؟')) return;
    setError(''); setNotice('');
    const { error: deleteError } = await supabase.from('farm_entries').delete().eq('id', row.id);
    if (deleteError) { setError(deleteError.message); return; }
    setNotice('تم حذف الحركة من دفتر الأرض.');
    if (editing === row.id) reset();
    await load();
  }

  return <section className="empty-panel" dir="rtl">
    <div className="section-heading">
      <div><h2>🌾 الأرض الزراعية</h2><p>دفتر مالي مستقل لأرض مساحتها 10 أفدنة، منفصل عن مبيعات المحل والخزينة واليومية.</p></div>
      <button type="button" className="refresh-button" onClick={load}>تحديث</button>
    </div>
    <div className="daily-date-bar">
      <label>نوع التقرير<select value={mode} onChange={e => { const next = e.target.value; setPeriod(old => next === 'year' ? old.slice(0, 4) : (old.length === 4 ? old + '-01' : old)); setMode(next); }}><option value="month">شهري</option><option value="year">سنوي</option></select></label>
      <label>{mode === 'month' ? 'الشهر' : 'السنة'}<input type={mode === 'month' ? 'month' : 'number'} min={mode === 'year' ? '2000' : undefined} max={mode === 'year' ? '2100' : undefined} value={period} onChange={e => setPeriod(e.target.value)} /></label>
      <span className="daily-open">المساحة: 10 أفدنة</span>
    </div>
    <div className="stat-grid daily-stats">
      <article className="stat"><span>إيجار الأرض</span><strong>{money(totals.rent)} ج</strong></article>
      <article className="stat"><span>مصروفات الأرض والمحصول</span><strong>{money(totals.expenses)} ج</strong></article>
      <article className="stat"><span>إيراد بيع المحصول</span><strong>{money(totals.revenue)} ج</strong></article>
      <article className="stat"><span>صافي ربح الأرض</span><strong>{money(totals.net)} ج</strong></article>
    </div>
    <form className="inventory-option-panel farm-entry-form" onSubmit={save}>
      <h3>{editing ? 'تعديل حركة الأرض' : 'إضافة حركة جديدة'}</h3>
      <div className="inventory-form-grid">
        <label>نوع الحركة<select value={type} onChange={e => setType(e.target.value)}><option value="rent">إيجار 10 أفدنة</option><option value="expense">مصروفات الأرض والمحصول</option><option value="revenue">إيراد بيع المحصول</option></select></label>
        <label>التاريخ<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
        <label>التصنيف<input value={category} onChange={e => setCategory(e.target.value)} placeholder={type === 'rent' ? 'مثال: إيجار الموسم' : type === 'expense' ? 'مثال: تقاوي، سماد، ري، عمالة' : 'مثال: بيع قمح، ذرة'} /></label>
        <label>المبلغ بالجنيه<input type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required placeholder="اكتب المبلغ" /></label>
        <label style={{gridColumn:'1/-1'}}>البيان<input value={description} onChange={e => setDescription(e.target.value)} required placeholder="اكتب تفاصيل الحركة" /></label>
      </div>
      <div className="inventory-actions"><button className="primary" disabled={busy}>{busy ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديل' : 'إضافة الحركة'}</button>{editing && <button type="button" className="refresh-button" onClick={reset}>إلغاء</button>}</div>
    </form>
    {error && <div className="error">{error}</div>}{notice && <div className="success">{notice}</div>}
    <div className="daily-entries-heading"><h3>حركات الأرض خلال الفترة</h3><b>{rows.length} حركة</b></div>
    {loading ? <p className="muted">جارٍ تحميل الحركات...</p> : rows.length ? <div className="data-list daily-entries">
      {rows.map(row => <article className="data-row daily-entry" key={row.id}>
        <div><b>{row.description}</b><small>{labels[row.entry_type]}{row.category ? ' · ' + row.category : ''} · {new Date(row.entry_date + 'T12:00:00').toLocaleDateString('ar-EG')}</small></div>
        <strong className={row.entry_type === 'revenue' ? 'daily-income' : 'daily-expense'}>{row.entry_type === 'revenue' ? '+' : '−'}{money(row.amount)} ج</strong>
        <div className="inventory-actions"><button type="button" className="refresh-button" onClick={() => edit(row)}>تعديل</button><button type="button" className="refresh-button daily-delete" onClick={() => remove(row)}>حذف</button></div>
      </article>)}
    </div> : <p className="muted">لا توجد حركات مسجلة في هذه الفترة.</p>}
    <small className="muted">كل حركة هنا تُحفظ في جدول مستقل ولا تُضاف إلى cash أو daily_entries أو تقارير المحل.</small>
  </section>;
}
