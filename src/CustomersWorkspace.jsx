import React,{useEffect,useMemo,useRef,useState} from 'react';
import { WebviewPrint } from 'capacitor-webview-print';
import * as XLSX from 'xlsx';
import { saveExcelWorkbook } from './platformExport.js';
import CustomerNotice from './CustomerNotice.jsx';

const fmt=n=>Number(n||0).toLocaleString('ar-EG',{maximumFractionDigits:2});
const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const dateLabel=s=>s?new Date(s+'T12:00:00').toLocaleDateString('ar-EG',{year:'numeric',month:'long',day:'numeric'}):'—';
const daysLate=s=>Math.max(0,Math.floor((new Date(today()+'T00:00:00')-new Date(s+'T00:00:00'))/86400000));
const phoneKey=v=>String(v??'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/\D/g,'');
const splitAddressCountry=value=>{const raw=String(value||'').trim().replace(/\s+/g,' ');if(!raw)return{detail:'',country:''};const parts=raw.split(/\s*[,،؛|\n\r]+\s*|\s*[—–-]\s*/).map(x=>x.trim()).filter(Boolean);if(parts.length>1)return{detail:parts.slice(0,-1).join('، '),country:parts[parts.length-1]};return{detail:'',country:raw};};
const addMonth=(s,n)=>{const d=new Date(s+'T12:00:00'),day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return d.toISOString().slice(0,10)};
const anchoredMonth=(purchaseDate,n)=>{const base=new Date(purchaseDate+'T12:00:00');const d=new Date(base.getFullYear(),base.getMonth()+n,1,12);d.setDate(Math.min(base.getDate(),new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const nextMonthlyDue=(firstDueDate,dueDay)=>{if(!firstDueDate)return null;const base=new Date(firstDueDate+'T12:00:00');const day=Math.max(1,Math.min(31,Number(dueDay)||base.getDate()));let d=new Date(base.getFullYear(),base.getMonth(),1,12);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));while(d.toISOString().slice(0,10)<=today()){d=new Date(d.getFullYear(),d.getMonth()+1,1,12);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));}return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const overdueDays=(dueDate,paidDate)=>{if(!dueDate)return 0;const end=paidDate||today();return Math.max(0,Math.floor((new Date(end+'T00:00:00')-new Date(dueDate+'T00:00:00'))/86400000))};
const invoicePaymentTotal=(list,invoiceId)=>list.filter(p=>String(p.invoice_id)===String(invoiceId)).reduce((sum,p)=>sum+Number(p.amount||0),0);
const invoiceRemaining=(iv,list)=>Number(Math.max(0,Number(iv.price||0)-Number(iv.down||0)-invoicePaymentTotal(list,iv.id)+Number(iv.adjustment||0)).toFixed(2));
const deriveInstallmentRows=(schedule,paymentRows,invoiceRows=[])=>{
 const byInvoice=new Map(),paymentsByInvoice=new Map();
 for(const p of schedule){if(Number(p.n)<=0)continue;const key=String(p.invoice_id);if(!byInvoice.has(key))byInvoice.set(key,[]);byInvoice.get(key).push(p);}
 for(const p of paymentRows){const key=String(p.invoice_id);if(!paymentsByInvoice.has(key))paymentsByInvoice.set(key,[]);paymentsByInvoice.get(key).push(p);}
 const result=[];
 for(const [key,rows] of byInvoice){
  const credits=(paymentsByInvoice.get(key)||[]).slice().sort((a,b)=>String(a.paid_at||a.created_at||'').localeCompare(String(b.paid_at||b.created_at||''))||Number(a.id)-Number(b.id));
  let paymentIndex=0,paymentLeft=Number(credits[0]?.amount||0);
  rows.sort((a,b)=>Number(a.n)-Number(b.n)||String(a.due_date).localeCompare(String(b.due_date)));
  for(const p of rows){
   const amount=Number(p.amt||0);let need=amount,paidAmount=0,actualPaidAt=null;
   while(need>0.005&&paymentIndex<credits.length){
    if(paymentLeft<=0.005){paymentIndex++;paymentLeft=Number(credits[paymentIndex]?.amount||0);continue;}
    const applied=Math.min(need,paymentLeft);paidAmount=Number((paidAmount+applied).toFixed(2));need=Number((need-applied).toFixed(2));paymentLeft=Number((paymentLeft-applied).toFixed(2));
    if(applied>0.005)actualPaidAt=credits[paymentIndex]?.paid_at||credits[paymentIndex]?.created_at?.slice(0,10)||actualPaidAt;
   }
   const outstanding=Number(Math.max(0,amount-paidAmount).toFixed(2)),isPaid=outstanding<=0.005;
   result.push({...p,paidAmount,outstanding,isPaid,isPartial:paidAmount>0.005&&!isPaid,actualPaidAt:isPaid?(actualPaidAt||p.paid_at||null):null});
  }
 }
 const adjustmentByInvoice=new Map(invoiceRows.map(iv=>[String(iv.id),Number(iv.adjustment||0)]));
 for(const [key,adjustment] of adjustmentByInvoice){if(Math.abs(adjustment)<=0.005)continue;const last=result.filter(row=>String(row.invoice_id)===key&&row.outstanding>0.005).sort((a,b)=>Number(b.n)-Number(a.n))[0];if(!last)continue;last.amt=Number(Math.max(0,Number(last.amt||0)-2*adjustment).toFixed(2));last.outstanding=Number(Math.max(0,last.amt-Number(last.paidAmount||0)).toFixed(2));last.isPaid=last.outstanding<=0.005;last.isPartial=Number(last.paidAmount||0)>0.005&&!last.isPaid;}
 return result;
};

export default function CustomersWorkspace({supabase,isAdmin=false,initialReportDate,initialReportMode,initialCustomerId}){
const[customers,C]=useState([]),[invoices,I]=useState([]),[inst,S]=useState([]),[payments,PAY]=useState([]),[invoiceItems,II]=useState([]),[customerNotices,CN]=useState([]),[searchName,SN]=useState(''),[searchPhone,SPH]=useState(''),[searchAddress,SAD]=useState(''),[searchNationalId,SNI]=useState(''),[selectedCustomer,SC]=useState(null),[openInvoice,OI]=useState(null),[showCustomer,SCF]=useState(false),[showPlan,SP]=useState(false),[busy,B]=useState(false),[error,E]=useState(''),[notice,N]=useState('');
const[customer,F]=useState({name:'',phone:'',address:'',national_id:''});
const[country,SETCountry]=useState(''),[newCountry,SETNewCountry]=useState(''),[countryMode,SETCountryMode]=useState('existing');
const[customerPickerSearch,SETCustomerPickerSearch]=useState('');
const[plan,P]=useState({customer_id:'',down:'0',months:'0',monthly:''});
const[products,PR]=useState([{name:'',price:'',down:'0'}]);
const invoiceTotal=products.reduce((sum,x)=>sum+Number(x.price||0),0);
const productDownTotal=products.reduce((sum,x)=>sum+Number(x.down||0),0);
const[oldOperation,OO]=useState(false),[legacy,LG]=useState({purchase_date:today(),paid_count:'0',reduction:'0'});
const effectiveDown=productDownTotal;
const remainingAfterDown=Math.max(0,invoiceTotal-effectiveDown);
const[history,H]=useState([{amount:'',date:today()}]);

useEffect(()=>{const months=Number(plan.months||0);const priorPayments=oldOperation?0:history.reduce((sum,x)=>sum+Number(x.amount||0),0);const amount=Number(Math.max(0,remainingAfterDown-priorPayments).toFixed(2));const monthly=months>0&&amount>0?Number((amount/months).toFixed(2)).toString():'';P(v=>v.monthly===monthly?v:{...v,monthly});},[invoiceTotal,effectiveDown,plan.months,history,oldOperation]);
const[importPreview,IP]=useState(null),[importFile,IF]=useState(null),[importBusy,IB]=useState(false);
const[reportDate,RD]=useState(initialReportDate||today()),[reportMode,RM]=useState(initialReportMode||'day');
const[collectionFilter,CF]=useState('all'),[workspaceTab,WT]=useState('customers'),[detailTab,DT]=useState('invoices'),[detailInvoiceId,DII]=useState(null),[installmentFilter,IFL]=useState('all');const[pageSize, setPageSize]=useState(20),[customerPage,setCustomerPage]=useState(1);const[editingAdjustmentId,EAI]=useState(null),[adjustmentDraft,AD]=useState('0');const[newPayment,NP]=useState({amount:'',paid_at:today(),note:'',payment_method:'كاش'});const[editingPaymentId,EP]=useState(null);const[editingInstallmentId,EII]=useState(null),[installmentDraft,IDraft]=useState({amt:'',due_date:''});const[editingInvoiceId,EInvoice]=useState(null),[invoiceEditDraft,IEDraft]=useState([]);
const customerFormRef=useRef(null),planFormRef=useRef(null),statementRef=useRef(null);
useEffect(()=>{if(showCustomer)customerFormRef.current?.scrollIntoView({behavior:'smooth',block:'start'});},[showCustomer]);
useEffect(()=>{if(showPlan)planFormRef.current?.scrollIntoView({behavior:'smooth',block:'start'});},[showPlan]);
useEffect(()=>{if(initialReportDate)RD(initialReportDate);if(initialReportMode)RM(initialReportMode)},[initialReportDate,initialReportMode]);
useEffect(()=>{if(initialCustomerId!==null&&initialCustomerId!==undefined){SC(initialCustomerId);OI(null);DT('invoices');WT('customers');}},[initialCustomerId]);
const savedCountries=useMemo(()=>Array.from(new Set(customers.map(c=>splitAddressCountry(c.address).country).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ar')),[customers]);
const matchedPlanCustomers=useMemo(()=>{const q=customerPickerSearch.trim().toLocaleLowerCase('ar');const digits=phoneKey(customerPickerSearch);return customers.filter(c=>!q||String(c.name||'').toLocaleLowerCase('ar').includes(q)||(digits&&phoneKey(c.phone).includes(digits))).slice(0,30)},[customers,customerPickerSearch]);
const legacyMonths=Number(plan.months||0),legacyMonthly=Number(plan.monthly||0),legacyPaidCount=Number(legacy.paid_count||0);
const legacyReduction=Math.max(0,Number(legacy.reduction||0));
const legacySchedule=Array.from({length:Math.max(0,Math.min(legacyMonths,120))},(_,i)=>({n:i+1,amt:Number((i===legacyMonths-1?Math.max(0,remainingAfterDown-i*legacyMonthly-legacyReduction):legacyMonthly).toFixed(2)),due_date:addMonth(legacy.purchase_date,i+1),done:i<legacyPaidCount})).filter(x=>x.amt>0);
const legacyPaid=Number((productDownTotal+legacySchedule.filter(x=>x.done).reduce((a,x)=>a+x.amt,0)+legacyReduction).toFixed(2));
const legacyRemain=Number(legacySchedule.filter(x=>!x.done).reduce((a,x)=>a+x.amt,0).toFixed(2));
const legacyNext=legacySchedule.find(x=>!x.done);
const reportRange=useMemo(()=>{const d=new Date(reportDate+'T12:00:00');let start=reportDate,end=reportDate;if(reportMode==='week'){const offset=(d.getDay()+6)%7;d.setDate(d.getDate()-offset);start=d.toISOString().slice(0,10);const e=new Date(d);e.setDate(e.getDate()+6);end=e.toISOString().slice(0,10)}else if(reportMode==='month'){start=reportDate.slice(0,7)+'-01';const e=new Date(start+'T12:00:00');e.setMonth(e.getMonth()+1);e.setDate(0);end=e.toISOString().slice(0,10)}return{start,end}},[reportDate,reportMode]);
const reportSales=useMemo(()=>invoices.filter(iv=>iv.sale_date&&iv.sale_date>=reportRange.start&&iv.sale_date<=reportRange.end),[invoices,reportRange]);
const reportSaleRows=useMemo(()=>reportSales.map(iv=>({iv,c:customers.find(c=>String(c.id)===String(iv.customer_id))})),[reportSales,customers]);
const reportCash=reportSales.filter(iv=>Number(iv.down||0)>=Number(iv.price||0)-0.005);
const reportInstallment=reportSales.filter(iv=>invoiceRemaining(iv,payments)>0.005);
const reportPayments=payments.filter(p=>p.paid_at&&p.paid_at>=reportRange.start&&p.paid_at<=reportRange.end);
const reportTotal=reportSales.reduce((sum,iv)=>sum+Number(iv.price||0),0);
const reportDown=reportSales.reduce((sum,iv)=>sum+Number(iv.down||0),0);
const reportInstallmentTotal=reportPayments.reduce((sum,p)=>sum+Number(p.amount||0),0);
const reportDownReceived=reportSales.reduce((sum,iv)=>sum+Number(iv.down||0),0);
const reportPaymentTotal=reportInstallmentTotal+reportDownReceived;

async function load(){
 E('');
 const[a,b,c,d,e]=await Promise.all([
  supabase.from('customers').select('id,name,phone,address,national_id,created_at').order('name'),
  supabase.from('invoices').select('*').order('id',{ascending:false}),
  supabase.from('installments').select('id,invoice_id,n,amt,due_date,done,paid_at').order('due_date'),
  supabase.from('invoice_items').select('id,invoice_id,product_name,price,down_payment').order('id'),
  supabase.from('payments').select('id,invoice_id,amount,paid_at,note,legacy_installment_id,created_at').order('paid_at')
 ]);
 if(a.error||b.error||c.error||d.error||e.error){const message=a.error?.message||b.error?.message||c.error?.message||d.error?.message||e.error?.message;E(message);return {ok:false,error:message}}
 C(a.data||[]);I((b.data||[]).map(iv=>({...iv,adjustment:Number(iv.adjustment||0)})));S(c.data||[]);II(d.data||[]);PAY(e.data||[]);
 return {ok:true};
}
useEffect(()=>{load()},[]);
async function loadCustomerNotices(customerId){if(!customerId){CN([]);return;}const {data,error}=await supabase.from('customer_notices').select('id,customer_id,invoice_ids,notice_date,amount,sent_date,tracking_number,created_at').eq('customer_id',customerId).order('notice_date',{ascending:false}).order('id',{ascending:false});if(error){E('تعذر تحميل سجل الإنذارات: '+error.message);return;}CN(data||[]);}
async function deleteCustomerNotice(item){if(item.sent_date)return;if(!window.confirm('هل أنت متأكد من حذف هذا الإنذار؟ لا يمكن التراجع عن الحذف.'))return;E('');N('');const {error}=await supabase.from('customer_notices').delete().eq('id',item.id).is('sent_date',null);if(error){E('تعذر حذف الإنذار: '+error.message);return;}CN(current=>current.filter(x=>String(x.id)!==String(item.id)));N('تم حذف الإنذار غير المرسل.');}
useEffect(()=>{loadCustomerNotices(selectedCustomer)},[selectedCustomer]);

const scheduleRows=useMemo(()=>deriveInstallmentRows(inst,payments,invoices),[inst,payments,invoices]);
const rows=useMemo(()=>customers.map(c=>{
 const inv=invoices.filter(x=>String(x.customer_id)===String(c.id));const ids=new Set(inv.map(x=>String(x.id)));
 const ps=scheduleRows.filter(x=>ids.has(String(x.invoice_id)));const total=inv.reduce((s,x)=>s+Number(x.price||0),0);
 const remain=inv.reduce((s,x)=>s+invoiceRemaining(x,payments),0);
 const paid=inv.reduce((s,x)=>s+Number(x.down||0)+invoicePaymentTotal(payments,x.id),0);
 const next=ps.filter(x=>x.outstanding>0.005).sort((a,b)=>String(a.due_date).localeCompare(String(b.due_date)))[0]||null;
 return {c,inv,ps,total,paid,remain,next};
}).filter(x=>(!searchName.trim()||String(x.c.name||'').toLowerCase().includes(searchName.trim().toLowerCase()))&&(!searchPhone.trim()||String(x.c.phone||'').includes(searchPhone.trim()))&&(!searchAddress.trim()||String(x.c.address||'').toLowerCase().includes(searchAddress.trim().toLowerCase()))&&(!searchNationalId.trim()||String(x.c.national_id||'').includes(searchNationalId.trim()))),[customers,invoices,scheduleRows,payments,searchName,searchPhone,searchAddress,searchNationalId]);

const customerPageCount=Math.max(1,Math.ceil(rows.length/pageSize));
const visibleCustomers=rows.slice((customerPage-1)*pageSize,customerPage*pageSize);
useEffect(()=>{setCustomerPage(1)},[searchName,searchPhone,searchAddress,searchNationalId,pageSize]);
useEffect(()=>{if(customerPage>customerPageCount)setCustomerPage(customerPageCount)},[customerPage,customerPageCount]);
const dueRows=useMemo(()=>scheduleRows.filter(p=>p.outstanding>0.005&&p.due_date===today()).map(p=>({p,iv:invoices.find(iv=>String(iv.id)===String(p.invoice_id))})).filter(x=>x.iv).sort((a,b)=>String(a.p.due_date).localeCompare(String(b.p.due_date))),[scheduleRows,invoices]);
const overdueRows=useMemo(()=>scheduleRows.filter(p=>p.outstanding>0.005&&p.due_date<today()).map(p=>({p,iv:invoices.find(iv=>String(iv.id)===String(p.invoice_id))})).filter(x=>x.iv).sort((a,b)=>String(a.p.due_date).localeCompare(String(b.p.due_date))),[scheduleRows,invoices]);
const upcomingRows=useMemo(()=>scheduleRows.filter(p=>p.outstanding>0.005&&p.due_date>today()).map(p=>({p,iv:invoices.find(iv=>String(iv.id)===String(p.invoice_id))})).filter(x=>x.iv).sort((a,b)=>String(a.p.due_date).localeCompare(String(b.p.due_date))),[scheduleRows,invoices]);
const collectionRows=useMemo(()=>{const all=scheduleRows.filter(p=>p.outstanding>0.005).map(p=>({p,iv:invoices.find(iv=>String(iv.id)===String(p.invoice_id))})).filter(x=>x.iv).sort((a,b)=>String(a.p.due_date).localeCompare(String(b.p.due_date)));return collectionFilter==='overdue'?all.filter(x=>x.p.due_date<today()):collectionFilter==='today'?all.filter(x=>x.p.due_date===today()):collectionFilter==='upcoming'?all.filter(x=>x.p.due_date>today()):all},[scheduleRows,invoices,collectionFilter]);
const overdueTotal=overdueRows.reduce((sum,x)=>sum+Number(x.p.outstanding||0),0);
const whatsappLink=(c,p,remain)=>'https://wa.me/'+phoneKey(c.phone)+'?text='+encodeURIComponent(p?('مرحبًا '+c.name+'، نذكركم بالقسط المستحق بقيمة '+fmt(p.outstanding)+' جنيه بتاريخ '+dateLabel(p.due_date)+'. إجمالي المتبقي عليكم '+fmt(remain)+' جنيه. شكرًا لكم.'):('مرحبًا '+c.name+'، إجمالي المتبقي عليكم '+fmt(remain)+' جنيه. لا يوجد قسط غير مسدد حاليًا. شكرًا لكم.'));
const selected=rows.find(x=>String(x.c.id)===String(selectedCustomer))||null;

async function saveCustomer(e){
 e.preventDefault();E('');N('');
 if(!customer.name.trim())return E('اكتب اسم العميل.');
 const normalizedPhone=phoneKey(customer.phone);
 if(normalizedPhone&&customers.some(c=>phoneKey(c.phone)===normalizedPhone))return E('رقم التليفون مسجل بالفعل لعميل موجود. افتح ملف العميل الموجود وأضف العملية عليه بدل إنشاء عميل جديد.');
 B(true);
 const{error}=await supabase.from('customers').insert({name:customer.name.trim(),phone:customer.phone.trim()||null,address:[customer.address.trim(),(countryMode==='new'?newCountry:country).trim()].filter(Boolean).join('، ')||null,national_id:customer.national_id.trim()||null});
 B(false);
 if(error)return E(error.message);
 F({name:'',phone:'',address:'',national_id:''});SETCountry('');SETNewCountry('');SETCountryMode('existing');SCF(false);N('تمت إضافة العميل.');await load();
}
async function deleteCustomer(){
 if(!isAdmin)return E('حذف العملاء متاح لحساب المدير فقط.');
 if(!selectedCustomer||!selected)return;
 const customerName=selected.c.name||'العميل بدون اسم';
 B(true);E('');N('');
 try{
  const [invoiceRows,saleRows,dailyRows,noticeRows]=await Promise.all([
   supabase.from('invoices').select('id').eq('customer_id',selectedCustomer),
   supabase.from('sale_invoices').select('id').eq('customer_id',selectedCustomer),
   supabase.from('daily_entries').select('id').eq('customer_id',selectedCustomer),
   supabase.from('customer_notices').select('id').eq('customer_id',selectedCustomer)
  ]);
  for(const result of [invoiceRows,saleRows,dailyRows,noticeRows])if(result.error)throw result.error;
  const invoiceIds=(invoiceRows.data||[]).map(x=>x.id);
  let paymentRows={data:[],error:null},installmentRows={data:[],error:null};
  if(invoiceIds.length){
   [paymentRows,installmentRows]=await Promise.all([
    supabase.from('payments').select('id').in('invoice_id',invoiceIds),
    supabase.from('installments').select('id').in('invoice_id',invoiceIds)
   ]);
  }
  if(paymentRows.error)throw paymentRows.error;
  if(installmentRows.error)throw installmentRows.error;
  const linked={
   'فواتير التقسيط':(invoiceRows.data||[]).length,
   'فواتير البيع':(saleRows.data||[]).length,
   'الأقساط':(installmentRows.data||[]).length,
   'الدفعات':(paymentRows.data||[]).length,
   'حركات اليومية':(dailyRows.data||[]).length,
   'الإنذارات':(noticeRows.data||[]).length
  };
  const existing=Object.entries(linked).filter(([,count])=>count>0);
  if(existing.length){
   const details=existing.map(([label,count])=>label+': '+count).join('، ');
   E('لا يمكن حذف العميل «'+customerName+'» لوجود بيانات مرتبطة به ('+details+'). لم يتم حذف أو تعديل أي بيانات.');
   return;
  }
  if(!window.confirm('تأكيد حذف العميل «'+customerName+'»؟ لا توجد له أي فواتير أو أقساط أو دفعات أو سجلات مرتبطة.'))return;
  const{error}=await supabase.from('customers').delete().eq('id',selectedCustomer);
  if(error)throw error;
  SC(null);OI(null);DII(null);DT('invoices');IFL('all');
  N('تم حذف العميل «'+customerName+'»؛ لم تكن له أي بيانات مرتبطة.');
  await load();
 }catch(err){E('تعذر التحقق من بيانات العميل أو حذفه: '+(err.message||'خطأ غير معروف')+'. لم ينفذ البرنامج أي حذف للبيانات المرتبطة.');}
 finally{B(false)}
}
async function updateCustomer(e){
 e.preventDefault();E('');N('');
 if(!selectedCustomer||!customer.name.trim())return E('اكتب اسم العميل.');
 const normalizedPhone=phoneKey(customer.phone);
 if(normalizedPhone&&customers.some(c=>String(c.id)!==String(selectedCustomer)&&phoneKey(c.phone)===normalizedPhone))return E('رقم التليفون مسجل بالفعل لعميل آخر.');
 B(true);
 const{error}=await supabase.from('customers').update({name:customer.name.trim(),phone:customer.phone.trim()||null,address:[customer.address.trim(),(countryMode==='new'?newCountry:country).trim()].filter(Boolean).join('، ')||null,national_id:customer.national_id.trim()||null}).eq('id',selectedCustomer);
 B(false);
 if(error)return E(error.message);
 SCF(false);N('تم تحديث بيانات العميل.');await load();
}
async function savePlan(e){
 e.preventDefault();E('');N('');
 const price=Number(invoiceTotal.toFixed(2)),down=Number((oldOperation?productDownTotal:Number(plan.down||0)).toFixed(2)),months=Number(plan.months),monthly=Number(plan.monthly);
 const old=history.filter(x=>x.amount!=='').map(x=>({amt:Number(x.amount),date:x.date}));
 const oldTotal=old.reduce((sum,x)=>sum+x.amt,0);
 if(!plan.customer_id)return E('اختر العميل.');
 if(!products.length||products.some(x=>!x.name.trim()||!(Number(x.price)>0)))return E('أدخل اسم وسعر كل منتج.');
  if(oldOperation&&products.some(x=>Number(x.down||0)<0||Number(x.down||0)>Number(x.price||0)))return E('مقدم كل منتج يجب ألا يقل عن صفر أو يزيد عن سعر المنتج.');
 if(!(price>0)||down<0||down>price)return E('راجع إجمالي المنتجات والمقدم.');
 if(oldOperation&&(!Number.isInteger(months)||months<1||months>120||!(monthly>0)))return E('راجع عدد الأقساط وقيمة القسط للعملية القديمة.');if(!oldOperation&&(!Number.isInteger(months)||months<0||months>120||(months>0&&!(monthly>0))))return E('عدد الأقساط يجب أن يكون صفرًا أو من 1 إلى 120.');if(products.some(x=>Number(x.down||0)<0||Number(x.down||0)>Number(x.price||0)))return E('مقدم كل منتج يجب ألا يقل عن صفر أو يزيد عن سعر المنتج.');
 
 const duplicateOperation=invoices.some(iv=>String(iv.customer_id)===String(plan.customer_id)&&Number(iv.price)===price&&String(iv.item||'').trim().toLowerCase()===products.map(x=>x.name.trim()).join('، ').toLowerCase());
 if(duplicateOperation&&!window.confirm('تنبيه: توجد عملية سابقة لنفس العميل وبنفس المنتج وإجمالي السعر. هل تريد حفظ عملية جديدة رغم التشابه؟'))return;
 if(oldOperation){
  if(!legacy.purchase_date||!Number.isInteger(legacyPaidCount)||legacyPaidCount<0||legacyPaidCount>months||!Number.isFinite(legacyReduction)||legacyReduction<0)return E('راجع تاريخ الشراء وعدد الأقساط المدفوعة سابقًا وقيمة التسوية.');
  if(legacySchedule.length===0||legacySchedule.some(x=>!(x.amt>0)))return E('راجع قيمة القسط وعدد الأقساط.');
 }else{
  if(old.some(x=>!(x.amt>0)||!x.date)||oldTotal>price-down)return E('راجع الدفعات القديمة؛ مجموعها لا يتجاوز المتبقي بعد المقدم.');
 }
 if(!oldOperation){
  B(true);
  try{
   let historyLeft=old.slice();
   const createdIds=[];
   for(const product of products){
    const itemPrice=Number(Number(product.price).toFixed(2));
    const itemDown=Number(Number(product.down||0).toFixed(2));
    let itemBalance=Number((itemPrice-itemDown).toFixed(2));
    const itemPayments=[];
    while(historyLeft.length&&itemBalance>0.005){
     const h=historyLeft[0],applied=Number(Math.min(itemBalance,h.amt).toFixed(2));
     if(applied>0.005)itemPayments.push({amount:applied,paid_at:h.date,note:'دفعة قديمة عند تسجيل العملية'});
     itemBalance=Number((itemBalance-applied).toFixed(2));
     h.amt=Number((h.amt-applied).toFixed(2));
     if(h.amt<=0.005)historyLeft.shift();
    }
    const itemMonthly=months>0&&itemBalance>0?Number((itemBalance/months).toFixed(2)):0;
    const purchaseDate=today(),firstDueDate=anchoredMonth(purchaseDate,1),dueDay=Number(purchaseDate.slice(-2));
    const {data:iv,error:ie}=await supabase.from('invoices').insert({customer_id:Number(plan.customer_id),item:product.name.trim(),price:itemPrice,down:itemDown,remain:itemBalance,months,monthly:itemMonthly,due_day:dueDay,first_due_date:months>0?firstDueDate:null,adjustment:0,sale_date:purchaseDate}).select('id').single();
    if(ie)throw ie;
    createdIds.push(iv.id);
    const {error:lineError}=await supabase.from('invoice_items').insert({invoice_id:iv.id,product_name:product.name.trim(),price:itemPrice,down_payment:itemDown});
    if(lineError)throw lineError;
    if(months>0&&itemBalance>0.005){
     let left=itemBalance;const count=Math.min(months,Math.ceil(left/itemMonthly));const schedule=[];
     for(let n=1;n<=count&&left>0.005;n++){const amt=n===count?left:Number(Math.min(itemMonthly,left).toFixed(2));schedule.push({invoice_id:iv.id,n,amt,due_date:anchoredMonth(purchaseDate,n),done:false});left=Number((left-amt).toFixed(2));}
     if(schedule.length){const {error:scheduleError}=await supabase.from('installments').insert(schedule);if(scheduleError)throw scheduleError;}
    }
    if(itemPayments.length){const {error:paymentError}=await supabase.from('payments').insert(itemPayments.map(p=>({...p,invoice_id:iv.id})));if(paymentError)throw paymentError;}
    if(itemDown>0){const {error:cashError}=await supabase.from('cash').insert({description:'مقدم فاتورة تقسيط رقم '+iv.id,amt:itemDown,dir:1});if(cashError)throw new Error('تم حفظ الفاتورة لكن تعذر تسجيل المقدم في الخزينة: '+cashError.message);}
   }
   if(historyLeft.some(x=>x.amt>0.005))throw new Error('إجمالي الدفعات القديمة أكبر من الأرصدة المتاحة بعد توزيع مقدم المنتجات.');
   P({customer_id:'',down:'0',months:'',monthly:''});SETCustomerPickerSearch('');PR([{name:'',price:'',down:'0'}]);H([{amount:'',date:today()}]);OO(false);SP(false);N('تم إنشاء فاتورة مستقلة لكل منتج، بمقدمه وأقساطه ودفعاته.');await load();return;
  }catch(e){E(e.message||'تعذر حفظ الفواتير المستقلة.')}finally{B(false)}
  return;
 }
 B(true);
 try{
  const remain=legacyRemain;
  const legacyItem=products.map(x=>x.name.trim()).join('، ');
  const purchaseDate=oldOperation?legacy.purchase_date:today();
  const firstDueDate=anchoredMonth(purchaseDate,1);
  const dueDay=Number(purchaseDate.slice(-2));
  const{data:iv,error:ie}=await supabase.from('invoices').insert({customer_id:Number(plan.customer_id),item:legacyItem,price,down,remain,months,monthly,due_day:dueDay,first_due_date:firstDueDate,adjustment:oldOperation?legacyReduction:0,sale_date:purchaseDate}).select('id').single();
  if(ie)throw ie;
  const lineRows=products.map(x=>({invoice_id:iv.id,product_name:x.name.trim(),price:Number(x.price),down_payment:Number(x.down||0)}));
  const{error:lineError}=await supabase.from('invoice_items').insert(lineRows);if(lineError)throw lineError;
  let schedule=[];
  if(oldOperation){
   schedule=legacySchedule.map(x=>({invoice_id:iv.id,n:x.n,amt:Number((x.amt+2*legacyReduction).toFixed(2)),due_date:x.due_date,done:false,paid_at:null}));
  }else{
   let left=Number((price-down-oldTotal).toFixed(2));
    const count=Math.min(months,Math.ceil(left/monthly));
    for(let n=1;n<=count&&left>0;n++){const amt=n===count?left:Number(Math.min(monthly,left).toFixed(2));schedule.push({invoice_id:iv.id,n,amt,due_date:anchoredMonth(purchaseDate,n),done:false});left=Number((left-amt).toFixed(2))}
  }
  let createdInstallments=[];
  if(schedule.length){const{data:created,error}=await supabase.from('installments').insert(schedule).select('id,n,due_date');if(error)throw error;createdInstallments=created||[]}
  const openingPayments=oldOperation?legacySchedule.filter(x=>x.done).map(x=>{const installment=createdInstallments.find(row=>Number(row.n)===Number(x.n));if(!installment)throw new Error('تعذر ربط الدفعة القديمة بالقسط رقم '+x.n+'.');return{invoice_id:iv.id,legacy_installment_id:installment.id,amount:Number(x.amt),paid_at:x.due_date,note:'قسط مدفوع سابقًا عند تسجيل العملية القديمة'}}):old.map(x=>({invoice_id:iv.id,amount:Number(x.amt),paid_at:x.date,note:'دفعة قديمة عند تسجيل العملية'}));
  if(openingPayments.length){const{error}=await supabase.from('payments').insert(openingPayments);if(error)throw error}
  if(!oldOperation&&down>0){const{error:cashError}=await supabase.from('cash').insert({description:'مقدم فاتورة تقسيط رقم '+iv.id,amt:Number(down.toFixed(2)),dir:1});if(cashError)throw new Error('تم حفظ التقسيط لكن تعذر تسجيل المقدم في الخزينة: '+cashError.message)}
  P({customer_id:'',down:'0',months:'0',monthly:''});SETCustomerPickerSearch('');PR([{name:'',price:'',down:'0'}]);H([{amount:'',date:today()}]);LG({purchase_date:today(),paid_count:'0',reduction:'0'});OO(false);SP(false);N(oldOperation?'تم حفظ العملية القديمة وجدول جميع الأقساط وتحديد الأقساط المدفوعة سابقًا.':'تم حفظ التقسيط وبنود الفاتورة والأقساط.');await load();
 }catch(e){E(e.message||'تعذر حفظ التقسيط.')}finally{B(false)}
}
async function deleteInvoice(iv){
 if(!isAdmin)return E('حذف الفواتير متاح لحساب المدير فقط.');
 const linkedPayments=payments.filter(p=>String(p.invoice_id)===String(iv.id));
 const linkedInstallments=inst.filter(p=>String(p.invoice_id)===String(iv.id));
 if(!window.confirm('تأكيد حذف الفاتورة رقم '+iv.id+' نهائيًا؟ سيتم حذف '+linkedInstallments.length+' قسط و'+linkedPayments.length+' دفعة وبنود المنتجات وحركة المقدم المرتبطة بها. لا يمكن التراجع عن ذلك.'))return;
 B(true);E('');N('');
 try{
  let r=await supabase.from('payments').delete().eq('invoice_id',iv.id);if(r.error)throw r.error;
  r=await supabase.from('installments').delete().eq('invoice_id',iv.id);if(r.error)throw r.error;
  r=await supabase.from('invoice_items').delete().eq('invoice_id',iv.id);if(r.error)throw r.error;
  r=await supabase.from('cash').delete().eq('description','مقدم فاتورة تقسيط رقم '+iv.id);if(r.error)throw r.error;
  r=await supabase.from('invoices').delete().eq('id',iv.id);if(r.error)throw r.error;
  N('تم حذف الفاتورة وسجلات أقساطها ودفعاتها وحركة المقدم المرتبطة بها.');OI(null);await load();
 }catch(err){E(err.message||'تعذر حذف الفاتورة. راجع السجلات المرتبطة قبل إعادة المحاولة.')}finally{B(false)}
}
async function deleteInvoiceProduct(iv,product){
 if(!window.confirm('تأكيد حذف المنتج «'+product.product_name+'» من الفاتورة؟'))return;
 const paid=invoicePaymentTotal(payments,iv.id);
 if(paid>0)return E('لا يمكن حذف منتج من فاتورة تم تسجيل تحصيلات عليها؛ احذف الفاتورة المكررة بالكامل أو راجع الرصيد أولاً.');
 const nextProducts=invoiceItems.filter(x=>String(x.id)!==String(product.id)&&String(x.invoice_id)===String(iv.id));
 const nextTotal=Number(nextProducts.reduce((sum,x)=>sum+Number(x.price||0),0).toFixed(2));
 if(!(nextTotal>0))return E('لا يمكن حذف آخر منتج؛ احذف الفاتورة بالكامل بدلاً من ذلك.');
 B(true);E('');N('');
 try{
  let r=await supabase.from('invoice_items').delete().eq('id',product.id);if(r.error)throw r.error;
  const nextItem=nextProducts.map(x=>x.product_name).join('، ');
  const adjustment=Number(iv.adjustment||0);
   const nextRemain=Number(Math.max(0,nextTotal-Number(iv.down||0)-paid-adjustment).toFixed(2));
  r=await supabase.from('invoices').update({item:nextItem,price:nextTotal,remain:nextRemain}).eq('id',iv.id);if(r.error)throw r.error;
  const unpaid=inst.filter(p=>String(p.invoice_id)===String(iv.id)&&Number(p.n)>=0);
  const oldSchedule=unpaid.reduce((sum,p)=>sum+Number(p.amt||0),0);
  let left=Number((nextRemain+2*adjustment).toFixed(2));
  for(let index=0;index<unpaid.length;index++){
   const p=unpaid[index];
   const adjusted=index===unpaid.length-1?Number(left.toFixed(2)):Number((oldSchedule>0?nextRemain*Number(p.amt||0)/oldSchedule:0).toFixed(2));
   if(adjusted<=0){r=await supabase.from('installments').delete().eq('id',p.id);}
   else{r=await supabase.from('installments').update({amt:adjusted}).eq('id',p.id);}
   if(r.error)throw r.error;
   left=Number((left-adjusted).toFixed(2));
  }
  N('تم حذف المنتج وتحديث إجمالي الفاتورة والأقساط المتبقية.');await load();
 }catch(err){E(err.message||'تعذر حذف المنتج.')}finally{B(false)}
}

function startEditInvoice(iv){
 if(!isAdmin)return E('تعديل الفواتير متاح لحساب المدير فقط.');
 if(!iv.products?.length)return E('لا توجد بنود منتجات مفصلة لهذه الفاتورة لتعديلها.');
 EInvoice(String(iv.id));
 IEDraft(iv.products.map(p=>({id:p.id,product_name:p.product_name||'',price:String(p.price??''),down_payment:String(p.down_payment??'0')})));
 E('');N('');
}
async function saveInvoiceEdit(iv){
 const draft=invoiceEditDraft.map(p=>({...p,price:Number(p.price),down_payment:Number(p.down_payment||0)}));
 if(!draft.length||draft.some(p=>!p.product_name.trim()||!(p.price>0)||p.down_payment<0||p.down_payment>p.price))return E('راجع أسماء المنتجات وأسعارها ومقدم كل منتج.');
 const total=Number(draft.reduce((s,p)=>s+p.price,0).toFixed(2));
 const down=Number(draft.reduce((s,p)=>s+p.down_payment,0).toFixed(2));
 const paid=invoicePaymentTotal(payments,iv.id);
 const remain=Number((total-down-paid+Number(iv.adjustment||0)).toFixed(2));
 if(remain< -0.005)return E('التعديل يجعل المدفوع أكبر من قيمة الفاتورة بعد المقدم والتسوية.');
 const currentRows=scheduleRows.filter(p=>String(p.invoice_id)===String(iv.id)).sort((a,b)=>Number(a.n)-Number(b.n));
 const outstandingTotal=currentRows.reduce((s,p)=>s+Number(p.outstanding||0),0);
 if(currentRows.length&&Math.abs(outstandingTotal-invoiceRemaining(iv,payments))>0.02)return E('جدول الأقساط الحالي لا يطابق رصيد الفاتورة. راجع الجدول قبل تعديل الفاتورة.');
 if(!window.confirm('تأكيد تعديل الفاتورة رقم '+iv.id+'؟\\nالإجمالي: '+fmt(iv.price)+' ← '+fmt(total)+' جنيه\\nالمقدم: '+fmt(iv.down)+' ← '+fmt(down)+' جنيه\\nالمدفوع السابق ('+fmt(paid)+' جنيه) سيظل كما هو.\\nالمتبقي الجديد: '+fmt(Math.max(0,remain))+' جنيه.'))return;
 E('');N('');B(true);
 try{
  for(const p of draft){
   const {error}=await supabase.from('invoice_items').update({product_name:p.product_name.trim(),price:p.price,down_payment:p.down_payment}).eq('id',p.id).eq('invoice_id',iv.id);
   if(error)throw error;
  }
  const item=draft.map(p=>p.product_name.trim()).join('، ');
  let r=await supabase.from('invoices').update({item,price:total,down,remain:Math.max(0,remain)}).eq('id',iv.id);
  if(r.error)throw r.error;
  if(currentRows.length&&outstandingTotal>0.005){
   let left=Math.max(0,remain);
   for(let i=0;i<currentRows.length;i++){
    const p=currentRows[i],oldOutstanding=Number(p.outstanding||0);
    const adjusted=i===currentRows.length-1?left:Number((Math.max(0,remain)*oldOutstanding/outstandingTotal).toFixed(2));
    const amt=Number((Number(p.paidAmount||0)+adjusted).toFixed(2));
    r=await supabase.from('installments').update({amt}).eq('id',p.id).eq('invoice_id',iv.id);
    if(r.error)throw r.error;
    left=Number((left-adjusted).toFixed(2));
   }
  }
  const depositDescription='مقدم فاتورة تقسيط رقم '+iv.id;
  const cash=await supabase.from('cash').select('id').eq('description',depositDescription).maybeSingle();
  if(cash.error)throw cash.error;
  if(down>0){
   if(cash.data){r=await supabase.from('cash').update({amt:down,dir:1}).eq('id',cash.data.id);}
   else{r=await supabase.from('cash').insert({description:depositDescription,amt:down,dir:1});}
   if(r.error)throw r.error;
  }else if(cash.data){r=await supabase.from('cash').delete().eq('id',cash.data.id);if(r.error)throw r.error;}
  const refreshed=await load();if(!refreshed?.ok)throw new Error('تعذر تحديث عرض البيانات بعد الحفظ.');
  EInvoice(null);IEDraft([]);N('تم تعديل الفاتورة وبنود المنتجات والمقدم، مع الحفاظ على الدفعات المسجلة.');
 }catch(err){E(err.message||'تعذر تعديل الفاتورة.')}finally{B(false)}
}
async function recalculateInvoice(iv){
 if(!isAdmin)return E('إعادة حساب الفاتورة متاحة لحساب المدير فقط.');
 if(!iv?.id)return;
 if(!window.confirm('إعادة حساب الفاتورة رقم '+iv.id+'؟ سيتم ضبط المتبقي والأقساط غير المسددة طبقًا للإجمالي والمقدم والدفعات وفرق المدفوع، دون تغيير سجل الدفعات.'))return;
 E('');N('');B(true);
 try{
  const [invoiceResult,paymentResult,installmentResult]=await Promise.all([
   supabase.from('invoices').select('*').eq('id',iv.id).single(),
   supabase.from('payments').select('id,invoice_id,amount,paid_at,created_at,note,legacy_installment_id').eq('invoice_id',iv.id).order('paid_at'),
   supabase.from('installments').select('id,invoice_id,n,amt,due_date,done,paid_at').eq('invoice_id',iv.id).order('n')
  ]);
  for(const result of [invoiceResult,paymentResult,installmentResult])if(result.error)throw result.error;
  const freshInvoice={...invoiceResult.data,adjustment:Number(invoiceResult.data.adjustment||0)};
  const freshPayments=paymentResult.data||[];
  const freshInstallments=installmentResult.data||[];
  const remaining=Number(Math.max(0,Number(freshInvoice.price||0)-Number(freshInvoice.down||0)-freshPayments.reduce((sum,p)=>sum+Number(p.amount||0),0)+Number(freshInvoice.adjustment||0)).toFixed(2));
  if(freshInstallments.length){
   const effectiveRows=deriveInstallmentRows(freshInstallments,freshPayments,[freshInvoice]).sort((a,b)=>Number(a.n)-Number(b.n));
   const oldOutstanding=effectiveRows.reduce((sum,row)=>sum+Number(row.outstanding||0),0);
   const candidates=effectiveRows.filter(row=>row.outstanding>0.005);
   const targetRows=candidates.length?candidates:[effectiveRows[effectiveRows.length-1]];
   let left=remaining;
   for(let index=0;index<targetRows.length;index++){
    const row=targetRows[index];
    const weight=oldOutstanding>0.005?Number(row.outstanding||0)/oldOutstanding:(index===targetRows.length-1?1:0);
    const targetOutstanding=index===targetRows.length-1?left:Number((remaining*weight).toFixed(2));
    const storedAmount=Number((Number(row.paidAmount||0)+targetOutstanding+(index===targetRows.length-1?2*Number(freshInvoice.adjustment||0):0)).toFixed(2));
    const{error}=await supabase.from('installments').update({amt:storedAmount}).eq('id',row.id).eq('invoice_id',iv.id);
    if(error)throw error;
    left=Number((left-targetOutstanding).toFixed(2));
   }
  }
  const{error:invoiceError}=await supabase.from('invoices').update({remain:remaining}).eq('id',iv.id);
  if(invoiceError)throw invoiceError;
  const refreshed=await load();
  if(!refreshed?.ok)throw new Error('تم تحديث الحساب لكن تعذر تحديث العرض: '+(refreshed?.error||'خطأ غير معروف'));
  N(freshInstallments.length?'تمت إعادة حساب المتبقي وجدول الأقساط مع الحفاظ على الدفعات المسجلة.':'تمت إعادة حساب المتبقي. لا يوجد جدول أقساط مرتبط بهذه الفاتورة.');
 }catch(err){E('تعذر إعادة حساب الفاتورة: '+(err.message||'خطأ غير معروف'));}
 finally{B(false)}
}
async function saveInvoiceAdjustment(iv){
 const raw=String(adjustmentDraft).trim();
 if(raw===''||!Number.isFinite(Number(raw)))return E('اكتب قيمة صحيحة لفرق المدفوع سابقًا.');
 const adjustment=Number(Number(raw).toFixed(2));
 const previousAdjustment=Number(iv.adjustment||0);
 const delta=Number((adjustment-previousAdjustment).toFixed(2));
 const unpaid=scheduleRows.filter(p=>String(p.invoice_id)===String(iv.id)&&p.outstanding>0.005).sort((a,b)=>Number(a.n)-Number(b.n));
 if(!unpaid.length&&delta!==0)return E('لا توجد أقساط غير مسددة لترحيل فرق المدفوع إليها.');
 const last=unpaid[unpaid.length-1]||null;
 const nextLast=last?Number((Number(last.amt||0)+delta).toFixed(2)):0;
 const nextStoredLast=last?Number((Number(last.amt||0)+2*previousAdjustment+3*delta).toFixed(2)):0;
 if(last&&nextLast<Number(last.paidAmount||0)-0.005)return E('قيمة فرق المدفوع أكبر من المتبقي في القسط الأخير.');
 const remain=invoiceRemaining({...iv,adjustment},payments);
 if(remain<0)return E('المتبقي لا يمكن أن يكون سالبًا.');
 E('');N('');B(true);
 try{
  if(last&&delta!==0){
   const{error}=await supabase.from('installments').update({amt:nextStoredLast}).eq('id',last.id).eq('invoice_id',iv.id);
   if(error)throw error;
  }
  const{error}=await supabase.from('invoices').update({adjustment,remain}).eq('id',iv.id);
  if(error)throw error;
  const refreshed=await load();
  if(!refreshed?.ok)throw new Error('تم حفظ الفرق لكن تعذر تحديث العرض: '+(refreshed?.error||'خطأ غير معروف'));
  EAI(null);AD('0');N('تم حفظ فرق المدفوع وزيادة المتبقي وفق المعادلة الصحيحة.');
 }catch(err){E(err.message||'تعذر حفظ فرق المدفوع سابقًا.')}finally{B(false)}
}
async function saveInstallment(p,iv){
 const amt=Number(installmentDraft.amt),dueDate=installmentDraft.due_date;
 if(!(amt>0)||!Number.isFinite(amt)||!dueDate)return E('أدخل قيمة قسط وتاريخ استحقاق صحيحين.');
 if(amt<Number(p.paidAmount||0)-0.005)return E('قيمة القسط لا يمكن أن تقل عن المبلغ الذي تم تحصيله عليه بالفعل.');
 const currentInvoice=detailRows.find(x=>String(x.id)===String(iv.id));
 if(!currentInvoice)return E('تعذر تحديد الفاتورة.');
 const otherOutstanding=currentInvoice.installments.filter(x=>String(x.id)!==String(p.id)).reduce((sum,x)=>sum+Number(x.outstanding||0),0);
 const nextOutstanding=Number((otherOutstanding+Math.max(0,amt-Number(p.paidAmount||0))).toFixed(2));
 const invoiceBalance=invoiceRemaining(iv,payments);
 if(Math.abs(nextOutstanding-invoiceBalance)>0.01)return E('مجموع الأقساط بعد التعديل يجب أن يساوي المتبقي على الفاتورة ('+fmt(invoiceBalance)+' جنيه). عدّل قيمة قسط آخر بما يحافظ على نفس الإجمالي.');
 if(!window.confirm('تأكيد تعديل القسط رقم '+p.n+'؟ القيمة: '+fmt(p.amt)+' ← '+fmt(amt)+' جنيه، والاستحقاق: '+(p.due_date||'—')+' ← '+dueDate+'. لن يتم تغيير أي دفعة مسجلة أو تاريخ تحصيل فعلي.'))return;
 E('');N('');B(true);
 try{
  const{error}=await supabase.from('installments').update({amt:Number(amt.toFixed(2)),due_date:dueDate}).eq('id',p.id).eq('invoice_id',iv.id);
  if(error)throw error;
  const refreshed=await load();
  if(!refreshed?.ok)throw new Error('تم حفظ التعديل لكن تعذر تحديث العرض: '+(refreshed?.error||'خطأ غير معروف'));
  EII(null);IDraft({amt:'',due_date:''});N('تم تعديل قيمة القسط وموعده مع الحفاظ على سجل الدفعات.');
 }catch(err){E(err.message||'تعذر تعديل القسط.')}finally{B(false)}
}
async function savePayment(iv){
 const amount=Number(newPayment.amount),paidAt=newPayment.paid_at,note=String(newPayment.note||'').trim();
 const remaining=invoiceRemaining(iv,payments);
 if(!(amount>0)||!Number.isFinite(amount)||amount>remaining+0.005)return E('اكتب مبلغًا صحيحًا لا يتجاوز المتبقي على الفاتورة ('+fmt(remaining)+' جنيه).');
 if(!paidAt)return E('اختر تاريخ الدفعة.');
 E('');N('');B(true);
 try{
  const{data:created,error}=await supabase.from('payments').insert({invoice_id:iv.id,amount:Number(amount.toFixed(2)),paid_at:paidAt,note:note||null,daily_income_type:'قسط',daily_payment_method:newPayment.payment_method||'كاش'}).select('id').single();
  if(error)throw error;
  const cashDescription='دفعة رقم '+created.id+' للفاتورة '+iv.id;
  const{error:cashError}=await supabase.from('cash').insert({description:cashDescription,amt:Number(amount.toFixed(2)),dir:1});
  if(cashError){await supabase.from('payments').delete().eq('id',created.id);throw new Error('تعذر تسجيل الدفعة في الخزينة، وتم إلغاء الدفعة: '+cashError.message);}
  const newRemain=Number(Math.max(0,remaining-amount).toFixed(2));
  const{error:invoiceError}=await supabase.from('invoices').update({remain:newRemain}).eq('id',iv.id);
  if(invoiceError)throw invoiceError;
  NP({amount:'',paid_at:today(),note:'',payment_method:'كاش'});N('تم تسجيل الدفعة بنجاح.');await load();
 }catch(e){E(e.message||'تعذر تسجيل الدفعة.')}finally{B(false)}
}
async function updatePayment(payment,iv){
 const amount=Number(newPayment.amount),paidAt=newPayment.paid_at,note=String(newPayment.note||'').trim();
 const otherPayments=payments.filter(p=>String(p.invoice_id)===String(iv.id)&&String(p.id)!==String(payment.id));
 const available=Number(Math.max(0,Number(iv.price||0)-Number(iv.down||0)-otherPayments.reduce((sum,p)=>sum+Number(p.amount||0),0)+Number(iv.adjustment||0)).toFixed(2));
 if(!(amount>0)||!Number.isFinite(amount)||amount>available+0.005)return E('اكتب مبلغًا صحيحًا لا يتجاوز المتبقي بعد استبعاد الدفعة الحالية ('+fmt(available)+' جنيه).');
 if(!paidAt)return E('اختر تاريخ الدفعة.');
 E('');N('');B(true);
 try{
  const{data:result,error}=await supabase.rpc('update_customer_payment_and_daily',{
   p_payment_id:payment.id,
   p_amount:Number(amount.toFixed(2)),
   p_paid_at:paidAt,
   p_note:note||null
  });
  if(error){
   const detail=[error.message,error.details,error.hint,error.code?'رمز الخطأ: '+error.code:null].filter(Boolean).join(' | ');
   throw new Error(detail||'رفضت قاعدة البيانات حفظ تعديل الدفعة دون إرجاع تفاصيل.');
  }
  if(!result||result.ok!==true)throw new Error(result?.message||'لم تؤكد قاعدة البيانات حفظ الدفعة.');
  const refreshed=await load();
  if(!refreshed?.ok)throw new Error('قاعدة البيانات أكدت الحفظ، لكن تعذر تحديث البيانات المعروضة بعد الحفظ: '+(refreshed?.error||'خطأ غير معروف')+'. لم يُغلق نموذج التعديل.');
  EP(null);NP({amount:'',paid_at:today(),note:'',payment_method:'كاش'});
  N('تم حفظ الدفعة وتاريخها، وتحديث القسط وحركة اليومية المرتبطة دون إنشاء حركة جديدة.');
 }catch(e){
  const message=e?.message||e?.details||'تعذر تعديل الدفعة لسبب غير معروف.';
  E('فشل حفظ التعديل: '+message);
 }finally{B(false)}
}
async function deletePayment(payment,iv){
 if(!window.confirm('تأكيد حذف الدفعة بقيمة '+fmt(payment.amount)+' جنيه؟ سيتم إعادة حساب رصيد الفاتورة والأقساط.'))return;
 E('');N('');B(true);
 try{
  const{error}=await supabase.from('payments').delete().eq('id',payment.id);
  if(error)throw error;
  const cashDescriptions=['دفعة رقم '+payment.id+' للفاتورة '+iv.id];
  const legacyInstallment=inst.find(row=>String(row.id)===String(payment.legacy_installment_id));
  if(legacyInstallment)cashDescriptions.push('تحصيل قسط رقم '+legacyInstallment.n+' - فاتورة '+iv.id);
  for(const description of cashDescriptions){const{error:cashError}=await supabase.from('cash').delete().eq('description',description).eq('dir',1);if(cashError)throw new Error('تم حذف الدفعة، لكن تعذر حذف حركتها المطابقة من الخزينة: '+cashError.message);}
  const remain=Number(Math.max(0,Number(iv.price||0)-Number(iv.down||0)-(invoicePaymentTotal(payments,iv.id)-Number(payment.amount||0))+Number(iv.adjustment||0)).toFixed(2));
  const{error:invoiceError}=await supabase.from('invoices').update({remain}).eq('id',iv.id);
  if(invoiceError)throw invoiceError;
  N('تم حذف الدفعة وإعادة حساب المتبقي.');await load();
 }catch(e){E(e.message||'تعذر حذف الدفعة.')}finally{B(false)}
}


const importHeaders=['اسم العميل','رقم التليفون','العنوان','المنتج','تاريخ الشراء','إجمالي السعر','المقدم','عدد الأقساط','قيمة القسط','عدد الأقساط المدفوعة سابقًا','ملاحظات'];
async function downloadWorkbook(book,name){try{await saveExcelWorkbook(book,name)}catch(error){window.alert(error?.message||'تعذر حفظ أو مشاركة ملف Excel.')}}
function downloadTemplate(){const ws=XLSX.utils.aoa_to_sheet([importHeaders,Array(importHeaders.length).fill('')]);ws['!cols']=importHeaders.map(()=>({wch:22}));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'نموذج الاستيراد');downloadWorkbook(wb,'نموذج_استيراد_العملاء_والتقسيط.xlsx')}
function exportExcel(){const customerRows=customers.map(c=>({'رقم العميل':c.id,'اسم العميل':c.name,'رقم التليفون':c.phone||'','العنوان':c.address||'','الرقم القومي':c.national_id||'','تاريخ الإضافة':c.created_at||''}));const invoiceRows=invoices.map(iv=>{const c=customers.find(x=>String(x.id)===String(iv.customer_id));return {'رقم العملية':iv.id,'رقم العميل':iv.customer_id,'اسم العميل':c?.name||'','رقم التليفون':c?.phone||'','المنتجات':iv.item||'','إجمالي السعر':iv.price,'المقدم':iv.down,'المدفوع':Number(iv.down||0)+invoicePaymentTotal(payments,iv.id),'المتبقي':invoiceRemaining(iv,payments),'عدد الأقساط':iv.months,'قيمة القسط':iv.monthly,'ملاحظات':iv.notes||''}});const installmentRows=scheduleRows.map(p=>{const iv=invoices.find(x=>String(x.id)===String(p.invoice_id));return {'رقم القسط':p.id,'رقم العملية':p.invoice_id,'العميل':customers.find(x=>String(x.id)===String(iv?.customer_id))?.name||'','رقم القسط الترتيبي':p.n,'قيمة القسط':p.amt,'المدفوع على القسط':p.paidAmount,'المتبقي من القسط':p.outstanding,'تاريخ الاستحقاق':p.due_date,'الحالة':p.isPaid?'مسدد':p.isPartial?'مسدد جزئيًا':'غير مسدد'}});const paymentRows=payments.map(p=>{const iv=invoices.find(x=>String(x.id)===String(p.invoice_id));return {'رقم الدفعة':p.id,'رقم العملية':p.invoice_id,'العميل':customers.find(x=>String(x.id)===String(iv?.customer_id))?.name||'','قيمة الدفعة':p.amount,'تاريخ الدفع':p.paid_at,'الملحوظة':p.note||''}});const wb=XLSX.utils.book_new();[[customerRows,'العملاء'],[invoiceRows,'العمليات'],[installmentRows,'الأقساط'],[paymentRows,'المدفوعات']].forEach(([data,sheet])=>XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(data),sheet));downloadWorkbook(wb,'تقرير_الحسن.xlsx')}
async function previewImport(file){IP(null);IF(file);if(!file)return;E('');N('');try{const buf=await file.arrayBuffer();const digest=await crypto.subtle.digest('SHA-256',buf);const fingerprint=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');const wb=XLSX.read(buf,{type:'array',cellDates:true});const sheet=wb.Sheets[wb.SheetNames[0]];if(!sheet)throw new Error('الملف لا يحتوي على ورقة بيانات.');const data=XLSX.utils.sheet_to_json(sheet,{defval:'',raw:true});const phoneKey=v=>String(v??'').replace(/\D/g,'');const knownPhones=new Set(customers.map(x=>phoneKey(x.phone)).filter(Boolean));const valid=[],errors=[];data.forEach((r,i)=>{const row=i+2;const name=String(r['اسم العميل']??'').trim(),phone=String(r['رقم التليفون']??'').trim(),address=String(r['العنوان']??'').trim(),product=String(r['المنتج']??'').trim(),purchase=excelDate(r['تاريخ الشراء']),price=Number(r['إجمالي السعر']),down=Number(r['المقدم']||0),months=Number(r['عدد الأقساط']),monthly=Number(r['قيمة القسط']),paid=Number(r['عدد الأقساط المدفوعة سابقًا']||0),notes=String(r['ملاحظات']??'').trim();if(![name,phone,address,product,purchase,r['إجمالي السعر'],r['عدد الأقساط'],r['قيمة القسط']].some(v=>String(v??'').trim()))return;let why='';if(!name)why='اسم العميل مطلوب';else if(!product)why='اسم المنتج مطلوب';else if(!purchase)why='تاريخ الشراء غير صحيح أو مفقود';else if(!(price>0))why='إجمالي السعر يجب أن يكون أكبر من صفر';else if(!(down>=0&&down<=price))why='المقدم يجب أن يكون بين صفر وإجمالي السعر';else if(!Number.isInteger(months)||months<1||months>120)why='عدد الأقساط يجب أن يكون من 1 إلى 120';else if(!(monthly>0))why='قيمة القسط يجب أن تكون أكبر من صفر';else if(!Number.isInteger(paid)||paid<0||paid>months)why='عدد الأقساط المدفوعة سابقًا غير صحيح';else if(monthly*(months-1)>=price-down||monthly*months+0.005<price-down)why='قيمة القسط لا تتوافق مع إجمالي المتبقي وعدد الأقساط';if(why)errors.push({row,reason:why});else valid.push({row,name,phone,address,product,purchase,price,down,months,monthly,paid,notes});});const existingDuplicateOperations=valid.filter(x=>{const c=customers.find(c=>phoneKey(c.phone)===phoneKey(x.phone));return c&&invoices.some(iv=>String(iv.customer_id)===String(c.id)&&Number(iv.price)===x.price&&String(iv.item||'').trim().toLowerCase()===x.product.toLowerCase())}).length;IP({fingerprint,valid,errors,newCustomers:new Set(valid.map(x=>phoneKey(x.phone)||'row:'+x.row).filter(x=>!knownPhones.has(x))).size,operations:valid.length,existingDuplicateOperations,duplicateFile:localStorage.getItem('alhassan_import_'+fingerprint)==='1'});}catch(err){E(err.message||'تعذر قراءة ملف Excel.');IP(null)}}
async function runImport(){if(!importPreview||!importPreview.valid.length)return;const key='alhassan_import_'+importPreview.fingerprint;if(importPreview.duplicateFile&&!window.confirm('تم استيراد هذا الملف سابقًا. هل تريد استيراده مرة أخرى؟ سيتم إضافة العمليات مرة أخرى.'))return;if(importPreview.existingDuplicateOperations&&!window.confirm('تنبيه: توجد '+importPreview.existingDuplicateOperations+' عملية تشبه عمليات مسجلة بالفعل لنفس العميل والمنتج والسعر. هل تريد المتابعة؟'))return;if(!window.confirm('سيتم حفظ '+importPreview.operations+' عملية صالحة وإضافة '+importPreview.newCustomers+' عميل جديد. الصفوف التي بها أخطاء لن تُحفظ. هل تريد المتابعة؟'))return;IB(true);E('');N('');let saved=0,failed=[];const phoneKey=v=>String(v??'').replace(/\D/g,'');try{for(const x of importPreview.valid){try{let customerRow=null;if(phoneKey(x.phone)){const found=customers.find(c=>phoneKey(c.phone)===phoneKey(x.phone));if(found)customerRow=found}if(!customerRow){const{data,error}=await supabase.from('customers').insert({name:x.name,phone:x.phone||null,address:x.address||null}).select('id').single();if(error)throw error;customerRow={id:data.id};customers.push({...customerRow,name:x.name,phone:x.phone,address:x.address})}const schedule=[];let left=Number((x.price-x.down).toFixed(2));for(let n=1;n<=x.months&&left>0;n++){const amt=Number(Math.min(x.monthly,left).toFixed(2));schedule.push({n,amt,due_date:addMonth(x.purchase,n),done:false,paid_at:null});left=Number((left-amt).toFixed(2))}const openingPaid=schedule.filter(p=>p.n<=x.paid).map(p=>({amount:Number(p.amt),paid_at:p.due_date,note:'قسط مدفوع سابقًا من استيراد Excel'}));const remain=Number(schedule.filter(p=>p.n>x.paid).reduce((sum,p)=>sum+p.amt,0).toFixed(2));const importedFirstDue=addMonth(x.purchase,1);const{data:iv,error:ie}=await supabase.from('invoices').insert({customer_id:Number(customerRow.id),item:x.product,price:x.price,down:x.down,remain,months:x.months,monthly:x.monthly,due_day:Number(importedFirstDue.slice(-2)),first_due_date:importedFirstDue,notes:x.notes||null,sale_date:x.purchase}).select('id').single();if(ie)throw ie;const{error:pe}=await supabase.from('invoice_items').insert({invoice_id:iv.id,product_name:x.product,price:x.price});if(pe)throw pe;const installmentRows=schedule.map(p=>({...p,invoice_id:iv.id}));const{error:se}=await supabase.from('installments').insert(installmentRows);if(se)throw se;if(openingPaid.length){const{error:payError}=await supabase.from('payments').insert(openingPaid.map(p=>({...p,invoice_id:iv.id})));if(payError)throw payError}saved++}catch(err){failed.push({row:x.row,reason:err.message||'خطأ أثناء الحفظ'})}}if(saved>0)localStorage.setItem(key,'1');N('تم استيراد '+saved+' عملية بنجاح.'+(failed.length?' تعذر حفظ '+failed.length+' صفوف.':''));if(failed.length)IP(v=>({...v,errors:[...v.errors,...failed]}));else IP(null);IF(null);await load()}catch(err){E(err.message||'حدث خطأ أثناء الاستيراد.')}finally{IB(false)}}

const cardStyle={background:'#fff',border:'1px solid #e5e7eb',borderRadius:16,padding:16,boxShadow:'0 3px 12px rgba(15,23,42,.04)'};
const primaryStyle={background:'#1d4ed8',color:'#fff',border:0,borderRadius:12,padding:'13px 18px',fontWeight:700,cursor:'pointer'};
const mutedStyle={color:'#64748b',fontSize:13};
const statBox={...cardStyle,padding:14,minWidth:0};
const detailRows=selected?selected.inv.map(iv=>({...iv,products:invoiceItems.filter(x=>String(x.invoice_id)===String(iv.id)),installments:scheduleRows.filter(p=>String(p.invoice_id)===String(iv.id)).sort((a,b)=>Number(a.n)-Number(b.n)),payments:payments.filter(p=>String(p.invoice_id)===String(iv.id)).sort((a,b)=>String(b.paid_at).localeCompare(String(a.paid_at)))})):[];
const nextPayment=selected?.ps.filter(p=>p.outstanding>0.005&&p.due_date>today()).sort((a,b)=>String(a.due_date).localeCompare(String(b.due_date)))[0]||null;
const nextInvoice=nextPayment?selected.inv.find(iv=>String(iv.id)===String(nextPayment.invoice_id)):null;

return <section className="empty-panel customers-workspace" dir="rtl">
 <div className="section-heading"><div><h2>إدارة العملاء والأقساط</h2><p>بيانات العملاء، أرصدة التقسيط والتحصيل.</p></div><button className="refresh-button" onClick={load}>تحديث البيانات</button></div>
 {!selected&&<div className="inventory-tabs customer-main-tabs">{[['customers','العملاء'],['collection','التحصيل'],['reports','التقارير']].map(([v,l])=><button type="button" key={v} className={workspaceTab===v?'active':''} onClick={()=>WT(v)}>{l}</button>)}</div>}
 {(!selected&&workspaceTab==='customers')&&<div className="inventory-actions"><button className="primary" type="button" onClick={()=>{F({name:'',phone:'',address:'',national_id:''});SETCountry('');SETNewCountry('');SETCountryMode('existing');SCF(true);SP(false);E('');N('')}}>+ إضافة عميل</button><button className="primary" type="button" onClick={()=>{P({customer_id:'',down:'0',months:'',monthly:''});PR([{name:'',price:'',down:'0'}]);OO(false);SETCustomerPickerSearch('');SP(true);SCF(false);E('');N('')}}>+ عملية تقسيط جديدة</button></div>}
 {(!selected&&workspaceTab==='customers')&&<div className="inventory-actions" style={{marginTop:8}}><button type="button" className="refresh-button" onClick={exportExcel}>تصدير Excel</button><button type="button" className="refresh-button" onClick={downloadTemplate}>تنزيل نموذج Excel</button><label className="refresh-button" style={{display:'inline-flex',alignItems:'center',gap:8,cursor:'pointer'}}>استيراد Excel<input type="file" accept=".xlsx,.xls" style={{display:'none'}} onChange={e=>previewImport(e.target.files?.[0])}/></label></div>}
 {(!selected&&workspaceTab==='reports')&&<div className="inventory-option-panel" style={{marginTop:14}}>
  <div className="section-heading"><div><h3>تقرير المبيعات والتحصيل</h3><p>المبيعات منفصلة عن تحصيل الأقساط.</p></div><div style={{display:'flex',gap:6,flexWrap:'wrap'}}>{[['day','يومي'],['week','أسبوعي'],['month','شهري']].map(([v,l])=><button type="button" key={v} className={reportMode===v?'primary':'refresh-button'} onClick={()=>RM(v)}>{l}</button>)}</div></div>
  <div style={{display:'flex',gap:10,alignItems:'end',flexWrap:'wrap',margin:'12px 0'}}><label>اختيار التاريخ<input type="date" value={reportDate} onChange={e=>RD(e.target.value)} /></label><span className="muted">الفترة: {dateLabel(reportRange.start)} — {dateLabel(reportRange.end)}</span><button type="button" className="refresh-button" onClick={()=>RD(today())}>اليوم</button></div>
  <h4>المبيعات</h4><div className="stat-grid"><article className="stat"><span>عدد عمليات البيع</span><strong>{reportSales.length}</strong></article><article className="stat"><span>إجمالي قيمة المبيعات</span><strong>{fmt(reportTotal)} ج</strong></article><article className="stat"><span>إجمالي المقدمات</span><strong>{fmt(reportDown)} ج</strong></article><article className="stat"><span>مبيعات كاش</span><strong>{reportCash.length} عملية · {fmt(reportCash.reduce((a,x)=>a+Number(x.price||0),0))} ج</strong></article><article className="stat"><span>مبيعات تقسيط</span><strong>{reportInstallment.length} عملية · {fmt(reportInstallment.reduce((a,x)=>a+Number(x.price||0),0))} ج</strong></article></div>
  <h4 style={{marginTop:18}}>عمليات البيع خلال الفترة</h4>{reportSaleRows.length?<div className="data-list">{reportSaleRows.map(({iv,c})=><div className="data-row" key={iv.id}><span><b>{c?.name||'عميل غير معروف'}</b><small style={{display:'block',color:'#64748b'}}>{iv.item||'—'} · {iv.sale_date}</small></span><span style={{textAlign:'left'}}><b>{fmt(iv.price)} ج</b><small style={{display:'block',color:'#64748b'}}>المقدم: {fmt(iv.down)} ج</small></span></div>)}</div>:<p className="muted">لا توجد عمليات بيع في الفترة المختارة.</p>}
  <div style={{borderTop:'1px solid #e2e8f0',marginTop:18,paddingTop:14}}><h4>التحصيل خلال الفترة (المقدمات المستلمة + الأقساط المدفوعة)</h4><div className="stat-grid"><article className="stat"><span>عدد الدفعات المحصلة</span><strong>{reportPayments.length}</strong></article><article className="stat"><span>إجمالي التحصيل</span><strong>{fmt(reportPaymentTotal)} ج</strong></article><article className="stat"><span>المقدمات المستلمة</span><strong>{fmt(reportDownReceived)} ج</strong></article><article className="stat"><span>الأقساط المدفوعة</span><strong>{fmt(reportInstallmentTotal)} ج</strong></article></div>{reportPayments.length?<div className="data-list" style={{marginTop:10}}>{reportPayments.map(p=>{const iv=invoices.find(x=>String(x.id)===String(p.invoice_id));const c=customers.find(x=>String(x.id)===String(iv?.customer_id));return <div className="data-row" key={p.id}><span><b>{c?.name||'عميل غير معروف'}</b><small style={{display:'block',color:'#64748b'}}>{iv?.item||'—'} · تاريخ التحصيل {p.paid_at}</small></span><b>{fmt(p.amt)} ج</b></div>})}</div>:<p className="muted">لا توجد دفعات أقساط محصلة في الفترة المختارة.</p>}</div>
 </div>}
 {workspaceTab==='customers'&&!selected&&importPreview&&<div className="inventory-option-panel" style={{marginTop:12}}><h3>معاينة ملف الاستيراد</h3><div className="stat-grid"><article className="stat"><span>العملاء الجدد</span><strong>{importPreview.newCustomers}</strong></article><article className="stat"><span>العمليات الصالحة</span><strong>{importPreview.operations}</strong></article><article className="stat"><span>الصفوف التي بها أخطاء</span><strong>{importPreview.errors.length}</strong></article></div>{importPreview.duplicateFile&&<p className="error">تنبيه: هذا الملف سبق استيراده.</p>}{importPreview.existingDuplicateOperations>0&&<p className="error">تنبيه: توجد {importPreview.existingDuplicateOperations} عمليات مشابهة لعمليات مسجلة مسبقًا.</p>}{importPreview.errors.length>0&&<div className="data-list">{importPreview.errors.map((x,i)=><div className="data-row" key={i}><b>الصف {x.row}</b><span>{x.reason}</span></div>)}</div>}<div className="inventory-actions"><button className="primary" type="button" disabled={importBusy||!importPreview.operations} onClick={runImport}>{importBusy?'جارٍ الاستيراد...':'تأكيد استيراد الصفوف السليمة'}</button><button type="button" className="refresh-button" disabled={importBusy} onClick={()=>{IP(null);IF(null)}}>إلغاء</button></div></div>}
 {workspaceTab==='customers'&&!selected&&showCustomer&&<form ref={customerFormRef} className="inventory-option-panel" onSubmit={saveCustomer}><h3>بيانات العميل</h3><div className="inventory-form-grid"><label>اسم العميل<input required value={customer.name} onChange={e=>F(v=>({...v,name:e.target.value}))}/></label><label>رقم التليفون<input type="tel" value={customer.phone} onChange={e=>F(v=>({...v,phone:e.target.value}))}/></label><label>العنوان بالتفصيل<input value={customer.address} onChange={e=>F(v=>({...v,address:e.target.value}))}/></label><label>البلد<select value={countryMode==='new'?'__new__':country} onChange={e=>{if(e.target.value==='__new__'){SETCountryMode('new');SETCountry('');}else{SETCountryMode('existing');SETCountry(e.target.value);SETNewCountry('');}}}><option value="">اختر البلد</option>{savedCountries.map(v=><option key={v} value={v}>{v}</option>)}<option value="__new__">بلد جديدة</option></select>{countryMode==='new'&&<input style={{marginTop:7}} value={newCountry} onChange={e=>SETNewCountry(e.target.value)} placeholder="اكتب اسم البلد الجديدة"/>}</label><label>الرقم القومي<input inputMode="numeric" maxLength="14" value={customer.national_id} onChange={e=>F(v=>({...v,national_id:e.target.value}))}/></label></div><button className="primary" disabled={busy}>حفظ العميل</button></form>}
 {workspaceTab==='customers'&&!selected&&showPlan&&<form ref={planFormRef} className="inventory-option-panel" onSubmit={savePlan}><h3>عملية تقسيط لعميل موجود</h3><div style={{display:'flex',gap:10,flexWrap:'wrap',marginBottom:14}}><button type="button" onClick={()=>OO(false)} style={{background:!oldOperation?'#4c1d95':'#fff',color:!oldOperation?'#fff':'#334155',border:!oldOperation?'1px solid #4c1d95':'1px solid #cbd5e1',borderRadius:10,padding:'11px 18px',fontWeight:!oldOperation?800:500,cursor:'pointer',transition:'all .15s ease'}}>تقسيط جديد</button><button type="button" onClick={()=>OO(true)} style={{background:oldOperation?'#4c1d95':'#fff',color:oldOperation?'#fff':'#334155',border:oldOperation?'1px solid #4c1d95':'1px solid #cbd5e1',borderRadius:10,padding:'11px 18px',fontWeight:oldOperation?800:500,cursor:'pointer',transition:'all .15s ease'}}>عملية قديمة</button></div><div className="inventory-form-grid"><div className="customer-live-picker" style={{gridColumn:'1/-1'}}><label>ابحث عن العميل بالاسم أو رقم التليفون<input type="search" value={customerPickerSearch} onChange={e=>SETCustomerPickerSearch(e.target.value)} placeholder="اكتب جزءًا من الاسم أو رقم التليفون"/></label><div className="customer-picker-results">{plan.customer_id&&<div className="customer-picker-selected">العميل المختار: <b>{customers.find(c=>String(c.id)===String(plan.customer_id))?.name||''}</b><button type="button" className="refresh-button" onClick={()=>P(v=>({...v,customer_id:''}))}>تغيير</button></div>}{!plan.customer_id&&matchedPlanCustomers.map(c=><button type="button" key={c.id} className="customer-picker-option" onPointerDown={()=>{P(v=>({...v,customer_id:String(c.id)}));SETCustomerPickerSearch(c.name+(c.phone?' - '+c.phone:''));}} onClick={()=>{P(v=>({...v,customer_id:String(c.id)}));SETCustomerPickerSearch(c.name+(c.phone?' - '+c.phone:''));}}><b>{c.name}</b><small>{c.phone||'بدون تليفون'}</small></button>)}{!plan.customer_id&&customerPickerSearch.trim()&&!matchedPlanCustomers.length&&<p className="muted">لا توجد نتائج مطابقة.</p>}</div></div><div style={{gridColumn:'1/-1'}}><h3>منتجات الفاتورة</h3>{products.map((product,index)=><div className="inventory-form-grid" key={index}><label>اسم المنتج<input required value={product.name} onChange={e=>PR(list=>list.map((x,i)=>i===index?{...x,name:e.target.value}:x))}/></label><label>سعر المنتج<input required type="number" min="0.01" step="0.01" value={product.price} onChange={e=>PR(list=>list.map((x,i)=>i===index?{...x,price:e.target.value}:x))}/></label><label>مقدم المنتج<input type="number" min="0" max={Number(product.price||0)} step="0.01" value={product.down||'0'} onChange={e=>PR(list=>list.map((x,i)=>i===index?{...x,down:e.target.value}:x))}/></label><button type="button" className="refresh-button" disabled={products.length===1} onClick={()=>PR(list=>list.filter((_,i)=>i!==index))}>حذف المنتج</button></div>)}<button type="button" className="refresh-button" onClick={()=>PR(list=>[...list,{name:'',price:'',down:'0'}])}>+ إضافة منتج آخر</button></div><label>إجمالي الفاتورة<input readOnly value={fmt(invoiceTotal)+' جنيه'} /></label><label>إجمالي مقدم المنتجات<input readOnly value={fmt(productDownTotal)+' جنيه'}/></label><label>المتبقي بعد المقدم<input readOnly value={fmt(remainingAfterDown)+' جنيه'}/></label><label>عدد الأقساط الكلي<input required={oldOperation} type="number" min={oldOperation?1:0} max="120" step="1" value={plan.months} onChange={e=>P(v=>({...v,months:e.target.value}))} placeholder="0 = بدون أقساط"/></label><label>متوسط القسط الشهري<input readOnly value={Number(plan.months)>0?fmt(plan.monthly)+' جنيه':'بدون أقساط'}/></label>{oldOperation?<><label>تاريخ الشراء القديم<input required type="date" value={legacy.purchase_date} onChange={e=>LG(v=>({...v,purchase_date:e.target.value}))}/></label><label>عدد الأقساط المدفوعة سابقًا<input required type="number" min="0" max={plan.months} step="1" value={legacy.paid_count} onChange={e=>LG(v=>({...v,paid_count:e.target.value}))}/></label><label>خصم/تسوية من المتبقي (اختياري)<input type="number" min="0" step="0.01" value={legacy.reduction} onChange={e=>LG(v=>({...v,reduction:e.target.value}))}/></label></>:<label>تاريخ أول قسط (تلقائيًا بعد شهر من الشراء)<input readOnly type="date" value={anchoredMonth(today(),1)}/></label>}</div>{oldOperation?<div className="inventory-option-panel" style={{marginTop:14}}><h3>ملخص العملية القديمة قبل الحفظ</h3><div className="stat-grid"><article className="stat"><span>الإجمالي</span><strong>{fmt(invoiceTotal)} ج</strong></article><article className="stat"><span>المدفوع (المقدم + الأقساط)</span><strong>{fmt(legacyPaid)} ج</strong></article><article className="stat"><span>المتبقي من الأقساط غير المدفوعة</span><strong>{fmt(legacyRemain)} ج</strong></article><article className="stat"><span>الأقساط المتبقية</span><strong>{legacySchedule.filter(x=>!x.done).length}</strong></article><article className="stat"><span>القسط القادم</span><strong>{legacyNext?dateLabel(legacyNext.due_date):'لا يوجد'}</strong></article></div><p className="muted">سيُنشئ النظام {legacyMonths} قسطًا من تاريخ الشراء، ويضع أول {legacyPaidCount} أقساط كمدفوعة بتاريخ استحقاق كل قسط.</p></div>:<div className="inventory-option-panel"><h3>أقساط قديمة مدفوعة من الدفتر (اختياري)</h3><p className="muted">سجل كل دفعة قديمة بقيمتها وتاريخها، وسيتم خصمها من الرصيد.</p>{history.map((x,i)=><div className="inventory-form-grid" key={i}><label>قيمة الدفعة<input type="number" min="0.01" step="0.01" value={x.amount} onChange={e=>H(a=>a.map((v,n)=>n===i?{...v,amount:e.target.value}:v))}/></label><label>تاريخ الدفع<input type="date" value={x.date} onChange={e=>H(a=>a.map((v,n)=>n===i?{...v,date:e.target.value}:v))}/></label><button type="button" className="refresh-button" onClick={()=>H(a=>a.filter((_,n)=>n!==i))}>حذف الدفعة</button></div>)}<button type="button" className="refresh-button" onClick={()=>H(a=>[...a,{amount:'',date:today()}])}>+ إضافة دفعة قديمة</button></div>}<button className="primary" disabled={busy}>{busy?'جارٍ الحفظ...':'حفظ التقسيط والأقساط'}</button></form>}
 {error&&<div className="error">{error}</div>}{notice&&<div className="success">{notice}</div>}
 {!selected&&workspaceTab==='collection'&&<section className="inventory-option-panel" style={{marginTop:14}}>
  <div className="section-heading"><div><h3 style={{margin:0}}>التحصيل والأقساط</h3><p className="muted">ترتيب الأقساط من الأقدم إلى الأحدث</p></div><strong style={{color:'#b91c1c'}}>إجمالي المتأخرات: {fmt(overdueTotal)} جنيه</strong></div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'12px 0'}}>
   {[['all','الكل'],['overdue','المتأخر'],['today','مستحق النهارده'],['upcoming','القادم']].map(([key,label])=><button key={key} type="button" className={collectionFilter===key?'primary':'refresh-button'} onClick={()=>CF(key)}>{label}</button>)}
  </div>
  {collectionRows.length?collectionRows.map(({p,iv})=>{const c=customers.find(x=>String(x.id)===String(iv.customer_id));const late=p.due_date<today();const remain=invoices.filter(x=>String(x.customer_id)===String(iv.customer_id)).reduce((a,x)=>a+invoiceRemaining(x,payments),0);return <div className="data-row" key={p.id} style={late?{borderLeft:'4px solid #b91c1c',background:'#fff7f7'}:{}}>
   <span><b>{c?.name||'عميل'}</b> · {fmt(p.outstanding)} جنيه · {dateLabel(p.due_date)}{late&&<b style={{display:'block',color:'#b91c1c'}}>متأخر {daysLate(p.due_date)} يوم</b>}</span>
   <span style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="primary" type="button" onClick={()=>{SC(iv.customer_id);OI(null)}}>فتح العميل</button>{c?.phone&&<a className="refresh-button" href={whatsappLink(c,p,remain)} target="_blank" rel="noreferrer">واتساب</a>}</span>
  </div>}):<p className="muted">لا توجد أقساط في هذه الفلترة.</p>}
 </section>}
 {selected?<>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',margin:'8px 0 16px'}}><button className="refresh-button" onClick={()=>{SC(null);OI(null);DII(null);DT('invoices');IFL('all');WT('customers');E('');N('')}}>← العودة لقائمة العملاء</button><span style={mutedStyle}>ملف العميل</span></div>
  <div style={{...cardStyle,display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,flexWrap:'wrap',marginBottom:14}}>
   <div><h2 style={{margin:'0 0 7px',fontSize:22}}>{selected.c.name}</h2><div style={{color:'#475569',direction:'ltr',textAlign:'right'}}>{selected.c.phone||'لا يوجد رقم هاتف'}</div>{selected.c.address&&<div style={{...mutedStyle,marginTop:6}}>{selected.c.address}</div>}</div>
   <div style={{display:'flex',gap:9,flexWrap:'wrap'}}><CustomerNotice supabase={supabase} customer={selected.c} rows={selected.inv.map(iv=>({invoiceId:iv.id,overdue:selected.ps.filter(p=>String(p.invoice_id)===String(iv.id)&&p.outstanding>0.005&&p.due_date<today()).reduce((sum,p)=>sum+Number(p.outstanding||0),0),remaining:invoiceRemaining(iv,payments)}))} onChanged={()=>loadCustomerNotices(selected.c.id)}/>{isAdmin&&<><button type="button" className="refresh-button" onClick={()=>{(()=>{const parts=splitAddressCountry(selected.c.address);F({name:selected.c.name||'',phone:selected.c.phone||'',address:parts.detail,national_id:selected.c.national_id||''});SETCountry(parts.country);SETNewCountry('');SETCountryMode('existing');SCF(v=>!v);})();E('');N('')}}>تعديل البيانات</button><button type="button" className="refresh-button" disabled={busy} onClick={deleteCustomer} style={{color:'#b91c1c',borderColor:'#fecaca'}}>حذف العميل</button></>}{selected.c.phone&&<><a href={'tel:'+selected.c.phone} style={{...primaryStyle,textDecoration:'none',display:'inline-flex',alignItems:'center',gap:7}}>☎ اتصال</a><a href={'https://wa.me/'+selected.c.phone.replace(/\D/g,'')} target="_blank" rel="noreferrer" style={{...primaryStyle,background:'#15803d',textDecoration:'none',display:'inline-flex',alignItems:'center',gap:7}}>واتساب</a></>}</div>
  </div>
  {showCustomer&&<form className="inventory-option-panel" onSubmit={updateCustomer}><h3>تعديل بيانات العميل</h3><div className="inventory-form-grid"><label>اسم العميل<input required value={customer.name} onChange={e=>F(v=>({...v,name:e.target.value}))}/></label><label>رقم التليفون<input type="tel" value={customer.phone} onChange={e=>F(v=>({...v,phone:e.target.value}))}/></label><label>العنوان بالتفصيل<input value={customer.address} onChange={e=>F(v=>({...v,address:e.target.value}))}/></label><label>البلد<select value={countryMode==='new'?'__new__':country} onChange={e=>{if(e.target.value==='__new__'){SETCountryMode('new');SETCountry('');}else{SETCountryMode('existing');SETCountry(e.target.value);SETNewCountry('');}}}><option value="">اختر البلد</option>{savedCountries.map(v=><option key={v} value={v}>{v}</option>)}<option value="__new__">بلد جديدة</option></select>{countryMode==='new'&&<input style={{marginTop:7}} value={newCountry} onChange={e=>SETNewCountry(e.target.value)} placeholder="اكتب اسم البلد الجديدة"/>}</label><label>الرقم القومي<input inputMode="numeric" maxLength="14" value={customer.national_id} onChange={e=>F(v=>({...v,national_id:e.target.value}))}/></label></div><div style={{display:'flex',gap:8}}><button className="primary" disabled={busy}>حفظ التعديلات</button><button type="button" className="refresh-button" onClick={()=>SCF(false)}>إلغاء</button></div></form>}<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:10,marginBottom:14}}>
   <div style={statBox}><div style={mutedStyle}>الإجمالي</div><strong style={{display:'block',fontSize:22,marginTop:8}}>{fmt(selected.total)} ج</strong></div>
   <div style={statBox}><div style={mutedStyle}>المدفوع</div><strong style={{display:'block',fontSize:22,marginTop:8,color:'#15803d'}}>{fmt(selected.paid)} ج</strong></div>
   <div style={statBox}><div style={mutedStyle}>الباقي</div><strong style={{display:'block',fontSize:22,marginTop:8,color:selected.remain>0?'#b45309':'#15803d'}}>{fmt(selected.remain)} ج</strong></div>
   <div style={statBox}><div style={mutedStyle}>المستحق المتأخر</div><strong style={{display:'block',fontSize:20,marginTop:8,color:'#b91c1c'}}>{fmt(selected.inv.reduce((sum,iv)=>{const ps=selected.ps.filter(p=>String(p.invoice_id)===String(iv.id));const future=ps.some(p=>p.outstanding>0.005&&p.due_date>today());const overdue=ps.filter(p=>p.outstanding>0.005&&p.due_date<today()).reduce((a,p)=>a+Number(p.outstanding||0),0);const remaining=invoiceRemaining(iv,payments);return sum+(remaining>0.005&&!future?remaining:overdue)},0))} ج</strong></div>
   <div style={statBox}><div style={mutedStyle}>آخر سداد</div><strong style={{display:'block',fontSize:15,marginTop:8}}>{dateLabel(payments.filter(p=>selected.inv.some(iv=>String(iv.id)===String(p.invoice_id))).sort((a,b)=>String(b.paid_at).localeCompare(String(a.paid_at)))[0]?.paid_at)}</strong></div>
  </div>
  <div ref={statementRef} className="customer-statement-print" dir="rtl"><header><h1>الحسن للأجهزة الكهربائية والأدوات المنزلية</h1><h2>كشف حساب العميل</h2><p>العميل: {selected.c.name} · الهاتف: {selected.c.phone||'—'} · تاريخ الطباعة: {dateLabel(today())}</p></header>{detailRows.map(iv=><section key={iv.id}><h3>فاتورة رقم {iv.id} · {iv.item||'—'}</h3><p>الإجمالي: {fmt(iv.price)} ج · المقدم: {fmt(iv.down)} ج · المدفوع: {fmt(Number(iv.down||0)+invoicePaymentTotal(payments,iv.id)+Number(iv.adjustment||0))} ج · المتبقي: {fmt(invoiceRemaining(iv,payments))} ج</p><table className="customer-installment-table" dir="rtl"><thead><tr><th>القسط</th><th>قيمة القسط</th><th>تاريخ الاستحقاق</th><th>الحالة</th><th>أيام التأخير</th><th>تاريخ السداد الفعلي</th><th>المتبقي</th></tr></thead><tbody>{iv.installments.map(p=>{const late=!p.isPaid&&p.due_date<today();return <tr key={p.id}><td>{p.n}</td><td>{fmt(p.amt)} ج</td><td>{dateLabel(p.due_date)}</td><td>{p.isPaid?'مسدد':p.isPartial?'مسدد جزئيًا':late?'متأخر':'غير مسدد'}</td><td>{overdueDays(p.due_date,p.isPaid?p.actualPaidAt:null)?overdueDays(p.due_date,p.isPaid?p.actualPaidAt:null)+' يوم':'—'}</td><td>{p.isPaid&&p.actualPaidAt?dateLabel(p.actualPaidAt):'—'}</td><td>{fmt(p.outstanding)} ج</td></tr>})}</tbody></table></section>)}<section className="statement-notices-print"><h3>سجل الإنذارات</h3>{customerNotices.length?<table className="customer-installment-table" dir="rtl"><thead><tr><th>تاريخ الإنذار</th><th>الفواتير</th><th>المبلغ</th><th>تاريخ الإرسال</th><th>رقم التتبع</th><th>الحالة</th></tr></thead><tbody>{customerNotices.map(item=><tr key={item.id}><td>{dateLabel(item.notice_date||item.created_at)}</td><td>{(Array.isArray(item.invoice_ids)?item.invoice_ids:[]).join('، ')||'—'}</td><td>{fmt(item.amount||0)} ج</td><td>{item.sent_date?dateLabel(item.sent_date):'—'}</td><td>{item.tracking_number||'—'}</td><td>{item.sent_date?'تم الإرسال':'لم يُرسل'}</td></tr>)}</tbody></table>:<p className="statement-print-note">لا توجد إنذارات مسجلة لهذا العميل.</p>}</section><footer className="statement-print-footer">جميع المبالغ بالجنيه المصري.</footer></div>
  <div className="inventory-tabs customer-detail-tabs">
   <button type="button" className={detailTab==='invoices'?'active':''} onClick={()=>DT('invoices')}>الفواتير</button>
   <button type="button" className={detailTab==='installments'?'active':''} onClick={()=>DT('installments')}>الأقساط</button>
  </div>
  {detailTab==='invoices'&&<div>
   <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap',margin:'8px 0 12px'}}><h3 style={{margin:0}}>فواتير العميل</h3><div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}><span style={mutedStyle}>{detailRows.length} فاتورة</span><button type="button" className="refresh-button" onClick={async()=>{const source=statementRef.current;if(!source)return;const body=document.body;body.querySelectorAll('.customer-statement-print-document').forEach(node=>node.remove());const printable=source.cloneNode(true);printable.classList.add('customer-statement-print-document');body.classList.add('printing-customer-statement');body.appendChild(printable);const cleanup=()=>{printable.remove();body.classList.remove('printing-customer-statement')};window.addEventListener('afterprint',cleanup,{once:true});try{await WebviewPrint.print({name:'كشف حساب العميل'});}catch(err){cleanup();window.alert('تعذرت طباعة كشف الحساب. تأكد من وجود خدمة الطباعة على الهاتف ثم حاول مرة أخرى.');console.error(err);}}}>طباعة كشف الحساب</button></div></div>
   {detailRows.length?detailRows.map(iv=><article key={iv.id} style={{...cardStyle,marginBottom:10,padding:0,overflow:'hidden'}}>
    <button type="button" className="customer-invoice-toggle" onClick={()=>{DII(String(iv.id));IFL('all');NP({amount:String(iv.installments.find(p=>p.outstanding>0.005)?.outstanding||''),paid_at:today(),note:'',payment_method:'كاش'});DT('installments')}}>
     <span className="customer-invoice-toggle-info"><b>فاتورة رقم {iv.id}</b><small>{iv.item||'—'} · الإجمالي {fmt(iv.price)} ج · المقدم {fmt(iv.down)} ج · المدفوع {fmt(Number(iv.down||0)+invoicePaymentTotal(payments,iv.id)+Number(iv.adjustment||0))} ج · المتبقي {fmt(invoiceRemaining(iv,payments))} ج · {iv.months} شهر · القسط الشهري {fmt(iv.monthly)} ج · يوم الاستحقاق {iv.due_day||'—'} · أول قسط {iv.first_due_date?dateLabel(iv.first_due_date):'—'}</small></span><span className="customer-invoice-toggle-action">عرض الأقساط ←</span>
    </button>
    {(()=>{const due=iv.installments.filter(p=>p.due_date<=today());const overdue=iv.installments.filter(p=>p.due_date<today()&&p.outstanding>0.005);const next=iv.installments.filter(p=>p.due_date>today()&&p.outstanding>0.005).sort((a,b)=>String(a.due_date).localeCompare(String(b.due_date)))[0]||null;const remaining=invoiceRemaining(iv,payments);const overdueAmount=remaining>0.005&&!next?remaining:overdue.reduce((sum,p)=>sum+Number(p.outstanding||0),0);const expected=due.reduce((sum,p)=>sum+Number(p.amt||0),0);return <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:8,padding:'0 14px 12px'}}><div style={{background:'#f8fafc',borderRadius:9,padding:10}}><small style={{color:'#64748b'}}>الأقساط التي استحقت</small><b style={{display:'block',marginTop:4}}>{due.length} قسط</b></div><div style={{background:'#f8fafc',borderRadius:9,padding:10}}><small style={{color:'#64748b'}}>المفروض سداده حتى اليوم</small><b style={{display:'block',marginTop:4}}>{fmt(expected)} ج</b></div><div style={{background:'#fff7f7',borderRadius:9,padding:10}}><small style={{color:'#b91c1c'}}>المستحق المتأخر</small><b style={{display:'block',marginTop:4,color:'#b91c1c'}}>{fmt(overdueAmount)} ج</b></div><div style={{background:'#f8fafc',borderRadius:9,padding:10}}><small style={{color:'#64748b'}}>موعد القسط القادم</small><b style={{display:'block',marginTop:4}}>{next?dateLabel(next.due_date):'لا يوجد'}</b></div></div>})()}
    {editingInvoiceId===String(iv.id)&&<div className="inventory-option-panel" style={{margin:'0 14px 12px'}}><h4>تعديل بنود الفاتورة والمقدم</h4>{invoiceEditDraft.map((p,index)=><div className="inventory-form-grid" key={p.id}><label>اسم المنتج<input value={p.product_name} onChange={e=>IEDraft(rows=>rows.map((x,i)=>i===index?{...x,product_name:e.target.value}:x))}/></label><label>سعر المنتج<input type="number" min="0.01" step="0.01" value={p.price} onChange={e=>IEDraft(rows=>rows.map((x,i)=>i===index?{...x,price:e.target.value}:x))}/></label><label>مقدم المنتج<input type="number" min="0" step="0.01" value={p.down_payment} onChange={e=>IEDraft(rows=>rows.map((x,i)=>i===index?{...x,down_payment:e.target.value}:x))}/></label></div>)}<div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="primary" disabled={busy} onClick={()=>saveInvoiceEdit(iv)}>حفظ تعديل الفاتورة</button><button type="button" className="refresh-button" disabled={busy} onClick={()=>EInvoice(null)}>إلغاء</button></div></div>}
 {editingAdjustmentId===String(iv.id)&&<div className="inventory-option-panel" style={{margin:'0 14px 12px'}}><label>فرق مدفوع سابقًا (يسمح بالسالب)<input type="number" step="0.01" value={adjustmentDraft} onChange={e=>AD(e.target.value)} /></label><p className="muted">المتبقي = الإجمالي − المقدم − الدفعات + فرق المدفوع سابقًا. الفرق يُضاف إلى رصيد آخر قسط غير مسدد.</p><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="primary" disabled={busy} onClick={()=>saveInvoiceAdjustment(iv)}>حفظ وتحديث المتبقي</button><button type="button" className="refresh-button" disabled={busy} onClick={()=>EAI(null)}>إلغاء</button></div></div>}
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,padding:'0 14px 12px'}}><span style={mutedStyle}>{iv.products.length?iv.products.length+' منتج':'لا توجد بنود منتجات مفصلة'} · فرق المدفوع سابقًا: {fmt(iv.adjustment||0)} ج</span><div style={{display:'flex',gap:7,flexWrap:'wrap'}}>{isAdmin&&<><button type="button" className="refresh-button" onClick={()=>startEditInvoice(iv)}>تعديل الفاتورة</button><button type="button" className="refresh-button" onClick={()=>{EAI(String(iv.id));AD(String(iv.adjustment??0));E('');N('')}}>تعديل فرق المدفوع</button><button type="button" className="refresh-button" disabled={busy} onClick={()=>recalculateInvoice(iv)}>إعادة حساب الفاتورة</button><button type="button" className="refresh-button" disabled={busy} onClick={()=>deleteInvoice(iv)}>حذف الفاتورة</button></>}</div></div>
   </article>):<div style={cardStyle}>لا توجد فواتير مسجلة لهذا العميل حتى الآن.</div>}
   <section className="customer-notice-history-panel">
    <div className="section-heading"><div><h3 style={{margin:0}}>سجل الإنذارات</h3><p>جميع الإنذارات التي تم إنشاؤها لهذا العميل.</p></div><span className="muted">{customerNotices.length} إنذار</span></div>
    {customerNotices.length? <div className="customer-notice-history-table-wrap"><table className="customer-notice-history-table" dir="rtl"><thead><tr><th>تاريخ الإنذار</th><th>رقم الفاتورة</th><th>المبلغ</th><th>تاريخ الإرسال</th><th>رقم التتبع</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>{customerNotices.map(item=>{const ids=Array.isArray(item.invoice_ids)?item.invoice_ids:[];const fallbackAmount=selected.inv.filter(iv=>ids.map(String).includes(String(iv.id))).reduce((sum,iv)=>sum+selected.ps.filter(p=>String(p.invoice_id)===String(iv.id)&&p.outstanding>0.005&&p.due_date<today()).reduce((a,p)=>a+Number(p.outstanding||0),0),0);return <tr key={item.id}><td>{dateLabel(item.notice_date||item.created_at?.slice(0,10))}</td><td>{ids.length?ids.join('، '):'—'}</td><td>{fmt(Number(item.amount||0)||fallbackAmount)} ج</td><td>{item.sent_date?dateLabel(item.sent_date):'—'}</td><td>{item.tracking_number||'—'}</td><td><span className={'status-chip '+(item.sent_date?'active':'expired')}>{item.sent_date?'تم الإرسال':'لسه ما اتبعتش'}</span></td><td>{!item.sent_date&&<button type="button" className="refresh-button" onClick={()=>deleteCustomerNotice(item)} style={{color:'#b91c1c',borderColor:'#fecaca'}}>حذف</button>}</td></tr>})}</tbody></table></div>:<p className="muted" style={{marginTop:12}}>لا توجد إنذارات مسجلة لهذا العميل.</p>}
   </section>
  </div>}
  {detailTab==='installments'&&<div style={{...cardStyle,marginTop:8}}>
   <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}><h3 style={{margin:0}}>أقساط الفاتورة</h3><span style={mutedStyle}>{detailRows.find(iv=>String(iv.id)===String(detailInvoiceId))?'فاتورة رقم '+detailInvoiceId:'لم يتم اختيار فاتورة'}</span></div>
   <div className="inventory-option-panel" style={{marginTop:12}}><h4 style={{marginTop:0}}>إضافة دفعة جديدة</h4><div className="inventory-form-grid"><label>مبلغ الدفعة<input type="number" min="0.01" step="0.01" value={newPayment.amount} onChange={e=>NP(v=>({...v,amount:e.target.value}))} placeholder="اكتب مبلغ الدفعة" /></label><label>تاريخ الدفعة<input type="date" value={newPayment.paid_at} onChange={e=>NP(v=>({...v,paid_at:e.target.value}))}/></label><label>طريقة الدفع<select value={newPayment.payment_method||'كاش'} onChange={e=>NP(v=>({...v,payment_method:e.target.value}))}><option>كاش</option><option>شبكة</option></select></label><label style={{gridColumn:'1/-1'}}>ملحوظة اختيارية<input value={newPayment.note} onChange={e=>NP(v=>({...v,note:e.target.value}))} placeholder="ملحوظة عن الدفعة" /></label></div><button type="button" className="primary" disabled={busy||!detailRows.find(x=>String(x.id)===String(detailInvoiceId))||invoiceRemaining(detailRows.find(x=>String(x.id)===String(detailInvoiceId))||{price:0},payments)<=0} onClick={()=>{const invoice=detailRows.find(x=>String(x.id)===String(detailInvoiceId));if(invoice)savePayment(invoice)}}>حفظ الدفعة</button></div>
   <div className="inventory-option-panel" style={{marginTop:12}}><h4 style={{marginTop:0}}>سجل دفعات الفاتورة</h4>{(()=>{const iv=detailRows.find(x=>String(x.id)===String(detailInvoiceId));if(!iv)return null;return iv.payments.length?iv.payments.map(p=><div key={p.id} className="data-row"><span><b>{fmt(p.amount)} جنيه</b><small style={{display:'block',color:'#64748b'}}>{dateLabel(p.paid_at)}{p.note?' · '+p.note:''}</small>{editingPaymentId===String(p.id)&&<div className="inventory-form-grid" style={{marginTop:10}}><label>قيمة الدفعة<input type="number" min="0.01" step="0.01" value={newPayment.amount} onChange={e=>NP(v=>({...v,amount:e.target.value}))}/></label><label>تاريخ الدفعة<input type="date" value={newPayment.paid_at} onChange={e=>NP(v=>({...v,paid_at:e.target.value}))}/></label><label style={{gridColumn:'1/-1'}}>البيان<input value={newPayment.note} onChange={e=>NP(v=>({...v,note:e.target.value}))}/></label><div style={{display:'flex',gap:7,flexWrap:'wrap'}}><button type="button" className="primary" disabled={busy} onClick={()=>updatePayment(p,iv)}>حفظ التعديل</button><button type="button" className="refresh-button" disabled={busy} onClick={()=>{EP(null);NP({amount:'',paid_at:today(),note:'',payment_method:'كاش'});}}>إلغاء</button></div></div>}</span><div style={{display:'flex',gap:7,flexWrap:'wrap'}}><button type="button" className="refresh-button" disabled={busy} onClick={()=>{EP(String(p.id));NP({amount:String(p.amount),paid_at:p.paid_at||today(),note:p.note||'',payment_method:p.daily_payment_method||'كاش'});E('');N('');}}>تعديل الدفعة</button><button type="button" className="refresh-button" disabled={busy} onClick={()=>deletePayment(p,iv)}>حذف الدفعة</button></div></div>):<p className="muted">لا توجد دفعات مسجلة لهذه الفاتورة.</p>})()}</div>
   {(()=>{const iv=detailRows.find(x=>String(x.id)===String(detailInvoiceId));if(!iv)return <p className="muted">ارجع إلى تبويب الفواتير واضغط على الفاتورة المطلوبة لعرض أقساطها.</p>;const all=iv.installments;const counts={all:all.length,paid:all.filter(p=>p.isPaid).length,overdue:all.filter(p=>!p.isPaid&&p.due_date<today()).length,due:all.filter(p=>!p.isPaid&&p.due_date===today()).length,upcoming:all.filter(p=>!p.isPaid&&p.due_date>today()).length};const schedule=all.filter(p=>installmentFilter==='all'||(installmentFilter==='paid'?p.isPaid:installmentFilter==='overdue'?!p.isPaid&&p.due_date<today():installmentFilter==='due'?!p.isPaid&&p.due_date===today():!p.isPaid&&p.due_date>today()));return <><div className="inventory-tabs customer-installment-filters" style={{marginTop:12}}>{[['all','الكل'],['paid','مسدد'],['overdue','متأخر'],['due','مستحق اليوم'],['upcoming','قادم']].map(([v,l])=><button type="button" key={v} className={installmentFilter===v?'active':''} onClick={()=>IFL(v)}>{l} ({counts[v]})</button>)}</div><div className="customer-installment-table-wrap"><table className="customer-installment-table" dir="rtl"><thead><tr><th>القسط</th><th>قيمة القسط</th><th>تاريخ الاستحقاق</th><th>الحالة</th><th>أيام التأخير</th><th>تاريخ السداد الفعلي</th><th>المتبقي</th><th>إجراءات</th></tr></thead><tbody>{schedule.length?schedule.map(p=>{const lateDaysCount=overdueDays(p.due_date,p.isPaid?p.actualPaidAt:null);const late=!p.isPaid&&p.due_date<today();return <><tr key={p.id}><td>{p.n}</td><td>{fmt(p.amt)} ج</td><td>{dateLabel(p.due_date)}</td><td className={p.isPaid?'paid':late?'late':'pending'}>{p.isPaid?'مسدد':p.isPartial?'مسدد جزئيًا':late?'متأخر':'غير مسدد'}</td><td>{lateDaysCount?lateDaysCount+' يوم':'—'}</td><td>{p.isPaid&&p.actualPaidAt?dateLabel(p.actualPaidAt):'—'}</td><td>{fmt(p.outstanding)} ج</td><td><button type="button" className="refresh-button" disabled={busy} onClick={()=>{EII(String(p.id));IDraft({amt:String(p.amt),due_date:p.due_date||today()});E('');N('')}}>تعديل القسط</button></td></tr>{editingInstallmentId===String(p.id)&&<tr key={String(p.id)+'-edit'}><td colSpan="8"><div className="inventory-option-panel"><div className="inventory-form-grid"><label>قيمة القسط<input type="number" min={Number(p.paidAmount||0)} step="0.01" value={installmentDraft.amt} onChange={e=>IDraft(v=>({...v,amt:e.target.value}))}/></label><label>تاريخ الاستحقاق<input type="date" value={installmentDraft.due_date} onChange={e=>IDraft(v=>({...v,due_date:e.target.value}))}/></label></div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="primary" disabled={busy} onClick={()=>saveInstallment(p,iv)}>حفظ تعديل القسط</button><button type="button" className="refresh-button" disabled={busy} onClick={()=>EII(null)}>إلغاء</button></div></div></td></tr>}</>}) : <tr><td colSpan="8" className="customer-empty-cell">لا توجد أقساط في هذه الفلترة.</td></tr>}</tbody></table></div></>})()}
  </div>}
 </>:<>
  <div className="inventory-option-panel customer-search-grid"><label>الرقم القومي<input inputMode="numeric" value={searchNationalId} onChange={e=>SNI(e.target.value)} placeholder="ابحث بالرقم القومي"/></label><label>رقم التليفون<input type="tel" value={searchPhone} onChange={e=>SPH(e.target.value)} placeholder="ابحث برقم التليفون"/></label><label>الاسم<input value={searchName} onChange={e=>SN(e.target.value)} placeholder="ابحث باسم العميل"/></label><label>العنوان<input value={searchAddress} onChange={e=>SAD(e.target.value)} placeholder="ابحث بالعنوان"/></label></div>
  <div className="customer-table-wrap"><table className="customer-table" dir="rtl"><thead><tr><th>الاسم</th><th>رقم التليفون</th><th>العنوان</th><th>الباقي عليه</th><th>الأقساط المستحقة</th><th className="customer-details-heading">تفاصيل</th></tr></thead><tbody>{visibleCustomers.length?visibleCustomers.map(r=>{const dueCount=r.ps.filter(p=>p.outstanding>0.005&&p.due_date<=today()).length;return <tr key={r.c.id}><td className="customer-name-cell">{r.c.name||'—'}</td><td>{r.c.phone||'—'}</td><td>{r.c.address||'—'}</td><td className="customer-money-cell">{fmt(r.remain)} ج</td><td>{dueCount}</td><td className="customer-details-cell"><button type="button" aria-label={'تفاصيل العميل '+r.c.name} title="فتح ملف العميل" onClick={()=>{SC(r.c.id);OI(null);DII(null);DT('invoices');IFL('all');E('');N('')}}>ⓘ</button></td></tr>}) : <tr><td colSpan="6" className="customer-empty-cell">لا يوجد عملاء مطابقون للبحث.</td></tr>}</tbody></table></div>
  <div className="customer-pagination"><span>إجمالي العملاء: <b>{rows.length}</b></span><div className="customer-page-controls"><label>عدد العملاء في الصفحة<select value={pageSize} onChange={e=>setPageSize(Number(e.target.value))}><option value={20}>٢٠</option><option value={50}>٥٠</option></select></label><button type="button" disabled={customerPage<=1} onClick={()=>setCustomerPage(p=>Math.max(1,p-1))}>السابق</button><span>صفحة {customerPage} من {customerPageCount}</span><button type="button" disabled={customerPage>=customerPageCount} onClick={()=>setCustomerPage(p=>Math.min(customerPageCount,p+1))}>التالي</button></div></div>
 </>}
 <small className="muted">جميع المبالغ بالجنيه المصري. بيانات العميل والفواتير والأقساط تُقرأ مباشرة من قاعدة البيانات.</small>
</section>;
}
