import React, { useEffect, useMemo, useState } from 'react';

const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const money = value => Number(value || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const typeLabels = { rent: 'إيجار الأرض', expense: 'مصروفات الزراعة والحصاد', revenue: 'مبيعات المحصول' };

export default function FarmWorkspace({ supabase }) {
  const [projects, setProjects] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [projectForm, setProjectForm] = useState(false);
  const [projectEditing, setProjectEditing] = useState(null);
  const [crop, setCrop] = useState('');
  const [season, setSeason] = useState('');
  const [area, setArea] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [entryEditing, setEntryEditing] = useState(null);
  const [date, setDate] = useState(today());
  const [type, setType] = useState('expense');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [activeTab, setActiveTab] = useState('all');

  const selected = projects.find(p => String(p.id) === String(selectedId)) || null;

  async function loadProjects(preferredId) {
    const { data, error: e } = await supabase.from('farm_projects')
      .select('id,crop_name,season_name,area_feddans,start_date,notes,created_at')
      .order('created_at', { ascending: false });
    if (e) { setError('تعذر تحميل الزراعات: ' + e.message); setProjects([]); return; }
    const list = data || [];
    setProjects(list);
    const wanted = preferredId ?? selectedId;
    if (wanted && list.some(p => String(p.id) === String(wanted))) setSelectedId(String(wanted));
    else if (list.length) setSelectedId(String(list[0].id));
    else setSelectedId('');
  }

  async function loadEntries(projectId) {
    if (!projectId) { setRows([]); setLoading(false); return; }
    setLoading(true);
    const { data, error: e } = await supabase.from('farm_entries')
      .select('id,project_id,entry_date,entry_type,category,description,amount,created_at')
      .eq('project_id', projectId)
      .order('entry_date', { ascending: false }).order('id', { ascending: false });
    if (e) { setError('تعذر تحميل حسابات الزراعة: ' + e.message); setRows([]); }
    else setRows(data || []);
    setLoading(false);
  }

  useEffect(() => { loadProjects(); }, []);
  useEffect(() => { if (selectedId) loadEntries(selectedId); else { setRows([]); setLoading(false); } }, [selectedId]);

  const visibleRows = useMemo(() => rows.filter(row => {
    const words = (row.category || '') + ' ' + (row.description || '');
    if (activeTab === 'all') return true;
    if (activeTab === 'rent') return row.entry_type === 'rent';
    if (activeTab === 'sales') return row.entry_type === 'revenue';
    if (activeTab === 'harvest') return row.entry_type === 'expense' && /حصاد|نقل المحصول|فرز المحصول/.test(words);
    if (activeTab === 'planting') return row.entry_type === 'expense' && !/حصاد|نقل المحصول|فرز المحصول/.test(words);
    return true;
  }), [rows, activeTab]);

  const totals = useMemo(() => {
    const sum = key => rows.filter(x => x.entry_type === key).reduce((s, x) => s + Number(x.amount || 0), 0);
    const rent = sum('rent'), expenses = sum('expense'), revenue = sum('revenue');
    const harvest = rows.filter(x => x.entry_type === 'expense' && /حصاد|نقل المحصول|فرز المحصول/.test((x.category || '') + ' ' + (x.description || ''))).reduce((s, x) => s + Number(x.amount || 0), 0);
    return { rent, expenses, harvest, planting: expenses - harvest, revenue, net: revenue - rent - expenses };
  }, [rows]);

  function clearProjectForm() {
    setProjectForm(false); setProjectEditing(null); setCrop(''); setSeason('');
    setArea(''); setStartDate(today()); setNotes('');
  }
  function editProject(p) {
    setProjectEditing(p.id); setCrop(p.crop_name); setSeason(p.season_name || '');
    setArea(String(p.area_feddans)); setStartDate(p.start_date || today());
    setNotes(p.notes || ''); setProjectForm(true); setError(''); setNotice('');
  }
  async function saveProject(e) {
    e.preventDefault(); setError(''); setNotice('');
    const feddans = Number(area);
    if (!crop.trim()) return setError('اكتب اسم المحصول.');
    if (!Number.isFinite(feddans) || feddans <= 0) return setError('أدخل مساحة صحيحة بالفدان.');
    setBusy(true);
    const payload = { crop_name: crop.trim(), season_name: season.trim() || null, area_feddans: feddans, start_date: startDate, notes: notes.trim() || null };
    const result = projectEditing
      ? await supabase.from('farm_projects').update(payload).eq('id', projectEditing).select('id').single()
      : await supabase.from('farm_projects').insert(payload).select('id').single();
    setBusy(false);
    if (result.error) return setError(result.error.message);
    const id = result.data?.id || projectEditing;
    clearProjectForm(); setNotice('تم حفظ بيانات الزراعة.'); await loadProjects(id);
  }

  async function deleteProject() {
    if (!selected) return;
    if (!window.confirm('حذف زراعة «' + selected.crop_name + '»؟ لا يمكن حذفها إذا كان لها أي مصروفات أو مبيعات مسجلة.')) return;
    setError(''); setNotice('');
    const { count, error: checkError } = await supabase.from('farm_entries').select('id', { count: 'exact', head: true }).eq('project_id', selected.id);
    if (checkError) return setError(checkError.message);
    if (count) return setError('لا يمكن حذف الزراعة وبداخلها حركات. احذف الحركات أولاً.');
    const { error: e } = await supabase.from('farm_projects').delete().eq('id', selected.id);
    if (e) return setError(e.message);
    setNotice('تم حذف سجل الزراعة.'); await loadProjects('');
  }

  function clearEntry() {
    setEntryEditing(null); setDate(today()); setType('expense');
    setCategory(''); setDescription(''); setAmount('');
  }
  function editEntry(row) {
    setEntryEditing(row.id); setDate(row.entry_date); setType(row.entry_type);
    setCategory(row.category || ''); setDescription(row.description || '');
    setAmount(String(row.amount)); setError(''); setNotice('');
    document.querySelector('.farm-entry-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  async function saveEntry(e) {
    e.preventDefault(); setError(''); setNotice('');
    const value = Number(amount);
    if (!selectedId) return setError('اختار زراعة أو أضف زراعة جديدة أولاً.');
    if (!description.trim()) return setError('اكتب بيان الحركة.');
    if (!Number.isFinite(value) || value <= 0) return setError('أدخل مبلغًا أكبر من صفر.');
    setBusy(true);
    const payload = { project_id: Number(selectedId), entry_date: date, entry_type: type, category: category.trim() || null, description: description.trim(), amount: Number(value.toFixed(2)), feddans: Number(selected?.area_feddans || 1) };
    const result = entryEditing
      ? await supabase.from('farm_entries').update(payload).eq('id', entryEditing)
      : await supabase.from('farm_entries').insert(payload);
    setBusy(false);
    if (result.error) return setError(result.error.message);
    setNotice(entryEditing ? 'تم تعديل الحركة.' : 'تمت إضافة الحركة للزراعة المحددة.');
    clearEntry(); await loadEntries(selectedId);
  }
  async function deleteEntry(row) {
    if (!window.confirm('حذف «' + row.description + '» من حسابات هذه الزراعة؟')) return;
    const { error: e } = await supabase.from('farm_entries').delete().eq('id', row.id);
    if (e) return setError(e.message);
    setNotice('تم حذف الحركة.'); if (entryEditing === row.id) clearEntry(); await loadEntries(selectedId);
  }

  return <section className="empty-panel" dir="rtl">
    <div className="section-heading">
      <div><h2>🌾 دفتر الأرض الزراعية</h2><p>كل محصول وموسم له حساب مستقل، بعيدًا عن خزينة المحل واليومية.</p></div>
      <button type="button" className="primary" onClick={() => { clearProjectForm(); setProjectForm(true); }}>＋ إضافة زراعة</button>
    </div>

    {projectForm && <form className="inventory-option-panel" onSubmit={saveProject}>
      <h3>{projectEditing ? 'تعديل بيانات الزراعة' : 'إنشاء سجل زراعة جديد'}</h3>
      <div className="inventory-form-grid">
        <label>اسم المحصول<input value={crop} onChange={e => setCrop(e.target.value)} placeholder="مثال: بطاطس" required /></label>
        <label>الموسم / السنة<input value={season} onChange={e => setSeason(e.target.value)} placeholder="مثال: شتاء 2026" /></label>
        <label>المساحة بالفدان<input type="number" min="0.01" step="0.01" value={area} onChange={e => setArea(e.target.value)} placeholder="مثال: 1" required /></label>
        <label>تاريخ بداية الزراعة<input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required /></label>
        <label style={{gridColumn:'1/-1'}}>ملاحظات<textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="اختياري" /></label>
      </div>
      <div className="inventory-actions"><button className="primary" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ الزراعة'}</button><button type="button" className="refresh-button" onClick={clearProjectForm}>إلغاء</button></div>
    </form>}

    {projects.length > 0 && <div className="farm-crop-grid">{projects.map(p => <button type="button" key={p.id} className={'farm-crop-card' + (String(p.id) === String(selectedId) ? ' active' : '')} onClick={() => { setSelectedId(String(p.id)); clearEntry(); setActiveTab('all'); }}><span className="farm-crop-icon">🌱</span><b>{p.crop_name}</b><span>{p.season_name || 'موسم غير محدد'}</span><strong>{money(p.area_feddans)} فدان</strong></button>)}</div>}

    {selected && <>
      <div className="section-heading"><div><h3>حساب {selected.crop_name}{selected.season_name ? ' — ' + selected.season_name : ''}</h3><p>المساحة: {money(selected.area_feddans)} فدان · بداية الزراعة: {selected.start_date || '—'}</p></div><div className="inventory-actions"><button type="button" className="refresh-button" onClick={() => editProject(selected)}>تعديل بيانات الزراعة</button><button type="button" className="refresh-button daily-delete" onClick={deleteProject}>حذف الزراعة</button></div></div>
      <div className="stat-grid daily-stats">
        <article className="stat"><span>إيجار الأرض</span><strong>{money(totals.rent)} ج</strong></article>
        <article className="stat"><span>مستلزمات ومصروفات الزراعة</span><strong>{money(totals.planting)} ج</strong></article>
        <article className="stat"><span>مصاريف الحصاد</span><strong>{money(totals.harvest)} ج</strong></article>
        <article className="stat"><span>إيراد البيع</span><strong>{money(totals.revenue)} ج</strong></article>
        <article className="stat"><span>صافي الربح / الخسارة</span><strong>{money(totals.net)} ج</strong></article>
      </div>
      <div className="farm-ledger-tabs">{[{id:'all',label:'كل البنود'},{id:'rent',label:'الإيجار'},{id:'planting',label:'مستلزمات الزراعة'},{id:'harvest',label:'الحصاد'},{id:'sales',label:'المبيعات'}].map(tab => <button type="button" key={tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>{tab.label}</button>)}</div>
      <form className="inventory-option-panel farm-entry-form" onSubmit={saveEntry}>
        <h3>{entryEditing ? 'تعديل بند مسجل' : 'إضافة بند للحساب'}</h3>
        <div className="inventory-form-grid">
          <label>نوع البند<select value={type} onChange={e => setType(e.target.value)}><option value="rent">إيجار الأرض</option><option value="expense">مصروفات الزراعة والحصاد</option><option value="revenue">بيع المحصول / إيراد</option></select></label>
          <label>التاريخ<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
          <label>تصنيف البند<input list="farm-category-options" value={category} onChange={e => setCategory(e.target.value)} placeholder={type === 'rent' ? 'إيجار الفدان' : type === 'revenue' ? 'بيع لتاجر / دفعة بيع' : 'تقاوي، سماد، ري، عمالة، حصاد'} /><datalist id="farm-category-options"><option value="إيجار الأرض"/><option value="التقاوي"/><option value="السماد"/><option value="الري"/><option value="المبيدات"/><option value="العمالة"/><option value="مصاريف الحصاد"/><option value="نقل المحصول"/><option value="بيع المحصول"/></datalist></label>
          <label>المبلغ بالجنيه<input type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required placeholder="اكتب المبلغ" /></label>
          <label style={{gridColumn:'1/-1'}}>التفاصيل<input value={description} onChange={e => setDescription(e.target.value)} required placeholder="مثال: ثمن تقاوي البطاطس" /></label>
        </div>
        <div className="inventory-actions"><button className="primary" disabled={busy}>{busy ? 'جارٍ الحفظ...' : entryEditing ? 'حفظ التعديل' : 'إضافة البند'}</button>{entryEditing && <button type="button" className="refresh-button" onClick={clearEntry}>إلغاء</button>}</div>
      </form>
      <div className="daily-entries-heading"><h3>{activeTab === 'all' ? 'كل بنود الزراعة' : activeTab === 'rent' ? 'بنود الإيجار' : activeTab === 'planting' ? 'مستلزمات الزراعة' : activeTab === 'harvest' ? 'مصاريف الحصاد' : 'مبيعات المحصول'}</h3><b>{visibleRows.length} بند</b></div>
      {loading ? <p className="muted">جارٍ تحميل البنود...</p> : visibleRows.length ? <div className="data-list daily-entries">
        {visibleRows.map(row => <article className="data-row daily-entry" key={row.id}>
          <div><b>{row.description}</b><small>{typeLabels[row.entry_type]}{row.category ? ' · ' + row.category : ''} · {new Date(row.entry_date + 'T12:00:00').toLocaleDateString('ar-EG')}</small></div>
          <strong className={row.entry_type === 'revenue' ? 'daily-income' : 'daily-expense'}>{row.entry_type === 'revenue' ? '+' : '−'}{money(row.amount)} ج</strong>
          <div className="inventory-actions"><button type="button" className="refresh-button" onClick={() => editEntry(row)}>تعديل</button><button type="button" className="refresh-button daily-delete" onClick={() => deleteEntry(row)}>حذف</button></div>
        </article>)}
      </div> : <p className="muted">لا توجد بنود في هذا التصنيف حتى الآن.</p>}
    </>}
    {!projects.length && !projectForm && <p className="muted">لا توجد زراعات مسجلة. اضغط «إضافة زراعة» لبدء أول محصول.</p>}
    {error && <div className="error">{error}</div>}{notice && <div className="success">{notice}</div>}
    <small className="muted">كل زراعة مستقلة بحساباتها، ويمكن إضافة أكثر من إيجار أو مصروف أو عملية بيع وتعديل أو حذف كل بند على حدة.</small>
  </section>;
}
