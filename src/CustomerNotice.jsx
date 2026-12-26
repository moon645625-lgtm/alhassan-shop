import React, { useEffect, useMemo, useState } from 'react';

const fmt = n => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const dateLabel = value => value
  ? new Date(value + 'T12:00:00').toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' })
  : '—';

export default function CustomerNotice({ supabase, customer, rows = [], onChanged }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [showTrackingForm, setShowTrackingForm] = useState(false);
  const [sentDate, setSentDate] = useState(today());
  const [trackingNumber, setTrackingNumber] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [currentNoticeId, setCurrentNoticeId] = useState(null);
  const invoiceRows = useMemo(() => rows.filter(x => Number(x.overdue) > 0.005), [rows]);
  const latest = history[0] || null;

  async function loadHistory() {
    if (!customer?.id) return;
    setLoadingHistory(true);
    setHistoryError('');
    const { data, error } = await supabase.from('customer_notices')
      .select('id,sent_date,tracking_number,created_at')
      .eq('customer_id', customer.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
    if (error) setHistoryError(error.message);
    else setHistory(data || []);
    setLoadingHistory(false);
  }

  async function createNotice() {
    setSaveError('');
    const amount = invoiceRows.reduce((sum, row) => sum + Number(row.overdue || 0), 0);
    const { data, error } = await supabase.from('customer_notices').insert({
      customer_id: customer.id,
      invoice_ids: invoiceRows.map(x => Number(x.invoiceId)),
      notice_date: today(),
      amount
    }).select('id').single();
    if (error) { setSaveError('تعذر حفظ الإنذار في السجل: ' + error.message); return; }
    setCurrentNoticeId(data.id);
    setOpen(true);
    setShowTrackingForm(false);
    await loadHistory();
    onChanged?.();
  }

  useEffect(() => { loadHistory(); }, [customer?.id]);

  async function saveTracking(e) {
    e.preventDefault();
    setSaveError('');
    if (!sentDate || !trackingNumber.trim()) {
      setSaveError('أدخل تاريخ الإرسال ورقم التتبع.');
      return;
    }
    setSaving(true);
    if (!currentNoticeId) { setSaving(false); setSaveError('لم يتم العثور على سجل الإنذار. أغلق المعاينة وأنشئ الإنذار من جديد.'); return; }
    const { error } = await supabase.from('customer_notices').update({
      sent_date: sentDate,
      tracking_number: trackingNumber.trim()
    }).eq('id', currentNoticeId);
    setSaving(false);
    if (error) {
      setSaveError(error.message);
      return;
    }
    setTrackingNumber('');
    setShowTrackingForm(false);
    await loadHistory();
    onChanged?.();
  }

  return <div className="customer-notice-control" onClick={e => e.stopPropagation()}>
    <button type="button" className="refresh-button" onClick={createNotice}>
      إنشاء إنذار
    </button>
    {latest && <small className="notice-sent-status">{latest.sent_date ? 'تم إرسال إنذار بتاريخ ' + dateLabel(latest.sent_date) + ' · تتبع: ' + latest.tracking_number : 'يوجد إنذار لم يتم تسجيل إرساله بعد'}</small>}
    {open && <div className="notice-modal-backdrop" role="dialog" aria-modal="true" aria-label="معاينة إنذار العميل">
      <div className="notice-modal">
        <div className="notice-modal-toolbar">
          <b>معاينة الإنذار</b>
          <div>
            <button type="button" className="primary" onClick={() => window.print()}>طباعة / حفظ PDF</button>
            <button type="button" className="refresh-button" onClick={() => setOpen(false)}>إغلاق</button>
          </div>
        </div>
        <article className="notice-paper" dir="rtl">
          <header className="notice-letterhead">
            <h2>معرض أبو حسام</h2>
            <h3>للأجهزة الكهربائية</h3>
            <p>بيع بالتقسيط • خدمة ما بعد البيع</p>
          </header>
          <h1 className="notice-title">إنذار بمطالبة بسداد مستحقات</h1>
          <div className="notice-recipient">
            <p><b>السيد/ة:</b> {customer?.name || '........................................'}</p>
            <p><b>العنوان:</b> {customer?.address?.trim() || '............................................................'}</p>
          </div>
          <p className="notice-body">تحية طيبة وبعد، ننذركم بضرورة سداد الأقساط المستحقة والمتأخرة المبينة بالجدول التالي، وذلك خلال سبعة أيام من تاريخ استلام هذا الإنذار.</p>
          <table className="notice-table">
            <thead><tr><th>رقم الفاتورة</th><th>المبلغ المتأخر</th><th>إجمالي المتبقي</th></tr></thead>
            <tbody>{invoiceRows.map(row => <tr key={row.invoiceId}>
              <td>{row.invoiceId}</td><td>{fmt(row.overdue)} جنيه</td><td>{fmt(row.remaining)} جنيه</td>
            </tr>)}
            {!invoiceRows.length && <tr><td colSpan="3">لا توجد مبالغ متأخرة مسجلة.</td></tr>}
          </tbody></table>
          <div className="notice-warning">يرجى التكرم بالسداد أو مراجعة المعرض خلال المدة المحددة، وإلا سنضطر لاتخاذ الإجراءات القانونية اللازمة للمطالبة بكامل مستحقاتنا.</div>
          <footer className="notice-signatures">
            <div>التاريخ: {dateLabel(today())}</div>
            <div className="notice-signature">التوقيع والختم<br/><span>....................................</span></div>
          </footer>
        </article>
        <section className="notice-tracking-panel">
          <div className="section-heading">
            <div><b>تسجيل إرسال الإنذار بالبريد</b><p>سجّل البيانات بعد إرسال الخطاب فعليًا.</p></div>
            <button type="button" className="refresh-button" onClick={() => setShowTrackingForm(v => !v)}>{showTrackingForm ? 'إلغاء' : 'تسجيل الإرسال'}</button>
          </div>
          {showTrackingForm && <form className="notice-tracking-form" onSubmit={saveTracking}>
            <label>تاريخ الإرسال<input type="date" value={sentDate} onChange={e => setSentDate(e.target.value)} required /></label>
            <label>رقم التتبع البريدي<input value={trackingNumber} onChange={e => setTrackingNumber(e.target.value)} placeholder="أدخل رقم التتبع" required /></label>
            <button type="submit" className="primary" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ سجل الإرسال'}</button>
            {saveError && <p className="error">{saveError}</p>}
          </form>}
          {historyError && <p className="error">تعذر تحميل سجل الإنذارات: {historyError}</p>}
          {loadingHistory ? <p className="muted">جارٍ تحميل سجل الإنذارات...</p> : history.length > 0 && <div className="notice-history">
            {history.map(item => <div key={item.id}><b>تم إرسال إنذار</b> بتاريخ {dateLabel(item.sent_date)} · رقم التتبع: {item.tracking_number}</div>)}
          </div>}
        </section>
      </div>
    </div>}
  </div>;
}
