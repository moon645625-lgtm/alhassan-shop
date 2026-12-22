import React, { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { LogIn, LogOut, Package, Users, ShoppingCart, Settings, AlertCircle, ShieldCheck } from 'lucide-react';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;


function InvoiceWorkspace({ mode }) {
  const purchase = mode === 'purchase';
  const [stocks, setStocks] = useState([]);
  const [partners, setPartners] = useState([]);
  const [partnerId, setPartnerId] = useState('');
  const [department, setDepartment] = useState('أجهزة كهربائية');
  const [paid, setPaid] = useState('0');
  const [selectedStock, setSelectedStock] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);

  async function loadData() {
    setProblem('');
    const stockRequest = supabase.from('stock').select('id,name,cat,qty,buy,sell').order('name');
    const partnerRequest = purchase
      ? supabase.from('suppliers').select('id,name,phone').order('name')
      : supabase.from('customers').select('id,name,phone').order('name');
    const [{ data: stockData, error: stockError }, { data: partnerData, error: partnerError }] = await Promise.all([stockRequest, partnerRequest]);
    if (stockError || partnerError) {
      setProblem(stockError?.message || partnerError?.message || 'تعذر تحميل البيانات.');
      return;
    }
    setStocks(stockData || []);
    setPartners(partnerData || []);
  }
  useEffect(() => { loadData(); }, [mode]);

  async function addSupplier(e) {
    e.preventDefault();
    setProblem(''); setMessage('');
    const name = supplierName.trim();
    const phone = supplierPhone.trim();
    if (!name) { setProblem('اكتب اسم المورد.'); return; }
    setSavingSupplier(true);
    try {
      const { data, error } = await supabase
        .from('suppliers')
        .insert({ name, phone: phone || null })
        .select('id,name,phone')
        .single();
      if (error) throw error;
      setPartners(old => [...old, data].sort((a,b) => a.name.localeCompare(b.name, 'ar')));
      setPartnerId(String(data.id));
      setSupplierName(''); setSupplierPhone('');
      setShowSupplierForm(false);
      setMessage('تم حفظ المورد وإضافته إلى قائمة الموردين.');
    } catch (err) {
      setProblem(err?.message || 'تعذر حفظ المورد. تحقق من صلاحيات جدول suppliers.');
    } finally { setSavingSupplier(false); }
  }

  function addLine() {
    setProblem(''); setMessage('');
    const stock = stocks.find(x => String(x.id) === String(selectedStock));
    const q = Number(quantity), p = Number(unitPrice);
    if (!stock) return setProblem('اختر صنفًا من المخزون.');
    if (!Number.isInteger(q) || q <= 0) return setProblem('الكمية يجب أن تكون عددًا صحيحًا أكبر من صفر.');
    if (!Number.isFinite(p) || p < 0) return setProblem('أدخل سعرًا صحيحًا للصنف.');
    if (!purchase && q > Number(stock.qty)) return setProblem('الكمية المطلوبة أكبر من المتاح في المخزون.');
    setLines(old => [...old, { stock_id: stock.id, product_name: stock.name, quantity: q, unit_price: p }]);
    setSelectedStock(''); setQuantity('1'); setUnitPrice('');
  }
  const total = lines.reduce((sum, x) => sum + x.quantity * x.unit_price, 0);
  const paidNumber = Number(paid || 0);

  async function saveInvoice() {
    setProblem(''); setMessage('');
    if (!partnerId) return setProblem(purchase ? 'اختر المورد.' : 'اختر العميل.');
    if (!lines.length) return setProblem('أضف صنفًا واحدًا على الأقل.');
    if (!Number.isFinite(paidNumber) || paidNumber < 0 || paidNumber > total) return setProblem('المبلغ المدفوع غير صحيح أو أكبر من الإجمالي.');
    setBusy(true);
    try {
      const rpcName = purchase ? 'create_purchase_invoice' : 'create_sale_invoice';
      const args = purchase
        ? { p_supplier_id: Number(partnerId), p_paid: paidNumber, p_items: lines.map(x => ({ stock_id: Number(x.stock_id), quantity: x.quantity, buy_price: x.unit_price })) }
        : { p_customer_id: Number(partnerId), p_department: department, p_paid: paidNumber, p_items: lines.map(x => ({ stock_id: Number(x.stock_id), quantity: x.quantity, price: x.unit_price })) };
      const { data, error: rpcError } = await supabase.rpc(rpcName, args);
      if (rpcError) throw rpcError;
      const result = Array.isArray(data) ? data[0] : data;
      setMessage(`تم حفظ الفاتورة بنجاح. رقم الفاتورة: ${result?.invoice_id ?? '—'} | الإجمالي: ${Number(result?.total ?? total).toFixed(2)} | المتبقي: ${Number(result?.remaining ?? total-paidNumber).toFixed(2)} جنيه`);
      setLines([]); setPaid('0'); setPartnerId('');
      await loadData();
    } catch (err) {
      setProblem(err?.message || 'تعذر حفظ الفاتورة. راجع البيانات وحاول مرة أخرى.');
    } finally { setBusy(false); }
  }

  return <section className="empty-panel invoice-workspace">
    <div className="section-heading"><div><h2>{purchase ? 'فاتورة شراء من تاجر' : 'فاتورة بيع للعميل'}</h2><p>أضف الأصناف والأسعار ثم احفظ الفاتورة.</p></div><button className="refresh-button" onClick={loadData}>تحديث الأصناف</button></div>
    <div className="invoice-fields">
      <label>{purchase ? 'المورد' : 'العميل'}<select value={partnerId} onChange={e=>setPartnerId(e.target.value)}>
        <option value="">اختر {purchase ? 'المورد' : 'العميل'}</option>
        {partners.map(p=><option key={p.id} value={p.id}>{p.name}{p.phone ? ' - '+p.phone : ''}</option>)}
      </select></label>
      {!purchase && <label>القسم<select value={department} onChange={e=>setDepartment(e.target.value)}>
        <option>أجهزة كهربائية</option><option>أدوات منزلية</option><option>مفروشات</option>
      </select></label>}
    </div>
    {purchase && <div className="supplier-create">
      <button className="refresh-button" type="button" onClick={()=>{setShowSupplierForm(v=>!v);setProblem('');}}>{showSupplierForm ? 'إغلاق إضافة مورد' : '+ إضافة مورد جديد'}</button>
      {showSupplierForm && <form className="supplier-form" onSubmit={addSupplier}>
        <label>اسم المورد<input value={supplierName} onChange={e=>setSupplierName(e.target.value)} placeholder="اكتب اسم المورد" required /></label>
        <label>رقم التليفون<input type="tel" value={supplierPhone} onChange={e=>setSupplierPhone(e.target.value)} placeholder="رقم التليفون (اختياري)" /></label>
        <button className="primary" type="submit" disabled={savingSupplier}>{savingSupplier ? 'جارٍ الحفظ...' : 'حفظ المورد'}</button>
      </form>}
    </div>}
    <div className="invoice-add-line">
      <label>الصنف<select value={selectedStock} onChange={e=>{setSelectedStock(e.target.value);const s=stocks.find(x=>String(x.id)===e.target.value);setUnitPrice(s ? String(purchase ? s.buy ?? '' : s.sell ?? '') : '');}}>
        <option value="">اختر صنفًا</option>{stocks.map(s=><option key={s.id} value={s.id}>{s.name} — المتاح: {s.qty}</option>)}
      </select></label>
      <label>الكمية<input type="number" min="1" step="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
      <label>سعر الوحدة<input type="number" min="0" step="0.01" value={unitPrice} onChange={e=>setUnitPrice(e.target.value)} placeholder="السعر بالجنيه"/></label>
      <button className="primary add-line-button" type="button" onClick={addLine}>إضافة الصنف</button>
    </div>
    <div className="invoice-lines">
      {lines.length ? lines.map((line,i)=><div className="data-row" key={i}><div><b>{line.product_name}</b><small>{line.quantity} × {line.unit_price.toFixed(2)} = {(line.quantity*line.unit_price).toFixed(2)} جنيه</small></div><button className="refresh-button" onClick={()=>setLines(old=>old.filter((_,n)=>n!==i))}>حذف</button></div>) : <p className="muted">لم تتم إضافة أصناف بعد.</p>}
    </div>
    <div className="invoice-summary"><div><span>الإجمالي</span><strong>{total.toFixed(2)} جنيه</strong></div><label>المدفوع الآن<input type="number" min="0" max={total} step="0.01" value={paid} onChange={e=>setPaid(e.target.value)}/></label><div><span>المتبقي</span><strong>{Math.max(0,total-(Number.isFinite(paidNumber)?paidNumber:0)).toFixed(2)} جنيه</strong></div></div>
    {problem && <div className="error">{problem}</div>}{message && <div className="success">{message}</div>}
    <button className="primary save-invoice-button" type="button" disabled={busy || !lines.length} onClick={saveInvoice}>{busy ? 'جارٍ حفظ الفاتورة...' : 'حفظ الفاتورة'}</button>
    <small>الكمية حاليًا أعداد صحيحة حسب نوع stock.qty.</small>
  </section>;
}


