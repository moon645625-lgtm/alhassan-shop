import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Capacitor } from '@capacitor/core';
import { saveExcelWorkbook } from './platformExport.js';
import CustomersWorkspace from './CustomersWorkspace.jsx';
import CustomerNotice from './CustomerNotice.jsx';
import DailyLedger from './DailyLedger.jsx';
import SuppliersWorkspace from './SuppliersWorkspace.jsx';
import FarmWorkspace from './FarmWorkspace.jsx';
import { createClient } from '@supabase/supabase-js';
import { LogIn, LogOut, Package, Users, ShoppingCart, Settings, AlertCircle, ShieldCheck, Wallet, CalendarDays, Truck, Sprout, Search, Plus, TrendingUp } from 'lucide-react';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const localDate = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,10); };
const stockDisplayName = item => { const name=String(item?.name||''); const category=String(item?.category||item?.cat||'').trim(); if(category==='قاعدة ثلاجة'){ const variant=[category,item?.company,item?.size].filter(Boolean).join(' '); return variant||name; } const extra=[item?.size,item?.product_type].filter(value=>value&&!name.includes(String(value))); return [name,...extra].filter(Boolean).join(' - '); };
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
  const [purchaseDate, setPurchaseDate] = useState(localDate);
  const [purchaseFrequency, setPurchaseFrequency] = useState('weekly');
  const [purchaseInstallment, setPurchaseInstallment] = useState('1000');
  const [purchaseFirstDue, setPurchaseFirstDue] = useState('');
  const [invoiceType, setInvoiceType] = useState('cash');
  const [selectedStock, setSelectedStock] = useState('');
  const [stockSearch, setStockSearch] = useState('');
  const [stockDropdownOpen, setStockDropdownOpen] = useState(false);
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
    const stockRequest = supabase.from('stock').select('id,name,category,company,size,product_type,cat,qty,buy,sell').order('name');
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
    setLines(old => [...old, { stock_id: stock.id, product_name: stockDisplayName(stock), quantity: q, unit_price: p }]);
    setSelectedStock(''); setStockSearch(''); setStockDropdownOpen(false); setQuantity('1'); setUnitPrice('');
  }
  const total = lines.reduce((sum, x) => sum + x.quantity * x.unit_price, 0);
  const paidNumber = !purchase && invoiceType === 'cash' ? total : Number(paid || 0);

  async function saveInvoice() {
    setProblem(''); setMessage('');
    if (!partnerId) return setProblem(purchase ? 'اختر المورد.' : 'اختر العميل.');
    if (!lines.length) return setProblem('أضف صنفًا واحدًا على الأقل.');
    if (!Number.isFinite(paidNumber) || paidNumber < 0 || paidNumber > total) return setProblem('المبلغ المدفوع غير صحيح أو أكبر من الإجمالي.');
    if (purchase && total - paidNumber > 0.005) {
      if (!(Number(purchaseInstallment) > 0) || !purchaseFirstDue) return setProblem('أدخل قيمة القسط وتاريخ أول قسط للمتبقي.');
    }
    setBusy(true);
    try {
      const rpcName = purchase ? 'create_purchase_invoice_v2' : 'create_sale_invoice';
      const args = purchase
        ? { p_supplier_id: Number(partnerId), p_purchase_date: purchaseDate, p_paid: paidNumber, p_frequency: purchaseFrequency, p_installment_amount: Number(purchaseInstallment || 0), p_first_due_date: purchaseFirstDue || null, p_items: lines.map(x => ({ stock_id: Number(x.stock_id), quantity: x.quantity, buy_price: x.unit_price })) }
        : { p_customer_id: Number(partnerId), p_department: department, p_paid: paidNumber, p_items: lines.map(x => ({ stock_id: Number(x.stock_id), quantity: x.quantity, price: x.unit_price })) };
      const { data, error: rpcError } = await supabase.rpc(rpcName, args);
      if (rpcError) throw rpcError;
      const result = Array.isArray(data) ? data[0] : data;
      if (purchase && result?.invoice_id) {
        for (const line of lines) {
          const { error: itemNameError } = await supabase.from('purchase_items').update({ product_name: line.product_name }).eq('purchase_invoice_id', result.invoice_id).eq('stock_id', line.stock_id);
          if (itemNameError) { setProblem('تم حفظ فاتورة الشراء، لكن تعذر تحديث أسماء المقاسات والأنواع في تفاصيلها: ' + itemNameError.message); break; }
        }
      }
      if (!purchase) {
        const cashAmount = invoiceType === 'cash' ? total : paidNumber;
        if (cashAmount > 0) {
          const { error: cashError } = await supabase.from('cash').insert({ description: invoiceType === 'cash' ? `فاتورة كاش رقم ${result?.invoice_id ?? ''} - ${partners.find(p=>String(p.id)===String(partnerId))?.name || 'عميل'}` : `مقدم فاتورة تقسيط رقم ${result?.invoice_id ?? ''} - ${partners.find(p=>String(p.id)===String(partnerId))?.name || 'عميل'}`, amt: Number(cashAmount.toFixed(2)), dir: 1 });
          if (cashError) throw new Error('تم حفظ فاتورة البيع، لكن تعذر تسجيل المبلغ في الخزينة: ' + cashError.message);
        }
      }
      setMessage(`تم حفظ الفاتورة بنجاح. رقم الفاتورة: ${result?.invoice_id ?? '—'} | الإجمالي: ${Number(result?.total ?? total).toFixed(2)} | المدفوع: ${paidNumber.toFixed(2)} | المتبقي: ${Number(result?.remaining ?? total-paidNumber).toFixed(2)} جنيه`);
      setLines([]); setPaid('0'); setPartnerId(''); setInvoiceType('cash'); setPurchaseDate(localDate()); setPurchaseInstallment('1000'); setPurchaseFirstDue('');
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
      {!purchase && <label>نوع الفاتورة<select value={invoiceType} onChange={e=>setInvoiceType(e.target.value)}><option value="cash">كاش</option><option value="installment">تقسيط / مقدم</option></select></label>}
      {purchase && <label>تاريخ الفاتورة<input type="date" value={purchaseDate} onChange={e=>setPurchaseDate(e.target.value)}/></label>}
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
      <label className="stock-picker-label">الصنف
        <input className="stock-picker-input" value={stockSearch} placeholder="اضغط لعرض كل الأصناف أو اكتب للبحث..." onFocus={()=>setStockDropdownOpen(true)} onChange={e=>{setStockSearch(e.target.value);setSelectedStock('');setStockDropdownOpen(true);}} onBlur={()=>setTimeout(()=>setStockDropdownOpen(false),140)} aria-label="بحث واختيار الصنف" />
        {stockDropdownOpen && <div className="stock-picker-list">{stocks.filter(s=>stockDisplayName(s).toLocaleLowerCase('ar').includes(stockSearch.trim().toLocaleLowerCase('ar'))).map(s=><button type="button" className={'stock-picker-option'+(String(selectedStock)===String(s.id)?' selected':'')} key={s.id} onMouseDown={e=>e.preventDefault()} onClick={()=>{setSelectedStock(String(s.id));setStockSearch(stockDisplayName(s));setUnitPrice(String(purchase ? s.buy ?? '' : s.sell ?? ''));setStockDropdownOpen(false);}}><span>{stockDisplayName(s)}</span><small>المتاح: {s.qty}</small></button>)}{!stocks.some(s=>stockDisplayName(s).toLocaleLowerCase('ar').includes(stockSearch.trim().toLocaleLowerCase('ar')))&&<p className="stock-picker-empty">لا توجد أصناف مطابقة.</p>}</div>}
      </label>
      <label>الكمية<input type="number" min="1" step="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
      <label>سعر الوحدة<input type="number" min="0" step="0.01" value={unitPrice} onChange={e=>setUnitPrice(e.target.value)} placeholder="السعر بالجنيه"/></label>
      <button className="primary add-line-button" type="button" onClick={addLine}>إضافة الصنف</button>
    </div>
    <div className="invoice-lines">
      {lines.length ? lines.map((line,i)=><div className="data-row" key={i}><div><b>{line.product_name}</b><small>{line.quantity} × {line.unit_price.toFixed(2)} = {(line.quantity*line.unit_price).toFixed(2)} جنيه</small></div><button className="refresh-button" onClick={()=>setLines(old=>old.filter((_,n)=>n!==i))}>حذف</button></div>) : <p className="muted">لم تتم إضافة أصناف بعد.</p>}
    </div>
    <div className="invoice-summary"><div><span>الإجمالي</span><strong>{total.toFixed(2)} جنيه</strong></div>{purchase || invoiceType === 'installment' ? <label>المدفوع الآن<input type="number" min="0" max={total} step="0.01" value={paid} onChange={e=>setPaid(e.target.value)}/></label> : <div><span>المدفوع الآن (كاش)</span><strong>{total.toFixed(2)} جنيه</strong></div>}<div><span>المتبقي</span><strong>{Math.max(0,total-(Number.isFinite(paidNumber)?paidNumber:0)).toFixed(2)} جنيه</strong></div></div>
    {purchase && total - paidNumber > 0.005 && <div className="supplier-credit-fields"><h3>تقسيط المتبقي على المورد</h3><label>قيمة القسط<input type="number" min="0.01" step="0.01" value={purchaseInstallment} onChange={e=>setPurchaseInstallment(e.target.value)}/></label><label>دورية القسط<select value={purchaseFrequency} onChange={e=>setPurchaseFrequency(e.target.value)}><option value="weekly">أسبوعي</option><option value="monthly">شهري</option></select></label><label>تاريخ أول قسط<input type="date" value={purchaseFirstDue} onChange={e=>setPurchaseFirstDue(e.target.value)}/></label><small>عدد الأقساط المتوقع: {Number(purchaseInstallment)>0?Math.ceil((total-paidNumber)/Number(purchaseInstallment)):0} قسط، وآخر قسط يتعدل تلقائيًا بالمبلغ المتبقي.</small></div>}
    {problem && <div className="error">{problem}</div>}{message && <div className="success">{message}</div>}
    <button className="primary save-invoice-button" type="button" disabled={busy || !lines.length} onClick={saveInvoice}>{busy ? 'جارٍ حفظ الفاتورة...' : 'حفظ الفاتورة'}</button>
    <small>الكمية حاليًا أعداد صحيحة حسب نوع stock.qty.</small>
  </section>;
}


function InventoryWorkspace({isAdmin=false}) {
  const emptyForm={name:'',department:'',category:'',company:'',product_type:'',size:'',model:'',material:'',burners:'',finish:'',specifications:'',qty:'0',buy:'',sell:''};
  const [items,setItems]=useState([]);
  const [options,setOptions]=useState([]);
  const [activeDepartment,setActiveDepartment]=useState('أجهزة كهربائية');
  const [searchText,setSearchText]=useState('');
  const [categoryFilter,setCategoryFilter]=useState('');
  const [form,setForm]=useState(emptyForm);
  const [nameManual,setNameManual]=useState(false);
  const [optionKind,setOptionKind]=useState('department');
  const [optionValue,setOptionValue]=useState('');
  const [optionDepartment,setOptionDepartment]=useState('');
  const [optionCategory,setOptionCategory]=useState('');
  const [editing,setEditing]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [showImport,setShowImport]=useState(false);
  const [importText,setImportText]=useState('');
  const [importDepartment,setImportDepartment]=useState('أجهزة كهربائية');
  const [importCategory,setImportCategory]=useState('');
  const [importPreview,setImportPreview]=useState(null);
  const [importBusy,setImportBusy]=useState(false);
  const [showVariantBuilder,setShowVariantBuilder]=useState(false);
  const [variantBaseName,setVariantBaseName]=useState('');
  const [variantDepartment,setVariantDepartment]=useState('أدوات منزلية');
  const [variantCategory,setVariantCategory]=useState('');
  const [variantSizes,setVariantSizes]=useState('');
  const [variantTypes,setVariantTypes]=useState('');
  const [variantBusy,setVariantBusy]=useState(false);
  const isFridgeBase = String(form.category||'').trim() === 'قاعدة ثلاجة';
  const kinds=[['department','قسم'],['category','تصنيف'],['company','شركة'],['product_type','نوع'],['size','مقاس / سعة'],['model','موديل'],['material','خامة'],['burners','عدد الشعلات'],['finish','تشطيب / سطح']];
  const categoryText=(form.category||'').toLowerCase();
  const isStove=/بوتجاز|غاز|موقد/.test(categoryText);
  async function load(){
    const [a,b]=await Promise.all([
      supabase.from('stock').select('id,name,department,category,product_type,material,company,size,model,specifications,burners,finish,cat,qty,buy,sell').order('name'),
      supabase.from('inventory_options').select('id,kind,department,category,value').order('value')
    ]);
    if(a.error){setError(a.error.message);return;}
    setItems(a.data||[]);
    if(b.error){setOptions([]);setError('تم تحميل الأصناف، لكن تعذر تحميل قوائم الاختيار: '+b.error.message);}
    else setOptions(b.data||[]);
  }
  useEffect(()=>{load();},[]);
  const vals=(kind,dept,cat)=>options.filter(x=>x.kind===kind&&(!x.department||!dept||x.department===dept)&&(!x.category||!cat||x.category===cat)).map(x=>x.value);
  function changeField(key,value){
    setForm(old=>{
      const next={...old,[key]:value};
      if(key!=='name'&&!nameManual){
        const pieces=String(next.category||'').trim()==='قاعدة ثلاجة'
          ? [next.category,next.company,next.size]
          : [next.company,next.product_type,next.size,next.model,next.material,next.burners,next.finish,next.specifications];
        next.name=pieces.filter(Boolean).join(' ');
      }
      return next;
    });
    if(key==='name')setNameManual(true);
  }
  async function insertMissingOptions(rows){
    const {data:current,error:readError}=await supabase.from('inventory_options').select('id,kind,department,category,value');
    if(readError)throw readError;
    const known=[...(current||[])];
    for(const row of rows){
      const exists=known.some(x=>x.kind===row.kind&&(x.department||null)===(row.department||null)&&(x.category||null)===(row.category||null)&&String(x.value||'').trim()===String(row.value||'').trim());
      if(exists)continue;
      const {data,error}=await supabase.from('inventory_options').insert(row).select('id,kind,department,category,value').maybeSingle();
      if(error){if(error.code==='23505')continue;throw error;}
      if(data)known.push(data);
    }
  }
  async function addOption(){
    setError('');setNotice('');
    const value=optionValue.trim();if(!value)return setError('اكتب القيمة الجديدة.');
    if(optionKind!=='department'&&!optionDepartment.trim())return setError('اختر أو اكتب القسم أولاً.');
    if(['company','product_type','size','model','material','burners','finish'].includes(optionKind)&&!optionCategory.trim())return setError('اختر أو اكتب التصنيف المرتبط أولاً.');
    setBusy(true);
    try{
      await insertMissingOptions([{kind:optionKind,department:optionKind==='department'?null:optionDepartment||null,category:['company','product_type','size','model','material','burners','finish'].includes(optionKind)?optionCategory||null:null,value}]);
      setOptionValue('');setNotice('تمت إضافة القيمة للقائمة، أو كانت موجودة بالفعل.');await load();
    }catch(e){setError(e?.message||'تعذر إضافة القيمة للقائمة.');}
    finally{setBusy(false);}
  }
  async function deleteOption(o){
    const used=items.some(x=>String(x[o.kind]||'')===o.value&&(!o.department||x.department===o.department)&&(!o.category||x.category===o.category));
    if(used)return setError('لا يمكن حذف القيمة لأنها مستخدمة في صنف موجود.');
    if(!window.confirm('حذف القيمة من القائمة؟'))return;
    const {error:e}=await supabase.from('inventory_options').delete().eq('id',o.id);
    if(e)setError(e.message);else{setNotice('تم حذف القيمة.');await load();}
  }
  async function saveItem(e){
    e.preventDefault();setError('');setNotice('');
    const fridge=String(form.category||'').trim()==='قاعدة ثلاجة';
    const finalName=fridge?[form.category,form.company,form.size].map(x=>String(x||'').trim()).filter(Boolean).join(' '):String(form.name||'').trim();
    if(fridge&&(!form.company.trim()||!form.size.trim()))return setError('أدخل الشركة والمقاس أو السعة لإكمال اسم قاعدة الثلاجة.');
    if(!finalName)return setError('اكتب الاسم النهائي للصنف أو اتركه يتكون تلقائيًا من الحقول.');
    const qty=Number(form.qty||0);
    if(!Number.isInteger(qty)||qty<0)return setError('الكمية يجب أن تكون صفرًا أو عددًا صحيحًا موجبًا.');
    setBusy(true);
    try{
      const payload={
        name:finalName,department:form.department.trim()||null,category:form.category.trim()||null,
        product_type:fridge?null:form.product_type.trim()||null,material:fridge?null:form.material.trim()||null,company:form.company.trim()||null,
        size:form.size.trim()||null,model:fridge?null:form.model.trim()||null,specifications:fridge?null:form.specifications.trim()||null,
        burners:fridge?null:form.burners.trim()||null,finish:fridge?null:form.finish.trim()||null,
        cat:form.category.trim()||form.department.trim()||'عام',qty,
        buy:form.buy===''?null:Number(form.buy),sell:form.sell===''?null:Number(form.sell)
      };
      const {data:existing,error:readError}=await supabase.from('stock').select('id,name,department,category,company,size').eq('department',payload.department);
      if(readError)throw readError;
      const norm=value=>String(value||'').normalize('NFKC').replace(/[ـ]/g,'').replace(/\\s+/g,' ').trim().toLocaleLowerCase('ar');
      const duplicate=(existing||[]).find(x=>String(x.id)!==String(editing)&&(
        fridge
          ? norm(x.category||x.cat)==='قاعدة ثلاجة'&&norm(x.company)===norm(payload.company)&&norm(x.size)===norm(payload.size)
          : norm(x.name)===norm(payload.name)
      ));
      if(duplicate)return setError('هذا الصنف مسجل بالفعل في المخزون: '+(duplicate.name||finalName)+'. لم يتم حفظ نسخة مكررة.');
      const result=editing
        ? await supabase.from('stock').update(payload).eq('id',editing)
        : await supabase.from('stock').insert(payload);
      if(result.error)throw result.error;
      const optionRows=[
        ['department',payload.department,null],['category',payload.category,payload.department],
        ['company',payload.company,payload.department],['product_type',payload.product_type,payload.department],
        ['size',payload.size,payload.department],['model',payload.model,payload.department],
        ['material',payload.material,payload.department],['burners',payload.burners,payload.department],
        ['finish',payload.finish,payload.department]
      ].filter(([,value])=>value).map(([kind,value,department])=>({kind,value,department:department||null,category:['company','product_type','size','model','material','burners','finish'].includes(kind)?payload.category:null}));
      // Saving the stock row is the primary operation. Auxiliary dropdown values
      // must never make a successful stock save look like a failed save.
      setForm(emptyForm);setNameManual(false);setEditing(null);
      setNotice(editing?'تم تعديل الصنف بنجاح.':'تم حفظ الصنف بنجاح.');
      if(optionRows.length){
        try{await insertMissingOptions(optionRows);}
        catch(optionErr){setNotice((editing?'تم تعديل الصنف بنجاح.':'تم حفظ الصنف بنجاح.')+' لكن تعذر تحديث بعض قوائم الاختيار؛ يمكنك استخدامها وكتابتها يدويًا.');}
      }
      await load();
    }catch(err){setError(err?.message||'تعذر حفظ الصنف.');}
    finally{setBusy(false);}
  }

  const normalizeProductName = value => String(value||'').normalize('NFKC').replace(/[ـ]/g,'').replace(/\s+/g,' ').trim().toLocaleLowerCase('ar');
  const parseVariantValues = value => [...new Set(String(value||'').split(/[\r\n,،;；|]+/).map(x=>x.trim()).filter(Boolean))];
  async function createVariantCombinations(){
    setError('');setNotice('');
    const baseName=variantBaseName.trim(),department=variantDepartment.trim(),category=variantCategory.trim();
    const sizes=parseVariantValues(variantSizes),types=parseVariantValues(variantTypes);
    if(!baseName)return setError('اكتب الاسم الأساسي للمنتج.');
    if(!department)return setError('اختر القسم.');
    if(!sizes.length||!types.length)return setError('اكتب مقاسًا واحدًا على الأقل ونوعًا واحدًا على الأقل.');
    const combinations=sizes.flatMap(size=>types.map(product_type=>({size,product_type})));
    setVariantBusy(true);
    try{
      const {data:existing,error:readError}=await supabase.from('stock').select('id,name,size,product_type,department').eq('name',baseName).eq('department',department);
      if(readError)throw readError;
      const keyOf=x=>[String(x.size||'').trim().toLocaleLowerCase('ar'),String(x.product_type||'').trim().toLocaleLowerCase('ar')].join('::');
      const existingKeys=new Set((existing||[]).map(keyOf));
      const additions=combinations.filter(x=>!existingKeys.has(keyOf(x)));
      if(!additions.length){setNotice('كل التركيبات موجودة بالفعل، ولم يتم إنشاء أصناف مكررة.');return;}
      const rows=additions.map(x=>({name:baseName,department,category:category||null,product_type:x.product_type,size:x.size,cat:category||department,qty:0,buy:null,sell:null}));
      const {error:insertError}=await supabase.from('stock').insert(rows);
      if(insertError)throw insertError;
      const optionRows=[...sizes.map(value=>({kind:'size',department,category:category||null,value})),...types.map(value=>({kind:'product_type',department,category:category||null,value}))];
      await insertMissingOptions(optionRows);
      setNotice('تم إنشاء '+additions.length+' صنف مستقل. كل صنف يبدأ بكمية صفر وأسعار فارغة، ويمكن تعديل بياناته منفصلًا.');
      setVariantSizes('');setVariantTypes('');await load();
    }catch(err){setError(err?.message||'تعذر إنشاء تركيبات المنتج.');}
    finally{setVariantBusy(false);}
  }
  function cleanImportedLine(raw){
    let s=String(raw||'').trim();
    if(!s)return '';
    // Supported formats: product name, or price: product name.
    // Remove a leading price only when it is explicitly separated from the name.
    s=s.replace(/^\s*(?:السعر\s*[:：]\s*)?(?:جنيه|جنيهات|ج\.?م\.?|EGP|LE|KD|د\.?ك\.?|د\.?إ)?\s*\d[\d,]*(?:\.\d+)?\s*(?:جنيه|جنيهات|ج\.?م\.?|EGP|LE|KD|د\.?ك\.?|د\.?إ)?\s*[:：]\s*/i,'');
    s=s.replace(/^\s*(?:[-*•▪]+|\d+[.)、])\s*/,'');
    s=s.replace(/\s+/g,' ').trim();
    if(!s)return '';
    const skipPatterns=[
      /^(?:اسماء المنتجات|قائمة المنتجات|المنتجات|المخزون|عروض|عرض خاص|خصومات|خصم|اعلان|إعلان|تابعونا|للطلب|للحجز|للتواصل|اتصل بنا|العنوان|الموقع|فرعنا|فروعنا|مطلوب|متاح الآن|شكرا|شكرًا)\b/i,
      /(?:عرض لفترة محدودة|الحق العرض|خصم يصل|اطلب الآن|اطلب الان|متوفر لدينا|زورونا|تابعونا|صفحتنا|واتساب|whatsapp|facebook|instagram|www\.|https?:)/i,
      /(?:تليفون|تلفون|هاتف|موبايل|للاتصال|للتواصل|العنوان|شارع|منطقة|محافظة|قطعة|بلوك|عمارة|بجوار|أمام|امام)\s*[:：-]?/i,
      /(?:^|\s)(?:01[0125]\d{8}|\+?20\s?1[0125]\d{8}|\d{8,})$/
    ];
    if(skipPatterns.some(re=>re.test(s)))return '';
    if(/^(?:القسم|التصنيف|اسم الصنف|اسم المنتج|السعر|الكمية|ملاحظات)\s*[:：]?$/i.test(s))return '';
    if(s.length<2||s.length>180)return '';
    if(/(?:^|\s)(?:01[0125]\d{8}|\+?20\s?1[0125]\d{8})(?:\s|$)/.test(s))return '';
    if(/^(?:الكويت|القاهرة|الجيزة|حولي|الفروانية|العاصمة|شارع|قطعة|منطقة)\b/i.test(s))return '';
    return s;
  }
  function buildImportPreview(){
    setError('');setNotice('');
    if(!importDepartment.trim())return setError('اختر القسم أولاً.');
    if(!importCategory.trim())return setError('اكتب أو اختر التصنيف أولاً.');
    const cleaned=importText.split(/\r?\n/).map(cleanImportedLine).filter(Boolean);
    const unique=new Map();
    cleaned.forEach(name=>{const key=normalizeProductName(name);if(key&&!unique.has(key))unique.set(key,name);});
    const existing=new Set(items.filter(x=>(x.department||'غير مصنف')===importDepartment.trim()&&(x.category||x.cat||'')===importCategory.trim()).map(x=>normalizeProductName(x.name)));
    const additions=[...unique.entries()].filter(([key])=>!existing.has(key)).map(([,name])=>name);
    const ignored=cleaned.length-unique.size + (unique.size-additions.length);
    setImportPreview({additions,ignored,totalLines:importText.split(/\r?\n/).length});
  }
  async function confirmImport(){
    if(!importPreview||!importPreview.additions.length)return;
    setImportBusy(true);setError('');setNotice('');
    const rows=importPreview.additions.map(name=>({name,department:importDepartment.trim(),category:importCategory.trim(),cat:importCategory.trim(),qty:0,buy:null,sell:null}));
    try{
      // Recheck existing names immediately before insert to avoid importing duplicates added since preview.
      const {data:latest,error:readError}=await supabase.from('stock').select('name,department,category,cat').eq('department',importDepartment.trim()).eq('category',importCategory.trim());
      if(readError)throw readError;
      const latestNames=new Set((latest||[]).map(x=>normalizeProductName(x.name)));
      const safeRows=rows.filter(x=>!latestNames.has(normalizeProductName(x.name)));
      if(safeRows.length){
        const {error:insertError}=await supabase.from('stock').insert(safeRows);
        if(insertError)throw insertError;
      }
      const optionRows=[
        {kind:'department',department:null,category:null,value:importDepartment.trim()},
        {kind:'category',department:importDepartment.trim(),category:null,value:importCategory.trim()}
      ];
      const missing=optionRows.filter(o=>!options.some(x=>x.kind===o.kind&&x.value===o.value&&(!o.department||x.department===o.department)));
      for(const option of missing){
        const {error:optionError}=await supabase.from('inventory_options').insert(option);
        if(optionError&&optionError.code!=='23505')throw optionError;
      }
      setNotice('تم استيراد '+safeRows.length+' صنف. تم تجاهل '+(importPreview.ignored+rows.length-safeRows.length)+' اسم مكرر.');
      setImportText('');setImportPreview(null);setShowImport(false);await load();
    }catch(err){setError(err?.message||'تعذر استيراد الأصناف. لم يتم حذف أي بيانات.');}
    finally{setImportBusy(false);}
  }
  function editItem(x){
    setEditing(x.id);setNameManual(String(x.category||x.cat||'').trim()!=='قاعدة ثلاجة');
    setForm({name:x.name||'',department:x.department||'',category:x.category||x.cat||'',company:x.company||'',product_type:x.product_type||'',size:x.size||'',model:x.model||'',material:x.material||'',burners:x.burners||'',finish:x.finish||'',specifications:x.specifications||'',qty:String(x.qty??0),buy:x.buy==null?'':String(x.buy),sell:x.sell==null?'':String(x.sell)});
    setError('');setNotice('');
  }
  async function deleteItem(x){
    setError('');setNotice('');
    if(!window.confirm('تأكيد حذف الصنف «'+(x.name||'')+'»؟ لن يتم حذف أي فاتورة.'))return;
    setBusy(true);
    try{
      const [purchaseRefs,saleRefs]=await Promise.all([
        supabase.from('purchase_items').select('id').eq('stock_id',x.id).limit(1),
        supabase.from('sale_items').select('id').eq('stock_id',x.id).limit(1)
      ]);
      if(purchaseRefs.error)throw new Error('تعذر التحقق من فواتير الشراء: '+purchaseRefs.error.message);
      if(saleRefs.error)throw new Error('تعذر التحقق من فواتير البيع: '+saleRefs.error.message);
      if((purchaseRefs.data||[]).length||(saleRefs.data||[]).length)throw new Error('لا يمكن حذف الصنف لأنه مرتبط بفاتورة شراء أو بيع.');
      if(Number(x.qty||0)!==0)throw new Error('لا يمكن حذف صنف كميته ليست صفرًا. صفّر الكمية بعد مراجعتها أولًا.');
      const {error:deleteError}=await supabase.from('stock').delete().eq('id',x.id);
      if(deleteError)throw deleteError;
      setNotice('تم حذف الصنف.');await load();
    }catch(err){setError(err?.message||'تعذر حذف الصنف.');}
    finally{setBusy(false);}
  }
  const fields=[['company','الشركة'],['product_type','النوع'],['size','المقاس أو السعة'],['model','الموديل'],['material','الخامة'],['burners','عدد الشعلات'],['finish','التشطيب / السطح'],['specifications','مواصفات إضافية']];
  const departments=['أجهزة كهربائية','أدوات منزلية','مفروشات','غير مصنف'];
  const categories=[...new Set(items.filter(x=>(x.department||'غير مصنف')===activeDepartment).map(x=>x.category||x.cat).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const filteredItems=items.filter(x=>{
    const dept=x.department||'غير مصنف';
    const matchesDepartment=dept===activeDepartment;
    const matchesCategory=!categoryFilter||(x.category||x.cat)===categoryFilter;
    const haystack=[x.name,x.category,x.cat,x.company,x.product_type,x.model,x.size,x.material,x.specifications].filter(Boolean).join(' ').toLowerCase();
    return matchesDepartment&&matchesCategory&&haystack.includes(searchText.trim().toLowerCase());
  });
  return <section className="empty-panel inventory-workspace">
    <div className="section-heading"><div><h2>إدارة المخزون والأصناف</h2><p>الحقول مفتوحة للكتابة، ويمكن إضافة أي قيمة جديدة دون التقيد بقائمة جاهزة.</p></div><button className="refresh-button" onClick={load}>تحديث</button></div>
    <details className="inventory-tools-details">
      <summary>أدوات إضافية للمخزون (استيراد الأصناف وإنشاء المقاسات)</summary>
      <div className="inventory-import-toolbar"><button type="button" className="primary" onClick={()=>{setShowImport(v=>!v);setImportPreview(null);setImportDepartment(activeDepartment==='غير مصنف'?'غير مصنف':activeDepartment);setImportCategory('');setError('');}}>{showImport?'إغلاق الاستيراد':'استيراد أسماء منتجات'}</button><button type="button" className="refresh-button" onClick={()=>{setShowVariantBuilder(v=>!v);setVariantDepartment(activeDepartment==='غير مصنف'?'':activeDepartment);setError('');}}>{showVariantBuilder?'إغلاق إضافة المقاسات والأنواع':'إضافة منتج بمقاسات وأنواع'}</button></div>
    {showVariantBuilder&&<section className="inventory-option-panel variant-builder"><h3>إنشاء أصناف مستقلة من منتج واحد</h3><p className="muted">اكتب الاسم الأساسي، ثم المقاسات والأنواع مفصولة بفواصل. سيتم إنشاء كل تركيبة مرة واحدة، ولن تتغير التركيبات القديمة عند إضافة مقاس أو نوع جديد لاحقًا.</p><div className="inventory-form-grid"><label>الاسم الأساسي<input value={variantBaseName} onChange={e=>setVariantBaseName(e.target.value)} placeholder="مثال: قاعدة ثلاجة"/></label><label>القسم<input value={variantDepartment} onChange={e=>setVariantDepartment(e.target.value)} placeholder="أدوات منزلية"/></label><label>التصنيف (اختياري)<input value={variantCategory} onChange={e=>setVariantCategory(e.target.value)} placeholder="مثال: قواعد ثلاجات"/></label><label>المقاسات<textarea rows="3" value={variantSizes} onChange={e=>setVariantSizes(e.target.value)} placeholder={'60، 70، 80'}/></label><label>الأنواع<textarea rows="3" value={variantTypes} onChange={e=>setVariantTypes(e.target.value)} placeholder={'بلاستيك، معدن بعجل، معدن من غير عجل'}/></label></div><small>عدد التركيبات قبل استبعاد الموجود: {parseVariantValues(variantSizes).length*parseVariantValues(variantTypes).length}</small><div className="inventory-actions"><button type="button" className="primary" disabled={variantBusy} onClick={createVariantCombinations}>{variantBusy?'جارٍ إنشاء الأصناف...':'إنشاء التركيبات في المخزون'}</button></div></section>}
    {showImport&&<section className="inventory-option-panel inventory-import-panel">
      <h3>استيراد أسماء منتجات من قائمة</h3>
      <p className="muted">كل سطر صالح يتحول إلى صنف مستقل. لا يتم الحفظ قبل مراجعة المعاينة والضغط على تأكيد الاستيراد.</p>
      <div className="inventory-form-grid">
        <label>القسم<select value={importDepartment} onChange={e=>{setImportDepartment(e.target.value);setImportPreview(null);}}>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select></label>
        <label>التصنيف<input list="import-categories" value={importCategory} onChange={e=>{setImportCategory(e.target.value);setImportPreview(null);}} placeholder="اختر أو اكتب التصنيف"/><datalist id="import-categories">{[...new Set([...vals('category',importDepartment),...items.filter(x=>x.department===importDepartment).map(x=>x.category||x.cat).filter(Boolean)])].map(v=><option key={v}>{v}</option>)}</datalist></label>
      </div>
      <label>قائمة المنتجات — اسم واحد في كل سطر<textarea rows="10" value={importText} onChange={e=>{setImportText(e.target.value);setImportPreview(null);}} placeholder={'ثلاجة شارب 16 قدم ديجيتال\nغسالة ميديا 10 كيلو فوق أوتوماتيك\nبوتجاز كريازي 5 شعلة 60×90'} /></label>
      <div className="inventory-actions"><button type="button" className="primary" onClick={buildImportPreview}>عرض المعاينة</button></div>
      {importPreview&&<div className="inventory-import-preview">
        <h4>معاينة الاستيراد</h4>
        <div className="inventory-import-counts"><b>سيتم إضافة: {importPreview.additions.length} صنف</b><b>سيتم تجاهل المكرر: {importPreview.ignored} اسم</b></div>
        {importPreview.additions.length?<div className="data-list">{importPreview.additions.slice(0,100).map((name,i)=><div className="data-row" key={i}><span>{name}</span><small>الكمية 0 · الأسعار فارغة</small></div>)}{importPreview.additions.length>100&&<p className="muted">يتم عرض أول 100 اسم فقط.</p>}</div>:<p className="muted">لا توجد أسماء جديدة صالحة للإضافة.</p>}
        <div className="inventory-actions"><button type="button" className="primary" disabled={importBusy||!importPreview.additions.length} onClick={confirmImport}>{importBusy?'جارٍ الاستيراد...':'تأكيد الاستيراد وحفظ الأصناف'}</button><button type="button" className="refresh-button" disabled={importBusy} onClick={()=>setImportPreview(null)}>إلغاء المعاينة</button></div>
      </div>}
    </section>}
    </details>
    <div className="inventory-tabs" role="tablist">{departments.map(dept=><button type="button" key={dept} className={activeDepartment===dept?'active':''} onClick={()=>{setActiveDepartment(dept);setCategoryFilter('');}}>{dept}</button>)}</div>
    <div className="inventory-filters">
      <label>بحث في الأصناف<input value={searchText} onChange={e=>setSearchText(e.target.value)} placeholder="ابحث بالاسم أو الشركة أو الموديل..."/></label>
      <label>التصنيف<select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="">كل التصنيفات</option>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
    </div>
    <details className="inventory-tools-details inventory-catalog-details"><summary>إدارة القوائم المنسدلة (الأقسام والتصنيفات والشركات والمقاسات)</summary><div className="inventory-option-panel"><h3>إدارة القوائم والقوالب</h3><div className="inventory-option-form">
      <label>نوع القيمة<select value={optionKind} onChange={e=>setOptionKind(e.target.value)}>{kinds.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      {optionKind!=='department'&&<label>القسم<input list="catalog-departments" value={optionDepartment} onChange={e=>setOptionDepartment(e.target.value)} placeholder="اختر أو اكتب القسم"/><datalist id="catalog-departments">{vals('department').map(v=><option key={v}>{v}</option>)}</datalist></label>}
      {['company','product_type','size','model','material','burners','finish'].includes(optionKind)&&<label>التصنيف<input list="catalog-categories" value={optionCategory} onChange={e=>setOptionCategory(e.target.value)} placeholder="اختر أو اكتب التصنيف"/><datalist id="catalog-categories">{vals('category',optionDepartment).map(v=><option key={v}>{v}</option>)}</datalist></label>}
      <label>القيمة الجديدة<input value={optionValue} onChange={e=>setOptionValue(e.target.value)} placeholder="اكتب أي قيمة"/></label><button className="primary" disabled={busy} onClick={addOption}>إضافة للقائمة</button>
    </div><div className="inventory-option-list">{options.map(o=><div className="inventory-chip" key={o.id}><span>{kinds.find(k=>k[0]===o.kind)?.[1]||o.kind}: {o.value}</span><button type="button" onClick={()=>deleteOption(o)}>حذف</button></div>)}</div></div></details>
    <form className="inventory-product-form" onSubmit={saveItem}><h3>{editing?'تعديل بيانات الصنف':'إضافة صنف جديد'}</h3>
      <div className="inventory-form-grid">
        <label>القسم<input list="form-departments" value={form.department} onChange={e=>changeField('department',e.target.value)} placeholder="اختر أو اكتب قسمًا"/><datalist id="form-departments">{vals('department').map(v=><option key={v}>{v}</option>)}</datalist></label>
        <label>التصنيف<input list="form-categories" value={form.category} onChange={e=>changeField('category',e.target.value)} placeholder="اختر أو اكتب تصنيفًا"/><datalist id="form-categories">{vals('category',form.department).map(v=><option key={v}>{v}</option>)}</datalist></label>
        {fields.filter(([key])=>!isFridgeBase||['company','size'].includes(key)).map(([key,label])=><label key={key}>{label}<input list={'form-'+key} value={form[key]} onChange={e=>changeField(key,e.target.value)} placeholder={'اختر أو اكتب '+label}/><datalist id={'form-'+key}>{vals(key,form.department,form.category).map(v=><option key={v}>{v}</option>)}</datalist></label>)}
        <label>الكمية<input type="number" min="0" step="1" value={form.qty} onChange={e=>changeField('qty',e.target.value)}/></label>
        <label>سعر الشراء (اختياري)<input type="number" min="0" step="0.01" value={form.buy} onChange={e=>changeField('buy',e.target.value)} placeholder="يمكن تركه فارغًا"/></label>
        <label>سعر البيع (اختياري)<input type="number" min="0" step="0.01" value={form.sell} onChange={e=>changeField('sell',e.target.value)} placeholder="يمكن تركه فارغًا"/></label>
      </div>
      {isFridgeBase?<p className="final-product-name">الاسم النهائي تلقائيًا: <b>{[form.category,form.company,form.size].filter(Boolean).join(' ')||'أدخل الشركة والمقاس'}</b></p>:<label className="final-product-name">الاسم النهائي للصنف — يتكون تلقائيًا ويمكن تعديله<input value={form.name} onChange={e=>changeField('name',e.target.value)} placeholder="سيتم تكوين الاسم من الحقول السابقة"/></label>}
      <div className="inventory-actions"><button className="primary" disabled={busy}>{busy?'جارٍ الحفظ...':editing?'حفظ التعديل':'حفظ الصنف'}</button>{editing&&<button type="button" className="refresh-button" onClick={()=>{setEditing(null);setForm(emptyForm);setNameManual(false);}}>إلغاء التعديل</button>}</div>
    </form>
    {error&&<div className="error">{error}</div>}{notice&&<div className="success">{notice}</div>}
    <div className="section-heading inventory-list-heading"><div><h3>أصناف {activeDepartment}</h3><p>{filteredItems.length} صنف</p></div><button type="button" className="primary" onClick={()=>{setEditing(null);setForm({...emptyForm,department:activeDepartment==='غير مصنف'?'':activeDepartment});setNameManual(false);}}>+ إضافة صنف</button></div>
    <div className="data-list">{filteredItems.length?filteredItems.map(x=><div className="data-row" key={x.id}><div><b>{stockDisplayName(x)}</b><small>{[x.category||x.cat,x.company,x.model,x.material,x.burners,x.finish,x.specifications].filter(Boolean).join(' · ')} | الكمية: {x.qty} | شراء: {x.buy??'غير محدد'} | بيع: {x.sell??'غير محدد'}</small></div><div className="inventory-actions">{isAdmin&&<><button type="button" className="refresh-button" onClick={()=>editItem(x)}>تعديل</button><button type="button" className="refresh-button" disabled={busy} onClick={()=>deleteItem(x)}>حذف</button></>}</div></div>):<p className="muted">لا توجد أصناف في هذا القسم حسب البحث الحالي.</p>}</div>
  </section>;
}


function CashWorkspace({supabase}) {
 const [rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [direction,setDirection]=useState('1'),[description,setDescription]=useState(''),[amount,setAmount]=useState('');
 async function load(){setError('');const {data,error}=await supabase.from('cash').select('id,description,amt,dir,created_at').order('created_at',{ascending:false});if(error){setError(error.message);return;}setRows(data||[]);}
 useEffect(()=>{load();},[]);
 const incoming=rows.filter(x=>Number(x.dir)===1).reduce((s,x)=>s+Number(x.amt||0),0),outgoing=rows.filter(x=>Number(x.dir)===-1).reduce((s,x)=>s+Number(x.amt||0),0);
 async function add(e){e.preventDefault();setError('');setNotice('');const n=Number(amount);if(!description.trim()||!(n>0)||!Number.isFinite(n)){setError('اكتب البيان ومبلغًا صحيحًا أكبر من صفر.');return;}setBusy(true);const {error}=await supabase.from('cash').insert({description:description.trim(),amt:Number(n.toFixed(2)),dir:Number(direction)});setBusy(false);if(error){setError(error.message);return;}setDescription('');setAmount('');setNotice('تم تسجيل الحركة في الخزينة.');await load();}
 return <section className="empty-panel" dir="rtl"><div className="section-heading"><div><h2>الخزينة</h2><p>حركة النقدية المسجلة.</p></div><button className="refresh-button" onClick={load}>تحديث</button></div><div className="stat-grid"><article className="stat"><span>الرصيد الحالي</span><strong>{(incoming-outgoing).toLocaleString('ar-EG',{maximumFractionDigits:2})} ج</strong></article><article className="stat"><span>إجمالي الداخل</span><strong>{incoming.toLocaleString('ar-EG',{maximumFractionDigits:2})} ج</strong></article><article className="stat"><span>إجمالي الخارج</span><strong>{outgoing.toLocaleString('ar-EG',{maximumFractionDigits:2})} ج</strong></article></div><form className="inventory-option-panel" onSubmit={add}><h3>إضافة حركة يدوية</h3><div className="inventory-form-grid"><label>نوع الحركة<select value={direction} onChange={e=>setDirection(e.target.value)}><option value="1">داخل</option><option value="-1">خارج</option></select></label><label>البيان<input value={description} onChange={e=>setDescription(e.target.value)} required/></label><label>المبلغ<input type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} required/></label></div><button className="primary" disabled={busy}>{busy?'جارٍ الحفظ...':'حفظ الحركة'}</button></form>{error&&<div className="error">{error}</div>}{notice&&<div className="success">{notice}</div>}<h3>الحركات من الأحدث للأقدم</h3>{rows.length?<div className="data-list">{rows.map(x=><div className="data-row" key={x.id}><span><b>{x.description||'حركة نقدية'}</b><small>{x.created_at?new Date(x.created_at).toLocaleString('ar-EG'):'—'}</small></span><b style={{color:Number(x.dir)===1?'#15803d':'#b91c1c'}}>{Number(x.dir)===1?'+':'−'}{Number(x.amt||0).toLocaleString('ar-EG',{maximumFractionDigits:2})} ج</b></div>)}</div>:<p className="muted">لا توجد حركات مسجلة.</p>}</section>;
}


function OverdueWorkspace({supabase,onOpenCustomer}) {
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const today=(()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)})();
 const fmt=n=>Number(n||0).toLocaleString('ar-EG',{maximumFractionDigits:2});
 const dateLabel=s=>s?new Date(s+'T12:00:00').toLocaleDateString('ar-EG',{year:'numeric',month:'long',day:'numeric'}):'—';
 const phoneKey=v=>String(v??'').replace(/\D/g,'');
 async function load(){
  setLoading(true);setError('');
  const [a,b,c,d]=await Promise.all([supabase.from('invoices').select('id,customer_id,price,down,adjustment'),supabase.from('customers').select('id,name,phone,address'),supabase.from('installments').select('id,invoice_id,n,amt,due_date').order('due_date'),supabase.from('payments').select('invoice_id,amount')]);
  const problem=a.error||b.error||c.error||d.error;if(problem){setError(problem.message);setLoading(false);return;}
  const paidByInvoice=new Map();for(const p of d.data||[]){const k=String(p.invoice_id);paidByInvoice.set(k,(paidByInvoice.get(k)||0)+Number(p.amount||0));}
  const byInvoice=new Map();for(const p of c.data||[]){if(Number(p.n)<=0)continue;const k=String(p.invoice_id);if(!byInvoice.has(k))byInvoice.set(k,[]);byInvoice.get(k).push(p);}
  const scheduleRows=[];for(const [key,schedule] of byInvoice){let credit=paidByInvoice.get(key)||0;schedule.sort((x,y)=>Number(x.n)-Number(y.n)||String(x.due_date).localeCompare(String(y.due_date)));const localRows=[];for(const p of schedule){const amount=Number(p.amt||0);const paidAmount=Number(Math.min(amount,Math.max(0,credit)).toFixed(2));credit=Number(Math.max(0,credit-paidAmount).toFixed(2));const outstanding=Number(Math.max(0,amount-paidAmount).toFixed(2));localRows.push({...p,paidAmount,outstanding,isPaid:outstanding<=0.005,isPartial:paidAmount>0.005&&outstanding>0.005});}scheduleRows.push(...localRows);}
  const invoices=a.data||[],customers=b.data||[],groups=new Map();
  for(const p of scheduleRows){if(p.outstanding<=0.005||p.due_date>=today)continue;const iv=invoices.find(x=>String(x.id)===String(p.invoice_id));if(!iv)continue;const k=String(iv.id);if(!groups.has(k))groups.set(k,{iv,amount:0,oldest:p.due_date});const g=groups.get(k);g.amount+=p.outstanding;if(p.due_date<g.oldest)g.oldest=p.due_date;}
  const result=[...groups.values()].filter(x=>x.amount>0.005).map(x=>{const customer=customers.find(v=>String(v.id)===String(x.iv.customer_id));const paymentsTotal=(d.data||[]).filter(p=>String(p.invoice_id)===String(x.iv.id)).reduce((s,p)=>s+Number(p.amount||0),0);const remaining=Math.max(0,Number(x.iv.price||0)-Number(x.iv.down||0)-paymentsTotal);return {...x,customer,remaining};}).sort((x,y)=>String(x.oldest).localeCompare(String(y.oldest))||Number(x.iv.id)-Number(y.iv.id));
  setRows(result);setLoading(false);
 }
 useEffect(()=>{load();},[]);
 const total=rows.reduce((s,x)=>s+x.amount,0);
 return <section className="empty-panel" dir="rtl"><div className="section-heading"><div><h2>المتأخرات</h2><p>الفواتير التي لديها أقساط متأخرة غير مسددة.</p></div><button type="button" className="refresh-button" onClick={load}>تحديث البيانات</button></div>
 <div className="stat-grid" style={{marginTop:16}}><article className="stat"><span>إجمالي المتأخرات</span><strong>{loading?'…':fmt(total)+' ج'}</strong></article><article className="stat"><span>عدد الفواتير المتأخرة</span><strong>{loading?'…':rows.length.toLocaleString('ar-EG')}</strong></article></div>
 {error&&<div className="error" style={{marginTop:14}}>{error}</div>}
 {loading?<p className="muted">جارٍ تحميل المتأخرات...</p>:rows.length?<div className="data-list" style={{marginTop:16}}>{rows.map(({iv,customer,amount,remaining,oldest})=>{const phone=phoneKey(customer?.phone);const message='السيد/ة: '+(customer?.name||'')+'\nنذكركم باستحقاق قسطكم بمبلغ '+fmt(amount)+' جنيه، على فاتورة رقم '+iv.id+'.\nيرجى التكرم بالسداد أو مراجعتنا للأهمية.\nمعرض أبو حسام للأجهزة الكهربائية';const href=phone?'https://wa.me/'+phone+'?text='+encodeURIComponent(message):undefined;return <article key={iv.id} className="overdue-invoice-card" onClick={()=>onOpenCustomer(iv.customer_id)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onOpenCustomer(iv.customer_id);}}}><div className="overdue-invoice-info"><b>{customer?.name||'عميل غير معروف'}</b><span>فاتورة رقم {iv.id}</span><span className="overdue-amount">المبلغ المتأخر: {fmt(amount)} جنيه</span><span>إجمالي الباقي: {fmt(remaining)} جنيه</span><small>أقدم قسط متأخر: {dateLabel(oldest)}</small></div><div className="overdue-card-actions"><CustomerNotice supabase={supabase} customer={customer||{id:iv.customer_id,name:'',address:''}} rows={[{invoiceId:iv.id,overdue:amount,remaining}]}/><a className={'refresh-button overdue-whatsapp'+(!phone?' disabled':'')} href={href} aria-disabled={!phone} onClick={e=>{e.stopPropagation();if(!phone)e.preventDefault();}} target={phone?'_blank':undefined} rel={phone?'noreferrer':undefined}>واتساب</a></div></article>;})}</div>:<p className="muted" style={{marginTop:16}}>لا توجد فواتير عليها مبالغ متأخرة.</p>}</section>;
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
  const [overdueCustomerId,setOverdueCustomerId]=useState(null);
  const [showStaffSignup, setShowStaffSignup] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminOverview, setAdminOverview] = useState({ employees: [], invitations: [] });
  const [adminOverviewLoading, setAdminOverviewLoading] = useState(false);
  const [inviteCreateBusy, setInviteCreateBusy] = useState(false);
  const [newInviteCode, setNewInviteCode] = useState('');
  const isNativeApp = Capacitor.isNativePlatform() || Boolean(window.__TAURI_INTERNALS__);
  const BACKUP_STORAGE_KEY = 'alhassan_last_full_backup_at';
  const [lastFullBackupAt, setLastFullBackupAt] = useState(() => { try { return localStorage.getItem(BACKUP_STORAGE_KEY) || ''; } catch { return ''; } });
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState('');
  const [backupNotice, setBackupNotice] = useState('');
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installHelpVisible, setInstallHelpVisible] = useState(() => { try { return !localStorage.getItem('alhassan_pwa_install_dismissed') && !window.matchMedia('(display-mode: standalone)').matches; } catch { return true; } });
  const [appInstalled, setAppInstalled] = useState(() => { try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch { return false; } });
  const backupIsDue = !lastFullBackupAt || (Date.now() - new Date(lastFullBackupAt).getTime()) >= 30 * 24 * 60 * 60 * 1000;
  const [dashboard,setDashboard]=useState({sales:0,yesterdaySales:0,salesCount:0,customers:0,dueCount:0,dueAmount:0,overdueCount:0,overdueAmount:0,dueRows:[],monthCollection:0,previousMonthCollection:0,chart:[],loading:true,error:''});
  const [dashboardPeriod,setDashboardPeriod]=useState('day');
  const [dashboardSearch,setDashboardSearch]=useState('');
  const [dashboardSearchOpen,setDashboardSearchOpen]=useState(false);
  const [dashboardCustomers,setDashboardCustomers]=useState([]);
  const [dashboardInvoices,setDashboardInvoices]=useState([]);
  const dashboardToday=(()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)})();
  useEffect(()=>{const onPrompt=e=>{e.preventDefault();setInstallPrompt(e);setInstallHelpVisible(true);};const onInstalled=()=>{setAppInstalled(true);setInstallPrompt(null);setInstallHelpVisible(false);};window.addEventListener('beforeinstallprompt',onPrompt);window.addEventListener('appinstalled',onInstalled);return()=>{window.removeEventListener('beforeinstallprompt',onPrompt);window.removeEventListener('appinstalled',onInstalled);};},[]);
  async function installApp(){if(!installPrompt)return;installPrompt.prompt();try{await installPrompt.userChoice;}catch{}setInstallPrompt(null);}
  function dismissInstallHelp(){setInstallHelpVisible(false);try{localStorage.setItem('alhassan_pwa_install_dismissed','1');}catch{}}
  useEffect(()=>{let active=true;if(!session?.user||!supabase)return;
    async function loadDashboard(){
      const [legacySalesRes,newSalesRes,customersRes,instRes,paymentsRes,cashRes]=await Promise.all([
        supabase.from('invoices').select('id,customer_id,price,down,adjustment,sale_date'),
        supabase.from('sale_invoices').select('id,customer_id,customer_name,total,created_at'),
        supabase.from('customers').select('id,name,phone'),
        supabase.from('installments').select('invoice_id,n,amt,due_date'),
        supabase.from('payments').select('invoice_id,amount,paid_at'),
        supabase.from('cash').select('amt,dir,created_at')
      ]);
      const error=legacySalesRes.error||newSalesRes.error||customersRes.error||instRes.error||paymentsRes.error||cashRes.error;
      if(!active)return;
      if(error){setDashboard(v=>({...v,loading:false,error:error.message}));return;}
      const customers=customersRes.data||[];
      setDashboardCustomers(customers);
      setDashboardInvoices([...(legacySalesRes.data||[]),...(newSalesRes.data||[])]);
      const customerById=new Map(customers.map(c=>[String(c.id),c]));
      const legacySales=(legacySalesRes.data||[]).filter(x=>x.sale_date).map(x=>({date:String(x.sale_date).slice(0,10),amount:Number(x.price||0),customer_id:x.customer_id,invoice_id:x.id}));
      const newSales=(newSalesRes.data||[]).filter(x=>x.created_at).map(x=>({date:String(x.created_at).slice(0,10),amount:Number(x.total||0),customer_id:x.customer_id,invoice_id:x.id}));
      const allSales=[...legacySales,...newSales];
      const today=new Date(dashboardToday+'T00:00:00');
      const dateKey=d=>{const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10);};
      const shiftDays=(date,n)=>{const d=new Date(date+'T00:00:00');d.setDate(d.getDate()+n);return dateKey(d);};
      const monthKey=d=>d.slice(0,7);
      const yesterday=shiftDays(today,-1);
      const currentMonth=monthKey(dashboardToday);
      const prevMonthDate=new Date(today.getFullYear(),today.getMonth()-1,1);
      const previousMonth=monthKey(dateKey(prevMonthDate));
      const todaySales=allSales.filter(x=>x.date===dashboardToday);
      const yesterdaySales=allSales.filter(x=>x.date===yesterday);
      const cashRows=cashRes.data||[];
      const monthCollection=cashRows.filter(x=>Number(x.dir)===1&&String(x.created_at||'').slice(0,7)===currentMonth).reduce((s,x)=>s+Number(x.amt||0),0);
      const previousMonthCollection=cashRows.filter(x=>Number(x.dir)===1&&String(x.created_at||'').slice(0,7)===previousMonth).reduce((s,x)=>s+Number(x.amt||0),0);
      const paidByInvoice=new Map();
      for(const payment of paymentsRes.data||[]){const key=String(payment.invoice_id);paidByInvoice.set(key,(paidByInvoice.get(key)||0)+Number(payment.amount||0));}
      const schedulesByInvoice=new Map();
      for(const installment of instRes.data||[]){if(Number(installment.n)<=0)continue;const key=String(installment.invoice_id);if(!schedulesByInvoice.has(key))schedulesByInvoice.set(key,[]);schedulesByInvoice.get(key).push(installment);}
      const dueRows=[];
      for(const [invoiceId,rows] of schedulesByInvoice){
         let credit=paidByInvoice.get(invoiceId)||0;
         rows.sort((a,b)=>Number(a.n)-Number(b.n));
         const calculated=rows.map(installment=>{const amount=Number(installment.amt||0);const paid=Math.min(amount,Math.max(0,credit));credit=Math.max(0,credit-paid);return {...installment,amount,paid,outstanding:Math.max(0,amount-paid)};});
         const customer=customerById.get(String(invoice?.customer_id));
         for(const installment of calculated){if(installment.outstanding>0.005&&installment.due_date&&installment.due_date<=dashboardToday){const daysLate=Math.max(0,Math.floor((today-new Date(installment.due_date+'T00:00:00'))/86400000));dueRows.push({invoiceId,customerId:invoice?.customer_id,customerName:customer?.name||'عميل غير معروف',dueDate:installment.due_date,daysLate,amount:installment.outstanding});}}
       }
       dueRows.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||b.amount-a.amount);
      let chart=[];
      if(dashboardPeriod==='day'){
        chart=Array.from({length:7},(_,i)=>{const date=shiftDays(today,-6+i);return {label:new Date(date+'T00:00:00').toLocaleDateString('ar-EG',{day:'numeric',month:'short'}),value:allSales.filter(x=>x.date===date).reduce((s,x)=>s+x.amount,0)};});
      }else if(dashboardPeriod==='week'){
        const mondayOffset=(today.getDay()+6)%7;
        const thisMonday=new Date(today);thisMonday.setDate(today.getDate()-mondayOffset);
        chart=Array.from({length:7},(_,i)=>{const start=new Date(thisMonday);start.setDate(thisMonday.getDate()-(6-i)*7);const end=new Date(start);end.setDate(start.getDate()+7);const startKey=dateKey(start),endKey=dateKey(end);return {label:'أسبوع '+(i+1),value:allSales.filter(x=>x.date>=startKey&&x.date<endKey).reduce((s,x)=>s+x.amount,0)};});
      }else{
        chart=Array.from({length:7},(_,i)=>{const d=new Date(today.getFullYear(),today.getMonth()-(6-i),1);const key=monthKey(dateKey(d));return {label:d.toLocaleDateString('ar-EG',{month:'short'}),value:allSales.filter(x=>x.date.slice(0,7)===key).reduce((s,x)=>s+x.amount,0)};});
      }
      if(!active)return;
      setDashboard({sales:todaySales.reduce((s,x)=>s+x.amount,0),yesterdaySales:yesterdaySales.reduce((s,x)=>s+x.amount,0),salesCount:todaySales.length,customers:customers.length,dueCount:dueRows.filter(x=>x.daysLate===0).length,dueAmount:dueRows.filter(x=>x.daysLate===0).reduce((s,x)=>s+x.amount,0),overdueCount:dueRows.filter(x=>x.daysLate>0).length,overdueAmount:dueRows.filter(x=>x.daysLate>0).reduce((s,x)=>s+x.amount,0),dueRows,monthCollection,previousMonthCollection,chart,loading:false,error:''});
    }
    loadDashboard();return()=>{active=false};
  },[session?.user?.id,dashboardToday,dashboardPeriod]);


  useEffect(() => {
    let mounted = true;
    if (!supabase) { setLoading(false); return; }

    async function initialize() {
      try {
        // Restore an existing signed-in session first. Do not block returning users
        // on the first-admin setup RPC, which is only needed when no session exists.
        const { data: sessionData, error: sessionError } = await Promise.race([
          supabase.auth.getSession(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('AUTH_CHECK_TIMEOUT')), 12000))
        ]);
        if (!mounted) return;
        if (sessionError) throw sessionError;
        const currentSession = sessionData?.session ?? null;
        setSession(currentSession);
        if (currentSession) {
          setSetupRequired(false);
          return;
        }
        const { data: setupData, error: setupError } = await Promise.race([
          supabase.rpc('alhassan_setup_required'),
          new Promise((_, reject) => setTimeout(() => reject(new Error('SETUP_CHECK_TIMEOUT')), 12000))
        ]);
        if (!mounted) return;
        if (setupError) throw setupError;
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
      setNotice(data?.session ? 'تم إنشاء حساب الشريك بنجاح.' : 'تم إرسال طلب التسجيل. راجع بريدك لتأكيد الحساب ثم سجّل الدخول.');
    } catch (err) {
      const msg=String(err?.message||'');
      if (/STAFF_INVITE_INVALID|invite|invitation/i.test(msg)) setError('كود الدعوة غير صحيح أو مستخدم من قبل أو انتهت صلاحيته.');
      else if (/already registered|already been registered/i.test(msg)) setError('هذا البريد الإلكتروني مسجل بالفعل. جرّب تسجيل الدخول.');
      else setError('تعذر إنشاء الحساب. راجع البيانات وكود الدعوة وحاول مرة أخرى.');
    } finally { setSubmitting(false); }
  }

  async function createStaffInvite() {
    if (inviteCreateBusy) return;
    setError(''); setNotice(''); setNewInviteCode(''); setInviteCreateBusy(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('alhassan_create_staff_invite');
      if (rpcError) throw rpcError;
      const code = typeof data === 'string' ? data : data?.code;
      if (!code) throw new Error('لم يرجع النظام كود الدعوة.');
      setNewInviteCode(code);
      setNotice('تم إنشاء كود دعوة جديد. انسخه واحتفظ به؛ لن يظهر مرة أخرى بعد مغادرة الصفحة.');
      await loadAdminOverview();
    } catch (err) {
      const msg = String(err?.message || '');
      setError(/function .*alhassan_create_staff_invite.*not found|schema cache/i.test(msg)
        ? 'ميزة إنشاء الدعوات تحتاج تطبيق تحديث قاعدة البيانات المرفق مع هذا الإصلاح.'
        : /ADMIN_ONLY/i.test(msg) ? 'إنشاء أكواد الدعوة متاح لحساب المدير فقط.' : 'تعذر إنشاء كود الدعوة: ' + msg);
    } finally { setInviteCreateBusy(false); }
  }

  async function copyNewInviteCode() {
    if (!newInviteCode) return;
    try {
      await navigator.clipboard.writeText(newInviteCode);
      setNotice('تم نسخ كود الدعوة.');
    } catch {
      setNotice('انسخ الكود يدويًا من المربع الظاهر.');
    }
  }

  async function loadAdminOverview() {
    setAdminOverviewLoading(true);
    const {data,error:rpcError}=await supabase.rpc('alhassan_admin_staff_overview');
    if (rpcError) setError('تعذر تحميل الشركاء والدعوات. شغّل تحديث قاعدة البيانات أولاً.');
    else { setAdminOverview(data || {employees:[],invitations:[]}); setError(''); }
    setAdminOverviewLoading(false);
  }

  async function downloadFullBackup() {
    if (backupBusy) return;
    setBackupBusy(true); setBackupError(''); setBackupNotice('');
    try {
      const exportedAt = new Date().toISOString();
      async function readAll(table) {
        const rows=[]; const pageSize=1000; let offset=0;
        while(true) {
          const {data,error:readError}=await supabase.from(table).select('*').order('id',{ascending:true}).range(offset,offset+pageSize-1);
          if(readError) throw new Error('تعذر تصدير '+table+': '+readError.message);
          const page=data||[]; rows.push(...page); if(page.length<pageSize) break; offset+=pageSize;
        }
        return rows;
      }
      const [customers,invoices,installments,payments]=await Promise.all([
        readAll('customers'),readAll('invoices'),readAll('installments'),readAll('payments')
      ]);
      const customerById=new Map(customers.map(x=>[String(x.id),x]));
      const invoiceById=new Map(invoices.map(x=>[String(x.id),x]));
      const paidByInvoice=new Map();
      for(const p of payments) paidByInvoice.set(String(p.invoice_id),(paidByInvoice.get(String(p.invoice_id))||0)+Number(p.amount||0));
      const installmentRows=installments.map(row=>{
        const invoice=invoiceById.get(String(row.invoice_id))||{};
        const customer=customerById.get(String(invoice.customer_id))||{};
        return {
          'رقم الفاتورة':row.invoice_id,'اسم العميل':customer.name||'','تليفون العميل':customer.phone||'',
          'الصنف':invoice.item||'','رقم القسط':row.n,'قيمة القسط':Number(row.amt||0),
          'تاريخ الاستحقاق':row.due_date||'','مسدد حسب الجدول':row.done?'نعم':'لا',
          'إجمالي المدفوع على الفاتورة':paidByInvoice.get(String(row.invoice_id))||0
        };
      });
      const totalInvoices=invoices.reduce((s,x)=>s+Number(x.price||0),0);
      const totalDown=invoices.reduce((s,x)=>s+Number(x.down||0),0);
      const totalPayments=payments.reduce((s,x)=>s+Number(x.amount||0),0);
      const totalAdjustment=invoices.reduce((s,x)=>s+Number(x.adjustment||0),0);
      const workbook=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.json_to_sheet(customers.length?customers:[{'ملاحظة':'لا يوجد عملاء'}]),'العملاء');
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.json_to_sheet(installmentRows.length?installmentRows:[{'ملاحظة':'لا توجد أقساط'}]),'الأقساط');
      const summary=[
        ['ملخص نسخة تطبيق الحسن','القيمة'],
        ['تاريخ النسخة',exportedAt],
        ['عدد العملاء',customers.length],
        ['عدد الفواتير',invoices.length],
        ['عدد الأقساط',installments.length],
        ['إجمالي الفواتير',totalInvoices],
        ['إجمالي المقدمات',totalDown],
        ['إجمالي الدفعات المسجلة',totalPayments],
        ['إجمالي التسويات / التعديلات',totalAdjustment],
        ['إجمالي المتبقي المحسوب',totalInvoices-totalDown-totalPayments-totalAdjustment]
      ];
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet(summary),'الملخص');
      const fileName='alhassan-backup-'+exportedAt.slice(0,10)+'.xlsx';
      await saveExcelWorkbook(workbook,fileName);
      try { localStorage.setItem(BACKUP_STORAGE_KEY,exportedAt); } catch {}
      setLastFullBackupAt(exportedAt); setBackupNotice('تم تنزيل نسخة Excel الاحتياطية بنجاح.');
    } catch (err) { setBackupError(err?.message || 'تعذر إنشاء النسخة الاحتياطية. لم يتم تحديث تاريخ آخر نسخة.'); }
    finally { setBackupBusy(false); }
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
      if(active){const role=String(data?.role||'').trim().toLocaleLowerCase('ar');setIsAdmin(['admin','administrator','owner','مدير','المدير'].includes(role));}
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
    <p className="muted">{showStaffSignup ? 'إنشاء حساب شريك باستخدام كود دعوة' : 'سجّل الدخول للمتابعة'}</p>
    {showStaffSignup && <label>الاسم بالكامل<input value={fullName} onChange={e=>setFullName(e.target.value)} required autoComplete="name" placeholder="اسم الشريك" /></label>}
    <label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email" placeholder="name@example.com" /></label>
    <label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={showStaffSignup ? 'new-password' : 'current-password'} placeholder="8 أحرف على الأقل" /></label>
    {showStaffSignup && <label>كود الدعوة<input value={inviteCode} onChange={e=>setInviteCode(e.target.value)} required autoComplete="off" placeholder="أدخل كود الدعوة" /></label>}
    {error && <div className="error"><AlertCircle size={17}/>{error}</div>}
    {notice && <div className="success">{notice}</div>}
    <button className="primary" type="submit" disabled={submitting}>{submitting ? 'جارٍ التنفيذ...' : showStaffSignup ? 'تسجيل الشريك' : <><LogIn size={18}/> تسجيل الدخول</>}</button>
    <button type="button" className="secondary-action" onClick={()=>{setShowStaffSignup(v=>!v);setError('');setNotice('');setPassword('');}}>{showStaffSignup ? 'العودة إلى تسجيل الدخول' : 'تسجيل شريك جديد'}</button>
    {!showStaffSignup && <small>تسجيل الشريك يتطلب كود دعوة صالحًا من المدير.</small>}
  </form></main>;

  const searchQuery=dashboardSearch.trim().toLocaleLowerCase('ar');
  const searchDigits=dashboardSearch.replace(/\D/g,'');
  const quickSearchResults=searchQuery?[
    ...dashboardCustomers.filter(c=>String(c.name||'').toLocaleLowerCase('ar').includes(searchQuery)||(searchDigits&&String(c.phone||'').replace(/\D/g,'').includes(searchDigits))).slice(0,5).map(c=>({kind:'customer',id:c.id,label:c.name||'عميل',sub:c.phone||'فتح ملف العميل',customerId:c.id})),
    ...dashboardInvoices.filter(v=>String(v.id)===dashboardSearch||String(v.id).includes(dashboardSearch)).slice(0,5).map(v=>({kind:'invoice',id:v.id,label:'فاتورة رقم '+v.id,sub:v.customer_name||dashboardCustomers.find(c=>String(c.id)===String(v.customer_id))?.name||'فتح ملف الفاتورة',customerId:v.customer_id}))
  ].slice(0,7):[];
  const items = [{id:'overview',label:'الرئيسية',icon:Package},{id:'sales',label:'فاتورة البيع',icon:ShoppingCart},{id:'purchases',label:'فاتورة الشراء',icon:Package},{id:'suppliers',label:'الموردين',icon:Truck},{id:'customers',label:'العملاء والأقساط',icon:Users},{id:'overdue',label:'المتأخرات',icon:AlertCircle},{id:'cash',label:'الخزينة',icon:Wallet},{id:'daily',label:'اليومية',icon:CalendarDays},{id:'farm',label:'الأرض الزراعية',icon:Sprout},{id:'inventory',label:'المخزون',icon:Package},{id:'settings',label:'الإعدادات',icon:Settings}];
  return <div className="app-shell"><aside className="sidebar"><div className="side-brand"><div className="brand-mark small">ح</div><div><b>الحسن</b><small>للأجهزة والأدوات المنزلية</small></div></div><nav>{items.map(item=><button key={item.id} className={section===item.id?'nav-item active':'nav-item'} onClick={()=>setSection(item.id)}><item.icon size={19}/>{item.label}</button>)}</nav><button className="logout" onClick={signOut} disabled={signingOut}><LogOut size={18}/>{signingOut ? 'جارٍ تسجيل الخروج...' : 'تسجيل الخروج'}</button></aside><main className="content"><header><div><p className="eyebrow">لوحة التحكم</p><h1>{items.find(x=>x.id===section)?.label}</h1></div><span className="user-pill">{session.user.email}</span></header>{error && <div className="error">{error}</div>}{section==='overview'?<div className="dashboard-home" onClick={()=>{if(dashboardSearchOpen)setDashboardSearchOpen(false);}}>
      <div className="dashboard-toolbar" onClick={e=>e.stopPropagation()}>
        <div className="dashboard-search-wrap">
          <Search size={19}/>
          <input value={dashboardSearch} onFocus={()=>setDashboardSearchOpen(true)} onChange={e=>{setDashboardSearch(e.target.value);setDashboardSearchOpen(true);}} placeholder="ابحث باسم العميل أو رقم الفاتورة..." aria-label="بحث سريع عن عميل أو فاتورة"/>
          {dashboardSearch&&<button type="button" className="search-clear" onClick={()=>{setDashboardSearch('');setDashboardSearchOpen(false);}}>×</button>}
          {dashboardSearchOpen&&searchQuery&&<div className="dashboard-search-results">
            {quickSearchResults.length?quickSearchResults.map(r=><button type="button" key={r.kind+'-'+r.id} onClick={()=>{setOverdueCustomerId(r.customerId);setSection('customers');setDashboardSearch('');setDashboardSearchOpen(false);}}><b>{r.label}</b><small>{r.sub}</small></button>):<p>لا توجد نتائج مطابقة.</p>}
          </div>}
        </div>
        <button type="button" className="primary dashboard-new-invoice" onClick={()=>setSection('sales')}><Plus size={18}/> فاتورة جديدة</button>
      </div>
      {backupIsDue&&<div className="backup-reminder backup-reminder-compact"><AlertCircle size={15}/> لم يتم تنزيل نسخة احتياطية هذا الشهر</div>}
      {!isNativeApp&&!appInstalled&&installHelpVisible&&<div className="pwa-install-banner"><div><b>ثبّت تطبيق الحسن على موبايلك</b><small>{installPrompt?'اضغط تثبيت لإضافة التطبيق للشاشة الرئيسية.':'من قائمة Chrome ⋮ اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'}</small></div>{installPrompt?<button type="button" className="primary" onClick={installApp}>تثبيت التطبيق</button>:<button type="button" className="refresh-button" onClick={dismissInstallHelp}>إخفاء</button>}</div>}
      <div className="welcome dashboard-welcome"><div><h2>أهلاً بك في نظام الحسن</h2><p>ملخص المبيعات والتحصيل والأقساط في مكان واحد.</p></div><Package size={42}/></div>
      <div className="stat-grid dashboard-stat-grid">
        <button type="button" className="stat dashboard-card" onClick={()=>setSection('sales')}><span>مبيعات اليوم</span><strong>{dashboard.loading?'…':dashboard.sales.toLocaleString('ar-EG',{maximumFractionDigits:2})+' ج'}</strong><small>{dashboard.loading?'جارٍ التحميل':`مقارنة بالأمس: ${dashboard.sales-dashboard.yesterdaySales>=0?'زيادة ':'انخفاض '}${Math.abs(dashboard.sales-dashboard.yesterdaySales).toLocaleString('ar-EG')} ج · ${dashboard.salesCount} فاتورة`}</small></button>
        <button type="button" className="stat dashboard-card" onClick={()=>setSection('customers')}><span>إجمالي العملاء</span><strong>{dashboard.loading?'…':dashboard.customers.toLocaleString('ar-EG')}</strong><small>عدد العملاء المسجلين في قاعدة بياناتك</small></button>
        <button type="button" className="stat dashboard-card" onClick={()=>setSection('overdue')}><span>الأقساط المستحقة والمتأخرة</span><strong>{dashboard.loading?'…':(dashboard.dueCount+dashboard.overdueCount).toLocaleString('ar-EG')+' قسط'}</strong><small>مستحق اليوم: {dashboard.dueCount} · متأخر: {dashboard.overdueCount} قسط</small></button>
        <button type="button" className="stat dashboard-card" onClick={()=>setSection('cash')}><span>إجمالي تحصيل الشهر</span><strong>{dashboard.loading?'…':dashboard.monthCollection.toLocaleString('ar-EG',{maximumFractionDigits:2})+' ج'}</strong><small>مقارنة بالشهر السابق: {dashboard.monthCollection-dashboard.previousMonthCollection>=0?'زيادة ':'انخفاض '}{Math.abs(dashboard.monthCollection-dashboard.previousMonthCollection).toLocaleString('ar-EG')} ج</small></button>
      </div>
      {dashboard.error&&<div className="error">تعذر تحميل بيانات لوحة التحكم: {dashboard.error}</div>}
      <div className="dashboard-panels">
        <section className="empty-panel dashboard-due-panel">
          <div className="section-heading"><div><h2>الأقساط المستحقة والمتأخرة</h2><p>أسماء العملاء والمبالغ المستحقة حتى اليوم.</p></div><button type="button" className="refresh-button" onClick={()=>setSection('overdue')}>عرض الكل</button></div>
          {dashboard.loading?<p className="muted">جارٍ تحميل الأقساط...</p>:dashboard.dueRows.length?<div className="dashboard-due-list">{dashboard.dueRows.slice(0,7).map((r,i)=><button type="button" className="dashboard-due-row" key={r.invoiceId+'-'+r.dueDate+'-'+i} onClick={()=>{setOverdueCustomerId(r.customerId);setSection('customers');}}><span className="dashboard-due-customer"><b>{r.customerName}</b><small>فاتورة #{r.invoiceId} · {new Date(r.dueDate+'T00:00:00').toLocaleDateString('ar-EG')}</small></span><span className="dashboard-due-amount"><b>{r.amount.toLocaleString('ar-EG',{maximumFractionDigits:2})} ج</b><small className={r.daysLate>0?'late-text':'today-text'}>{r.daysLate>0?'متأخر '+r.daysLate+' يوم':'مستحق اليوم'}</small></span></button>)}</div>:<div className="dashboard-empty">لا توجد أقساط مستحقة أو متأخرة حاليًا.</div>}
        </section>
        <section className="empty-panel dashboard-chart-panel">
          <div className="section-heading"><div><h2>المبيعات</h2><p>مبيعات مسجلة من فواتيرك الفعلية.</p></div><TrendingUp size={22}/></div>
          <div className="dashboard-chart-tabs"><button type="button" className={dashboardPeriod==='day'?'active':''} onClick={()=>setDashboardPeriod('day')}>يومي</button><button type="button" className={dashboardPeriod==='week'?'active':''} onClick={()=>setDashboardPeriod('week')}>أسبوعي</button><button type="button" className={dashboardPeriod==='month'?'active':''} onClick={()=>setDashboardPeriod('month')}>شهري</button></div>
          <div className="dashboard-chart-total">{dashboard.loading?'…':dashboard.chart.reduce((s,x)=>s+x.value,0).toLocaleString('ar-EG',{maximumFractionDigits:0})+' ج'}</div>
          <div className="dashboard-chart" dir="ltr">
            {(()=>{const values=dashboard.chart.map(x=>x.value);const max=Math.max(1,...values);const coords=values.map((v,i)=>({x:12+i*(276/Math.max(1,values.length-1)),y:94-(v/max)*76}));return <svg viewBox="0 0 300 120" role="img" aria-label="رسم بياني للمبيعات"><line x1="10" y1="96" x2="290" y2="96" stroke="#dbe5f3" strokeWidth="1"/><polyline points={coords.map(p=>p.x+','+p.y).join(' ')} fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{coords.map((p,i)=><g key={i}><circle cx={p.x} cy={p.y} r="4" fill="#fff" stroke="#2563eb" strokeWidth="2"/><title>{dashboard.chart[i]?.label}: {dashboard.chart[i]?.value.toLocaleString('ar-EG')} ج</title></g>)}</svg>})()}
          </div>
          <div className="dashboard-chart-labels">{dashboard.chart.map((x,i)=><span key={i}>{x.label}</span>)}</div>
        </section>
      </div>
    </div>:section==='settings' ? <div className="settings-stack">
      <section className="empty-panel backup-panel"><div className="section-heading"><div><h2>النسخة الاحتياطية</h2><p>ملف Excel يحتوي على شيت للعملاء وشيت للأقساط وشيت للملخص.</p></div></div><p className="muted">{lastFullBackupAt ? 'آخر نسخة تم تجهيزها: ' + new Date(lastFullBackupAt).toLocaleString('ar-EG') : 'لم يتم تسجيل تنزيل نسخة احتياطية على هذا الجهاز حتى الآن.'}</p>{backupError && <div className="error">{backupError}</div>}{backupNotice && <div className="success">{backupNotice}</div>}<button type="button" className="primary" disabled={backupBusy} onClick={downloadFullBackup}>{backupBusy ? 'جارٍ تجهيز النسخة الاحتياطية...' : 'تنزيل نسخة احتياطية'}</button><small className="muted">يتم تحديث تذكير الثلاثين يومًا بعد تنزيل الملف. لا تتضمن النسخة كلمات المرور أو أسرار أكواد الدعوة.</small></section>
    {!isAdmin ? <div className="empty-panel"><h2>الإعدادات</h2><p>إدارة الشركاء والدعوات متاحة لحساب المدير فقط.</p></div> : <>
      <section className="empty-panel"><div className="section-heading"><div><h2>الشركاء</h2><p>الحسابات المسجلة في النظام.</p></div><button className="refresh-button" onClick={loadAdminOverview}>تحديث</button></div>
        {adminOverviewLoading ? <p>جارٍ تحميل الشركاء...</p> : adminOverview.employees.length ? <div className="data-list">{adminOverview.employees.map((p,i)=><div className="data-row" key={p.id||i}><div><b>{p.full_name||'شريك'}</b><small>{p.email||''}</small></div><span className="status-chip active">شريك</span></div>)}</div> : <p className="muted">لا يوجد شركاء مسجلون حتى الآن.</p>}
      </section>
      <section className="empty-panel"><div className="section-heading"><div><h2>أكواد الدعوة</h2><p>حالة كل كود محفوظ في قاعدة البيانات.</p></div><div className="section-actions"><button type="button" className="primary" onClick={createStaffInvite} disabled={inviteCreateBusy}>{inviteCreateBusy ? "جارٍ إنشاء الكود..." : "＋ إنشاء كود دعوة جديد"}</button><button type="button" className="refresh-button" onClick={loadAdminOverview}>تحديث الحالة</button></div></div>{newInviteCode && <div className="success invite-created-code" dir="rtl"><b>كود الدعوة الجديد (يظهر مرة واحدة):</b><code dir="ltr">{newInviteCode}</code><button type="button" className="refresh-button" onClick={copyNewInviteCode}>نسخ الكود</button></div>}
        {adminOverviewLoading ? <p>جارٍ تحميل الأكواد...</p> : adminOverview.invitations.length ? <div className="data-list">{adminOverview.invitations.map((v,i)=><div className="data-row" key={v.id||i}><div><b>دعوة #{i+1}</b><small>{v.expires_at ? 'تنتهي: '+new Date(v.expires_at).toLocaleString('ar-EG') : 'بلا تاريخ انتهاء'}</small></div><span className={'status-chip '+(v.status==='مستخدم'?'used':v.status==='منتهي'?'expired':'active')}>{v.status}</span></div>)}</div> : <p className="muted">لا توجد أكواد دعوة.</p>}
      </section>
    </>}
  </div> : section==='sales' ? <InvoiceWorkspace mode="sale"/> : section==='purchases' ? <InvoiceWorkspace mode="purchase"/> : section==='suppliers' ? <SuppliersWorkspace supabase={supabase}/> : section==='inventory' ? <InventoryWorkspace isAdmin={isAdmin}/> : section==='cash' ? <CashWorkspace supabase={supabase}/> : section==='customers' ? <CustomersWorkspace supabase={supabase} isAdmin={isAdmin} initialReportDate={dashboardToday} initialReportMode="day" initialCustomerId={overdueCustomerId}/> : section==='overdue' ? <OverdueWorkspace supabase={supabase} onOpenCustomer={id=>{setOverdueCustomerId(id);setSection('customers');}}/> : section==='daily' ? <DailyLedger supabase={supabase}/> : section==='farm' ? <FarmWorkspace supabase={supabase}/> : <div className="empty-panel"><h2>{items.find(x=>x.id===section)?.label}</h2><p>القسم جاهز لاستكمال ربطه بقاعدة البيانات.</p></div>}</main></div>;
}
