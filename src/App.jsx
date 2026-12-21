import React, { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { LogIn, LogOut, Package, Users, ShoppingCart, Settings, AlertCircle, ShieldCheck } from 'lucide-react';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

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

  const items = [{id:'overview',label:'الرئيسية',icon:Package},{id:'sales',label:'المبيعات',icon:ShoppingCart},{id:'customers',label:'العملاء والأقساط',icon:Users},{id:'inventory',label:'المخزون',icon:Package},{id:'settings',label:'الإعدادات',icon:Settings}];
  return <div className="app-shell"><aside className="sidebar"><div className="side-brand"><div className="brand-mark small">ح</div><div><b>الحسن</b><small>للأجهزة والأدوات المنزلية</small></div></div><nav>{items.map(item=><button key={item.id} className={section===item.id?'nav-item active':'nav-item'} onClick={()=>setSection(item.id)}><item.icon size={19}/>{item.label}</button>)}</nav><button className="logout" onClick={signOut} disabled={signingOut}><LogOut size={18}/>{signingOut ? 'جارٍ تسجيل الخروج...' : 'تسجيل الخروج'}</button></aside><main className="content"><header><div><p className="eyebrow">لوحة التحكم</p><h1>{items.find(x=>x.id===section)?.label}</h1></div><span className="user-pill">{session.user.email}</span></header>{error && <div className="error">{error}</div>}{section==='overview'?<><div className="welcome"><div><h2>أهلاً بك في نظام الحسن</h2><p>إدارة المبيعات والعملاء والمخزون من مكان واحد.</p></div><Package size={44}/></div><div className="stat-grid"><article className="stat"><span>المبيعات اليومية</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>العملاء</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>الأقساط المستحقة</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>أصناف المخزون</span><strong>—</strong><small>سيتم ربط البيانات</small></article></div><div className="notice">لا تظهر صفحات النظام إلا بعد تسجيل الدخول.</div></>:section==='settings' ? <div className="settings-stack">
    {!isAdmin ? <div className="empty-panel"><h2>الإعدادات</h2><p>إدارة الموظفين والدعوات متاحة لحساب المدير فقط.</p></div> : <>
      <section className="empty-panel"><div className="section-heading"><div><h2>الموظفون</h2><p>الحسابات المسجلة في النظام.</p></div><button className="refresh-button" onClick={loadAdminOverview}>تحديث</button></div>
        {adminOverviewLoading ? <p>جارٍ تحميل الموظفين...</p> : adminOverview.employees.length ? <div className="data-list">{adminOverview.employees.map((p,i)=><div className="data-row" key={p.id||i}><div><b>{p.full_name||'موظف'}</b><small>{p.email||''}</small></div><span className="status-chip active">موظف</span></div>)}</div> : <p className="muted">لا يوجد موظفون مسجلون حتى الآن.</p>}
      </section>
      <section className="empty-panel"><div className="section-heading"><div><h2>أكواد الدعوة</h2><p>حالة كل كود محفوظ في قاعدة البيانات.</p></div><button className="refresh-button" onClick={loadAdminOverview}>تحديث الحالة</button></div>
        {adminOverviewLoading ? <p>جارٍ تحميل الأكواد...</p> : adminOverview.invitations.length ? <div className="data-list">{adminOverview.invitations.map((v,i)=><div className="data-row" key={v.id||i}><div><b>دعوة #{i+1}</b><small>{v.expires_at ? 'تنتهي: '+new Date(v.expires_at).toLocaleString('ar-EG') : 'بلا تاريخ انتهاء'}</small></div><span className={'status-chip '+(v.status==='مستخدم'?'used':v.status==='منتهي'?'expired':'active')}>{v.status}</span></div>)}</div> : <p className="muted">لا توجد أكواد دعوة.</p>}
      </section>
    </>}
  </div> : <div className="empty-panel"><h2>{items.find(x=>x.id===section)?.label}</h2><p>القسم جاهز لاستكمال ربطه بقاعدة البيانات.</p></div>}</main></div>;
}