function InventoryWorkspace() {
  const [items,setItems]=useState([]);
  const [options,setOptions]=useState([]);
  const [form,setForm]=useState({name:'',department:'',category:'',product_type:'',material:'',company:'',size:'',qty:'0',buy:'0',sell:'0'});
  const [optionKind,setOptionKind]=useState('department');
  const [optionValue,setOptionValue]=useState('');
  const [optionDepartment,setOptionDepartment]=useState('');
  const [optionCategory,setOptionCategory]=useState('');
  const [editing,setEditing]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const kinds=[['department','قسم'],['category','تصنيف'],['product_type','نوع'],['material','خامة'],['company','شركة'],['size','مقاس']];
  async function load(){
    const [a,b]=await Promise.all([supabase.from('stock').select('id,name,department,category,product_type,material,company,size,cat,qty,buy,sell').order('name'),supabase.from('inventory_options').select('id,kind,department,value').order('value')]);
    if(a.error||b.error){setError(a.error?.message||b.error?.message);return;}
    setItems(a.data||[]);setOptions(b.data||[]);
  }
  useEffect(()=>{load();},[]);
  const vals=(kind,dept)=>options.filter(x=>x.kind===kind&&(!dept||!x.department||x.department===dept)).map(x=>x.value);
  async function addOption(){
    setError('');setNotice('');
    const value=optionValue.trim(); if(!value)return setError('اكتب القيمة الجديدة.');
    if(optionKind!=='department'&&!optionDepartment.trim())return setError('اختر القسم أولاً.');
    if(['product_type','material','company','size'].includes(optionKind)&&!optionCategory.trim())return setError('اختر التصنيف المرتبط أولاً.');
    setBusy(true);
    const {error:e}=await supabase.from('inventory_options').insert({kind:optionKind,department:optionKind==='department'?null:optionDepartment||null,category:['product_type','material','company','size'].includes(optionKind)?optionCategory||null:null,value});
    setBusy(false);if(e){setError(e.message);return;}setOptionValue('');setNotice('تمت إضافة القيمة.');await load();
  }
  async function deleteOption(o){
    const col=o.kind;
    const used=items.some(x=>String(x[col]||'')===o.value && (o.kind==='department'||!o.department||x.department===o.department));
    if(used)return setError('لا يمكن حذف القيمة لأنها مستخدمة في صنف موجود.');
    if(!window.confirm('حذف القيمة؟'))return;
    const {error:e}=await supabase.from('inventory_options').delete().eq('id',o.id);
    if(e)setError(e.message);else {setNotice('تم الحذف.');await load();}
  }
  async function saveItem(e){
    e.preventDefault();setError('');setNotice('');
    if(!form.name.trim())return setError('اكتب اسم المنتج.');setBusy(true);
    const payload={name:form.name.trim(),department:form.department||null,category:form.category||null,product_type:form.product_type||null,material:form.material||null,company:form.company||null,size:form.size||null,cat:form.category||form.department||'عام',qty:Number(form.qty||0),buy:Number(form.buy||0),sell:Number(form.sell||0)};
    const result=editing?await supabase.from('stock').update(payload).eq('id',editing):await supabase.from('stock').insert(payload);
    setBusy(false);if(result.error){setError(result.error.message);return;}
    setForm({name:'',department:'',category:'',product_type:'',material:'',company:'',size:'',qty:'0',buy:'0',sell:'0'});setEditing(null);setNotice('تم حفظ الصنف.');await load();
  }
  async function editItem(x){setEditing(x.id);setForm({name:x.name||'',department:x.department||'',category:x.category||'',product_type:x.product_type||'',material:x.material||'',company:x.company||'',size:x.size||'',qty:String(x.qty??0),buy:String(x.buy??0),sell:String(x.sell??0)});}
  async function deleteItem(id){if(!window.confirm('حذف الصنف من المخزون؟'))return;const {error:e}=await supabase.from('stock').delete().eq('id',id);if(e)setError(e.message);else{setNotice('تم حذف الصنف.');await load();}}
  return <section className="empty-panel inventory-workspace">
    <div className="section-heading"><div><h2>إدارة المخزون والأصناف</h2><p>أضف أقسامًا وتصنيفات وأنواعًا وقوالب جديدة من داخل التطبيق.</p></div><button className="refresh-button" onClick={load}>تحديث</button></div>
    <div className="inventory-option-panel"><h3>إضافة قيمة للقوائم</h3><div className="inventory-option-form">
      <label>نوع القيمة<select value={optionKind} onChange={e=>setOptionKind(e.target.value)}>{kinds.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      {optionKind!=='department'&&<label>القسم المرتبط<input list="inventory-departments" value={optionDepartment} onChange={e=>setOptionDepartment(e.target.value)} placeholder="اختر أو اكتب قسمًا"/><datalist id="inventory-departments">{vals('department').map(v=><option key={v}>{v}</option>)}</datalist></label>}{['product_type','material','company','size'].includes(optionKind)&&<label>التصنيف المرتبط<input list="inventory-categories" value={optionCategory} onChange={e=>setOptionCategory(e.target.value)} placeholder="اختر أو اكتب تصنيفًا"/><datalist id="inventory-categories">{vals('category',optionDepartment).map(v=><option key={v}>{v}</option>)}</datalist></label>}
      <label>الاسم الجديد<input value={optionValue} onChange={e=>setOptionValue(e.target.value)} placeholder="اكتب اسمًا جديدًا"/></label><button className="primary" disabled={busy} onClick={addOption}>إضافة {kinds.find(x=>x[0]===optionKind)?.[1]}</button>
    </div><div className="inventory-option-list">{options.map(o=><div className="inventory-chip" key={o.id}><span>{kinds.find(x=>x[0]===o.kind)?.[1]}: {o.value}</span><button type="button" onClick={()=>deleteOption(o)}>حذف</button></div>)}</div></div>
    <form className="inventory-product-form" onSubmit={saveItem}><h3>{editing?'تعديل صنف':'إضافة صنف جديد'}</h3>
      <label>اسم المنتج (حر بالكامل)<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required placeholder="اكتب اسم المنتج كما تريد"/></label>
      <div className="inventory-form-grid">
      {kinds.map(([k,l])=><label key={k}>{l}<input list={'list-'+k} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})} placeholder={'اختر أو اكتب '+l}/><datalist id={'list-'+k}>{vals(k,form.department).map(v=><option key={v}>{v}</option>)}</datalist></label>)}
      <label>الكمية<input type="number" step="1" value={form.qty} onChange={e=>setForm({...form,qty:e.target.value})}/></label><label>سعر الشراء<input type="number" step="0.01" value={form.buy} onChange={e=>setForm({...form,buy:e.target.value})}/></label><label>سعر البيع<input type="number" step="0.01" value={form.sell} onChange={e=>setForm({...form,sell:e.target.value})}/></label>
      </div><div className="inventory-actions"><button className="primary" disabled={busy}>{busy?'جارٍ الحفظ...':editing?'حفظ التعديل':'حفظ الصنف'}</button>{editing&&<button type="button" className="refresh-button" onClick={()=>{setEditing(null);setForm({name:'',department:'',category:'',product_type:'',material:'',company:'',size:'',qty:'0',buy:'0',sell:'0'});}}>إلغاء التعديل</button>}</div>
    </form>
    {error&&<div className="error">{error}</div>}{notice&&<div className="success">{notice}</div>}
    <div className="data-list">{items.map(x=><div className="data-row" key={x.id}><div><b>{x.name}</b><small>{[x.department,x.category,x.product_type,x.material,x.company,x.size].filter(Boolean).join(' · ')} | الكمية: {x.qty} | شراء: {x.buy} | بيع: {x.sell}</small></div><div className="inventory-actions"><button className="refresh-button" onClick={()=>editItem(x)}>تعديل</button><button className="refresh-button" onClick={()=>deleteItem(x.id)}>حذف</button></div></div>)}</div>
  </section>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [setupRequired, setSetupRequired] = useState(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminCode, setAdminCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [section, setSection] = useState('overview');
  const [showStaffSignup, setShowStaffSignup] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminOverview, setAdminOverview] = useState({ employees: [], invitations: [] });
  const [adminOverviewLoading, setAdminOverviewLoading] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (!supabase) { setLoading(false); return; }

    async function initialize() {
      try {
        const [{ data: sessionData, error: sessionError }, { data: setupData, error: setupError }] = await Promise.all([
          supabase.auth.getSession(),
          supabase.rpc('alhassan_setup_required')
        ]);
        if (!mounted) return;
        if (sessionError) throw sessionError;
        if (setupError) throw setupError;
        setSession(sessionData?.session ?? null);
        setSetupRequired(setupData === true);
      } catch (err) {
        if (mounted) {
          setSession(null);
          setSetupRequired(null);
          setError('تعذر التحقق من حالة النظام. تأكد من تشغيل SQL الخاص بالإعداد ثم حدّث الصفحة.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    initialize();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) setSession(nextSession);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(e) {
    e.preventDefault();
    if (submitting) return;
    setError(''); setNotice('');
    setSubmitting(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(), password
      });
      if (authError) setError('تعذر تسجيل الدخول. تأكد من البريد الإلكتروني وكلمة المرور وأن الحساب مُفعّل.');
      else setPassword('');
    } catch {
      setError('حدث خطأ أثناء تسجيل الدخول. تحقق من اتصال الإنترنت وحاول مجددًا.');
    } finally { setSubmitting(false); }
  }

  async function createFirstAdmin(e) {
    e.preventDefault();
    if (submitting) return;
    setError(''); setNotice('');
    if (!fullName.trim() || !email.trim() || password.length < 8 || !adminCode.trim()) {
      setError('أكمل كل البيانات. كلمة المرور يجب ألا تقل عن 8 أحرف.');
      return;
    }
    setSubmitting(true);
    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: fullName.trim(), admin_setup_code: adminCode.trim() } }
      });
      if (authError) throw authError;
      setPassword(''); setAdminCode('');
      const { data: stillNeedsSetup, error: statusError } = await supabase.rpc('alhassan_setup_required');
      if (statusError) throw statusError;
      setSetupRequired(stillNeedsSetup === true);
      if (data?.session) {
        setSession(data.session);
        setNotice('تم إنشاء حساب المدير وتسجيل الدخول بنجاح.');
      } else {
        setNotice('تم إرسال طلب إنشاء المدير. راجع بريدك الإلكتروني لتأكيد الحساب إذا كان تأكيد البريد مفعّلًا، ثم سجّل الدخول.');
      }
    } catch (err) {
      const message = String(err?.message || '');
      if (message.includes('Administrator setup code')) setError('كود إعداد المدير غير صحيح أو تم استخدامه من قبل.');
      else setError(message || 'تعذر إنشاء حساب المدير. راجع إعدادات Supabase وحاول مرة أخرى.');
    } finally { setSubmitting(false); }
  }


  async function registerStaff(e) {
    e.preventDefault();
    if (submitting) return;
    setError(''); setNotice('');
    if (!fullName.trim() || !email.trim() || password.length < 8 || !inviteCode.trim()) {
      setError('أكمل الاسم والبريد وكلمة المرور وكود الدعوة. كلمة المرور 8 أحرف على الأقل.'); return;
    }
    setSubmitting(true);
    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: fullName.trim(), invite_code: inviteCode.trim() } }
      });
      if (authError) throw authError;
      setPassword(''); setInviteCode(''); setFullName(''); setShowStaffSignup(false);
      if (data?.session) setSession(data.session);
      setNotice(data?.session ? 'تم إنشاء حساب الموظف بنجاح.' : 'تم إرسال طلب التسجيل. راجع بريدك لتأكيد الحساب ثم سجّل الدخول.');
    } catch (err) {
      const msg=String(err?.message||'');
      if (/STAFF_INVITE_INVALID|invite|invitation/i.test(msg)) setError('كود الدعوة غير صحيح أو مستخدم من قبل أو انتهت صلاحيته.');
      else if (/already registered|already been registered/i.test(msg)) setError('هذا البريد الإلكتروني مسجل بالفعل. جرّب تسجيل الدخول.');
      else setError('تعذر إنشاء الحساب. راجع البيانات وكود الدعوة وحاول مرة أخرى.');
    } finally { setSubmitting(false); }
  }

  async function loadAdminOverview() {
    setAdminOverviewLoading(true);
    const {data,error:rpcError}=await supabase.rpc('alhassan_admin_staff_overview');
    if (rpcError) setError('تعذر تحميل الموظفين والدعوات. شغّل تحديث قاعدة البيانات أولاً.');
    else { setAdminOverview(data || {employees:[],invitations:[]}); setError(''); }
    setAdminOverviewLoading(false);
  }

  async function signOut() {
    if (!supabase || signingOut) return;
    setError(''); setSigningOut(true);
    const { error: authError } = await supabase.auth.signOut();
    if (authError) setError('تعذر تسجيل الخروج. حاول مرة أخرى.');
    setSigningOut(false);
  }


  useEffect(() => {
    let active=true;
    async function readRole() {
      if (!session?.user?.id) { setIsAdmin(false); return; }
      const {data}=await supabase.from('profiles').select('role').eq('id',session.user.id).maybeSingle();
      if(active) setIsAdmin(data?.role==='admin');
    }
    readRole();
    return ()=>{active=false;};
  }, [session?.user?.id]);

  useEffect(() => {
    if (section==='settings' && isAdmin) loadAdminOverview();
  }, [section,isAdmin]);

  if (loading) return <main className="center"><div className="loader" /> جارٍ التحقق من الحساب وإعداد النظام...</main>;

  if (!supabase) return <main className="login-shell"><section className="login-card">
    <div className="brand-mark">ح</div><p className="eyebrow">نظام إدارة الأعمال</p><h1>الحسن للأجهزة</h1>
    <div className="error"><AlertCircle size={17}/> إعدادات Supabase غير مكتملة. أضف VITE_SUPABASE_URL وVITE_SUPABASE_ANON_KEY في إعدادات Vercel ثم أعد النشر.</div>
  </section></main>;

  if (setupRequired === null) return <main className="login-shell"><section className="login-card">
    <div className="brand-mark">ح</div><h1>تعذر التحقق من إعداد النظام</h1>
    <div className="error"><AlertCircle size={17}/>{error || 'شغّل ملف SQL المرفق مع التحديث ثم أعد تحميل الصفحة.'}</div>
    <button className="primary" onClick={() => window.location.reload()}>إعادة المحاولة</button>
  </section></main>;

  // لا يتم عرض أي صفحة من صفحات النظام دون جلسة Supabase Auth صالحة.
  if (!session && setupRequired) return <main className="login-shell"><form className="login-card" onSubmit={createFirstAdmin}>
    <div className="brand-mark"><ShieldCheck size={30}/></div><p className="eyebrow">الإعداد الأول للنظام</p><h1>إنشاء حساب المدير</h1>
    <p className="muted">هذه الشاشة تظهر عند عدم وجود أي مستخدم في النظام.</p>
    <label>اسم المدير<input value={fullName} onChange={e=>setFullName(e.target.value)} required autoComplete="name" placeholder="الاسم بالكامل" /></label>
    <label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email" placeholder="name@example.com" /></label>
    <label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete="new-password" placeholder="8 أحرف على الأقل" /></label>
    <label>كود إعداد المدير<input value={adminCode} onChange={e=>setAdminCode(e.target.value)} required autoComplete="off" placeholder="أدخل الكود الذي تم توليده من Supabase" /></label>
    {error && <div className="error"><AlertCircle size={17}/>{error}</div>}
    {notice && <div className="success">{notice}</div>}
    <button className="primary" type="submit" disabled={submitting}>{submitting ? 'جارٍ إنشاء حساب المدير...' : <><ShieldCheck size={18}/> إنشاء حساب المدير</>}</button>
    <small>كود المدير يُستخدم مرة واحدة فقط لإنشاء أول حساب.</small>
  </form></main>;

  if (!session) return <main className="login-shell"><form className="login-card" onSubmit={showStaffSignup ? registerStaff : signIn}>
    <div className="brand-mark">ح</div><p className="eyebrow">نظام إدارة الأعمال</p><h1>الحسن للأجهزة</h1>
    <p className="muted">{showStaffSignup ? 'إنشاء حساب موظف باستخدام كود دعوة' : 'سجّل الدخول للمتابعة'}</p>
    {showStaffSignup && <label>الاسم بالكامل<input value={fullName} onChange={e=>setFullName(e.target.value)} required autoComplete="name" placeholder="اسم الموظف" /></label>}
    <label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email" placeholder="name@example.com" /></label>
    <label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={showStaffSignup ? 'new-password' : 'current-password'} placeholder="8 أحرف على الأقل" /></label>
    {showStaffSignup && <label>كود الدعوة<input value={inviteCode} onChange={e=>setInviteCode(e.target.value)} required autoComplete="off" placeholder="أدخل كود الدعوة" /></label>}
    {error && <div className="error"><AlertCircle size={17}/>{error}</div>}
    {notice && <div className="success">{notice}</div>}
    <button className="primary" type="submit" disabled={submitting}>{submitting ? 'جارٍ التنفيذ...' : showStaffSignup ? 'تسجيل الموظف' : <><LogIn size={18}/> تسجيل الدخول</>}</button>
    <button type="button" className="secondary-action" onClick={()=>{setShowStaffSignup(v=>!v);setError('');setNotice('');setPassword('');}}>{showStaffSignup ? 'العودة إلى تسجيل الدخول' : 'تسجيل موظف جديد'}</button>
    {!showStaffSignup && <small>تسجيل الموظف يتطلب كود دعوة صالحًا من المدير.</small>}
  </form></main>;

  const items = [{id:'overview',label:'الرئيسية',icon:Package},{id:'sales',label:'فاتورة البيع',icon:ShoppingCart},{id:'purchases',label:'فاتورة الشراء',icon:Package},{id:'customers',label:'العملاء والأقساط',icon:Users},{id:'inventory',label:'المخزون',icon:Package},{id:'settings',label:'الإعدادات',icon:Settings}];
  return <div className="app-shell"><aside className="sidebar"><div className="side-brand"><div className="brand-mark small">ح</div><div><b>الحسن</b><small>للأجهزة والأدوات المنزلية</small></div></div><nav>{items.map(item=><button key={item.id} className={section===item.id?'nav-item active':'nav-item'} onClick={()=>setSection(item.id)}><item.icon size={19}/>{item.label}</button>)}</nav><button className="logout" onClick={signOut} disabled={signingOut}><LogOut size={18}/>{signingOut ? 'جارٍ تسجيل الخروج...' : 'تسجيل الخروج'}</button></aside><main className="content"><header><div><p className="eyebrow">لوحة التحكم</p><h1>{items.find(x=>x.id===section)?.label}</h1></div><span className="user-pill">{session.user.email}</span></header>{error && <div className="error">{error}</div>}{section==='overview'?<><div className="welcome"><div><h2>أهلاً بك في نظام الحسن</h2><p>إدارة المبيعات والعملاء والمخزون من مكان واحد.</p></div><Package size={44}/></div><div className="stat-grid"><article className="stat"><span>المبيعات اليومية</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>العملاء</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>الأقساط المستحقة</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>أصناف المخزون</span><strong>—</strong><small>سيتم ربط البيانات</small></article></div><div className="notice">لا تظهر صفحات النظام إلا بعد تسجيل الدخول.</div></>:section==='settings' ? <div className="settings-stack">
    {!isAdmin ? <div className="empty-panel"><h2>الإعدادات</h2><p>إدارة الموظفين والدعوات متاحة لحساب المدير فقط.</p></div> : <>
      <section className="empty-panel"><div className="section-heading"><div><h2>الموظفون</h2><p>الحسابات المسجلة في النظام.</p></div><button className="refresh-button" onClick={loadAdminOverview}>تحديث</button></div>
        {adminOverviewLoading ? <p>جارٍ تحميل الموظفين...</p> : adminOverview.employees.length ? <div className="data-list">{adminOverview.employees.map((p,i)=><div className="data-row" key={p.id||i}><div><b>{p.full_name||'موظف'}</b><small>{p.email||''}</small></div><span className="status-chip active">موظف</span></div>)}</div> : <p className="muted">لا يوجد موظفون مسجلون حتى الآن.</p>}
      </section>
      <section className="empty-panel"><div className="section-heading"><div><h2>أكواد الدعوة</h2><p>حالة كل كود محفوظ في قاعدة البيانات.</p></div><button className="refresh-button" onClick={loadAdminOverview}>تحديث الحالة</button></div>
        {adminOverviewLoading ? <p>جارٍ تحميل الأكواد...</p> : adminOverview.invitations.length ? <div className="data-list">{adminOverview.invitations.map((v,i)=><div className="data-row" key={v.id||i}><div><b>دعوة #{i+1}</b><small>{v.expires_at ? 'تنتهي: '+new Date(v.expires_at).toLocaleString('ar-EG') : 'بلا تاريخ انتهاء'}</small></div><span className={'status-chip '+(v.status==='مستخدم'?'used':v.status==='منتهي'?'expired':'active')}>{v.status}</span></div>)}</div> : <p className="muted">لا توجد أكواد دعوة.</p>}
      </section>
    </>}
  </div> : section==='sales' ? <InvoiceWorkspace mode="sale"/> : section==='purchases' ? <InvoiceWorkspace mode="purchase"/> : <div className="empty-panel"><h2>{items.find(x=>x.id===section)?.label}</h2><p>القسم جاهز لاستكمال ربطه بقاعدة البيانات.</p></div>}</main></div>;
}
