import React,{useEffect,useMemo,useState} from 'react';

const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const money=n=>Number(n||0).toLocaleString('ar-EG',{maximumFractionDigits:2});
const dateText=s=>s?new Date(s+'T12:00:00').toLocaleDateString('ar-EG'):'—';

export default function SuppliersWorkspace({supabase}){
  const [suppliers,setSuppliers]=useState([]);
  const [invoices,setInvoices]=useState([]);
  const [items,setItems]=useState([]);
  const [payments,setPayments]=useState([]);
  const [installments,setInstallments]=useState([]);
  const [selected,setSelected]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [paymentInvoice,setPaymentInvoice]=useState('');
  const [amount,setAmount]=useState('');
  const [paidAt,setPaidAt]=useState(today());
  const [note,setNote]=useState('');
  const [editingPayment,setEditingPayment]=useState(null);
  const [newSupplier,setNewSupplier]=useState(false);
  const [supplierName,setSupplierName]=useState('');
  const [supplierPhone,setSupplierPhone]=useState('');
  const [openingBalance,setOpeningBalance]=useState('0');
  const [openingBalanceSupported,setOpeningBalanceSupported]=useState(true);
  const [savingOpeningBalance,setSavingOpeningBalance]=useState(false);

  async function load(){
    setError('');
    const [s,i,it,p,sch]=await Promise.all([
      supabase.from('suppliers').select('id,name,phone,opening_balance,created_at').order('name'),
      supabase.from('purchase_invoices').select('id,supplier_id,supplier_name,total,paid,remaining,purchase_date,created_at,payment_frequency,installment_amount,first_due_date').order('purchase_date',{ascending:false}).order('id',{ascending:false}),
      supabase.from('purchase_items').select('id,purchase_invoice_id,product_name,quantity,buy_price,total').order('id'),
      supabase.from('supplier_payments').select('id,supplier_id,purchase_invoice_id,amount,note,paid_at,created_at').order('paid_at',{ascending:false}),
      supabase.from('supplier_installments').select('id,purchase_invoice_id,supplier_id,n,amount,due_date,paid_amount,done').order('due_date')
    ]);
    // Older databases may not yet have opening_balance. Retry the core supplier
    // list without that optional field so this schema mismatch cannot hide names.
    let supplierResult=s;
    if(s.error){
      supplierResult=await supabase.from('suppliers').select('id,name,phone,created_at').order('name');
      setOpeningBalanceSupported(false);
    } else {
      setOpeningBalanceSupported(true);
    }
    if(supplierResult.error){
      setSuppliers([]);
      setError('تعذر تحميل أسماء الموردين: '+supplierResult.error.message);
      return;
    }
    const supplierRows=(supplierResult.data||[]).map(row=>({...row,opening_balance:Number(row.opening_balance||0)}));
    setSuppliers(supplierRows);
    if(s.error&&!supplierResult.error)setNotice('تم تحميل الموردين. حقل الرصيد السابق غير موجود في قاعدة البيانات الحالية، لذلك تم إيقافه مؤقتًا دون التأثير على أسماء الموردين أو الفواتير.');
    if(!selected&&supplierRows.length)setSelected(String(supplierRows[0].id));
    setInvoices(i.error?[]:(i.data||[]));
    setItems(it.error?[]:(it.data||[]));
    setPayments(p.error?[]:(p.data||[]));
    setInstallments(sch.error?[]:(sch.data||[]));
    const auxiliaryError=i.error||it.error||p.error||sch.error;
    if(auxiliaryError)setError('تم تحميل الموردين، لكن تعذر تحميل بعض تفاصيل الحساب: '+auxiliaryError.message);
  }
  useEffect(()=>{load();},[]);
  const selectedSupplier=suppliers.find(x=>String(x.id)===String(selected));
  const supplierInvoices=useMemo(()=>invoices.filter(x=>String(x.supplier_id)===String(selected)),[invoices,selected]);
  const supplierPayments=useMemo(()=>payments.filter(x=>String(x.supplier_id)===String(selected)),[payments,selected]);
  const supplierInstallments=useMemo(()=>installments.filter(x=>String(x.supplier_id)===String(selected)),[installments,selected]);
  const totals=useMemo(()=>({
    purchased:supplierInvoices.reduce((n,x)=>n+Number(x.total||0),0),
    paid:supplierInvoices.reduce((n,x)=>n+Number(x.paid||0),0),
    remaining:supplierInvoices.reduce((n,x)=>n+Number(x.remaining||0),0),
    opening:Number(selectedSupplier?.opening_balance||0),
    totalDue:supplierInvoices.reduce((n,x)=>n+Number(x.remaining||0),0)+Number(selectedSupplier?.opening_balance||0)
  }),[supplierInvoices,selectedSupplier?.opening_balance]);
  const due=useMemo(()=>supplierInstallments.filter(x=>!x.done&&Number(x.amount||0)-Number(x.paid_amount||0)>0.005).sort((a,b)=>String(a.due_date).localeCompare(String(b.due_date))),[supplierInstallments]);
  const overdue=due.filter(x=>x.due_date<today());
  useEffect(()=>{setOpeningBalance(String(selectedSupplier?.opening_balance??0));},[selectedSupplier?.id,selectedSupplier?.opening_balance]);

  async function addSupplier(e){
    e.preventDefault();setError('');setNotice('');
    if(!supplierName.trim())return setError('اكتب اسم المورد.');
    setBusy(true);
    const supplierPayload={name:supplierName.trim(),phone:supplierPhone.trim()||null};
    if(openingBalanceSupported)supplierPayload.opening_balance=0;
    const supplierSelect=openingBalanceSupported?'id,name,phone,opening_balance,created_at':'id,name,phone,created_at';
    const {data,error}=await supabase.from('suppliers').insert(supplierPayload).select(supplierSelect).single();
    setBusy(false);
    if(error){setError(error.message);return;}
    setSuppliers(old=>[...old,data].sort((a,b)=>a.name.localeCompare(b.name,'ar')));
    setSelected(String(data.id));setSupplierName('');setSupplierPhone('');setNewSupplier(false);setNotice('تمت إضافة المورد.');
  }

  async function saveOpeningBalance(e){
    e.preventDefault();setError('');setNotice('');
    if(!openingBalanceSupported)return setError('حقل الرصيد السابق غير موجود في قاعدة البيانات الحالية. لم يتم حفظ أي تغيير.');
    const value=Number(openingBalance);
    if(!Number.isFinite(value)||value<0)return setError('الرصيد السابق يجب أن يكون صفرًا أو مبلغًا موجبًا.');
    setSavingOpeningBalance(true);
    const {error}=await supabase.from('suppliers').update({opening_balance:Number(value.toFixed(2))}).eq('id',selected);
    setSavingOpeningBalance(false);
    if(error){setError(error.message);return;}
    setSuppliers(old=>old.map(s=>String(s.id)===String(selected)?{...s,opening_balance:Number(value.toFixed(2))}:s));
    setNotice('تم تحديث الرصيد السابق بشكل مستقل عن فواتير الشراء والدفعات.');
  }

  function startEditPayment(p){
    setEditingPayment(p.id);setPaymentInvoice(String(p.purchase_invoice_id||''));setAmount(String(p.amount));setPaidAt(p.paid_at||today());setNote(p.note||'');
  }
  function resetPayment(){setEditingPayment(null);setPaymentInvoice('');setAmount('');setPaidAt(today());setNote('');}
  async function savePayment(e){
    e.preventDefault();setError('');setNotice('');
    const value=Number(amount);
    const invoice=supplierInvoices.find(x=>String(x.id)===String(paymentInvoice));
    if(!invoice)return setError('اختر فاتورة المورد.');
    if(!Number.isFinite(value)||value<=0)return setError('اكتب مبلغًا أكبر من صفر.');
    const available=Number(invoice.remaining||0)+(editingPayment?Number(payments.find(x=>String(x.id)===String(editingPayment))?.amount||0):0);
    if(value>available+0.005)return setError('المبلغ أكبر من المتبقي على الفاتورة ('+money(available)+' جنيه).');
    setBusy(true);
    const payload={supplier_id:Number(selected),purchase_invoice_id:Number(paymentInvoice),amount:Number(value.toFixed(2)),paid_at:paidAt,note:note.trim()||'سداد للمورد'};
    const result=editingPayment
      ? await supabase.from('supplier_payments').update(payload).eq('id',editingPayment)
      : await supabase.from('supplier_payments').insert(payload);
    setBusy(false);
    if(result.error){setError(result.error.message);return;}
    setNotice(editingPayment?'تم تعديل الدفعة وتحديث اليومية ورصيد المورد.':'تم تسجيل الدفعة وتحديث اليومية ورصيد المورد.');
    resetPayment();await load();
  }
  async function deletePayment(p){
    if(!window.confirm('حذف هذه الدفعة؟ سيتم حذف مصروفها من اليومية وإعادة المبلغ إلى رصيد المورد.'))return;
    setError('');setNotice('');
    const {error}=await supabase.from('supplier_payments').delete().eq('id',p.id);
    if(error){setError(error.message);return;}
    setNotice('تم حذف الدفعة ومزامنة اليومية ورصيد المورد.');if(editingPayment===p.id)resetPayment();await load();
  }

  return <section className="empty-panel supplier-workspace">
    <div className="section-heading"><div><h2>حسابات الموردين</h2><p>فواتير الشراء، مديونية كل مورد، الدفعات، وأقساط المورد المستحقة.</p></div><button className="refresh-button" type="button" onClick={load}>تحديث</button></div>
    <div className="supplier-toolbar">
      <label>المورد<select value={selected} onChange={e=>{setSelected(e.target.value);resetPayment();}}><option value="">اختر المورد</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <button className="refresh-button" type="button" onClick={()=>setNewSupplier(v=>!v)}>{newSupplier?'إغلاق':'إضافة مورد'}</button>
    </div>
    {newSupplier&&<form className="supplier-form" onSubmit={addSupplier}><label>اسم المورد<input value={supplierName} onChange={e=>setSupplierName(e.target.value)} required/></label><label>رقم الهاتف<input value={supplierPhone} onChange={e=>setSupplierPhone(e.target.value)}/></label><button className="primary" disabled={busy}>حفظ المورد</button></form>}
    {error&&<div className="error">{error}</div>}{notice&&<div className="success">{notice}</div>}
    {!selectedSupplier?<p className="muted">اختر موردًا أو أضف موردًا جديدًا لعرض حسابه.</p>:<>
      <h3 className="supplier-name">{selectedSupplier.name} {selectedSupplier.phone&&<small> · {selectedSupplier.phone}</small>}</h3>
      {openingBalanceSupported?<form className="supplier-form" onSubmit={saveOpeningBalance}><label>الرصيد السابق المستقل (لا يدخل في تكلفة الفواتير)<input type="number" min="0" step="0.01" value={openingBalance} onChange={e=>setOpeningBalance(e.target.value)}/></label><button className="primary" disabled={savingOpeningBalance}>{savingOpeningBalance?'جارٍ الحفظ...':'حفظ الرصيد السابق'}</button></form>:<p className="muted">الرصيد السابق غير متاح حاليًا لأن عموده غير موجود في قاعدة البيانات؛ تم إبقاء حسابات الموردين والفواتير متاحة.</p>}
      <div className="supplier-totals"><div><span>إجمالي المشتريات</span><b>{money(totals.purchased)} ج</b></div><div><span>إجمالي المدفوع على الفواتير</span><b>{money(totals.paid)} ج</b></div><div><span>متبقي الفواتير</span><b>{money(totals.remaining)} ج</b></div><div><span>الرصيد السابق</span><b>{money(totals.opening)} ج</b></div><div><span>إجمالي المستحق للمورد</span><b>{money(totals.totalDue)} ج</b></div></div>
      {overdue.length>0&&<div className="supplier-alert"><b>تنبيه: {overdue.length} قسط متأخر</b><span>إجمالي المتأخر: {money(overdue.reduce((n,x)=>n+Math.max(0,Number(x.amount)-Number(x.paid_amount)),0))} جنيه</span></div>}
      <div className="supplier-section"><h3>فواتير الشراء</h3>
        {supplierInvoices.length?supplierInvoices.map(iv=><article className="supplier-invoice-card" key={iv.id}>
          <div className="supplier-invoice-head"><div><b>فاتورة شراء #{iv.id}</b><small>التاريخ: {dateText(iv.purchase_date||iv.created_at?.slice(0,10))}</small></div><strong>{money(iv.total)} ج</strong></div>
          <div className="supplier-invoice-items">{items.filter(x=>String(x.purchase_invoice_id)===String(iv.id)).map(x=><div key={x.id}><span>{x.product_name} · {x.quantity} × {money(x.buy_price)}</span><b>{money(x.total)} ج</b></div>)}</div>
          <div className="supplier-invoice-foot"><span>مدفوع: {money(iv.paid)} ج</span><span>متبقي: {money(iv.remaining)} ج</span></div>
          {iv.remaining>0.005&&<button type="button" className="refresh-button" onClick={()=>{setPaymentInvoice(String(iv.id));setEditingPayment(null);setAmount('');setPaidAt(today());setNote('');document.querySelector('.supplier-payment-form')?.scrollIntoView({behavior:'smooth',block:'start'});}}>تسجيل دفعة لهذه الفاتورة</button>}
          <div className="supplier-schedule"><b>جدول الأقساط</b>{supplierInstallments.filter(x=>String(x.purchase_invoice_id)===String(iv.id)).length?supplierInstallments.filter(x=>String(x.purchase_invoice_id)===String(iv.id)).map(x=><div className={x.done?'supplier-installment done':x.due_date<today()?'supplier-installment late':'supplier-installment'} key={x.id}><span>قسط {x.n} · {dateText(x.due_date)}</span><span>{money(x.amount)} ج · مدفوع {money(x.paid_amount)} ج</span><b>{x.done?'مدفوع':x.due_date<today()?'متأخر':'قادم'}</b></div>):<small>لا توجد أقساط على هذه الفاتورة.</small>}</div>
        </article>):<p className="muted">لا توجد فواتير شراء مسجلة لهذا المورد.</p>}
      </div>
      <form className="supplier-payment-form" onSubmit={savePayment}>
        <h3>{editingPayment?'تعديل دفعة مورد':'تسجيل دفعة للمورد'}</h3>
        <label>فاتورة المورد<select value={paymentInvoice} onChange={e=>setPaymentInvoice(e.target.value)} required><option value="">اختر الفاتورة</option>{supplierInvoices.filter(x=>Number(x.remaining||0)>0.005||(editingPayment&&String(x.id)===String(paymentInvoice))).map(x=><option key={x.id} value={x.id}>#{x.id} · متبقي {money(x.remaining)} ج</option>)}</select></label>
        <div className="supplier-payment-fields"><label>المبلغ<input type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} required/></label><label>تاريخ الدفع<input type="date" value={paidAt} onChange={e=>setPaidAt(e.target.value)} required/></label><label>بيان الدفعة<input value={note} onChange={e=>setNote(e.target.value)} placeholder="سداد قسط للمورد"/></label></div>
        <div className="supplier-payment-actions"><button className="primary" disabled={busy}>{busy?'جارٍ الحفظ...':editingPayment?'حفظ تعديل الدفعة':'حفظ الدفعة'}</button>{editingPayment&&<button type="button" className="refresh-button" onClick={resetPayment}>إلغاء</button>}</div>
      </form>
      <div className="supplier-section"><h3>سجل الدفعات</h3>
        {supplierPayments.length?supplierPayments.map(p=><div className="supplier-payment-row" key={p.id}><div><b>{money(p.amount)} جنيه</b><small>{dateText(p.paid_at)} · فاتورة #{p.purchase_invoice_id||'—'} · {p.note||'سداد للمورد'}</small></div><div className="inventory-actions"><button type="button" className="refresh-button" onClick={()=>startEditPayment(p)}>تعديل</button><button type="button" className="refresh-button daily-delete" onClick={()=>deletePayment(p)}>حذف</button></div></div>):<p className="muted">لا توجد دفعات مسجلة.</p>}
      </div>
    </>}
  </section>;
}
