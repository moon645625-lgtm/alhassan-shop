import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { LogIn, LogOut, Package, Users, ShoppingCart, Settings, AlertCircle } from 'lucide-react';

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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [section, setSection] = useState('overview');

  useEffect(() => {
    let mounted = true;
    if (!supabase) { setLoading(false); return; }

    supabase.auth.getSession()
      .then(({ data, error: sessionError }) => {
        if (!mounted) return;
        if (sessionError) setError('تعذر التحقق من جلسة الدخول. حدّث الصفحة وحاول مرة أخرى.');
        setSession(data?.session ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) {
          setSession(null);
          setLoading(false);
          setError('تعذر الاتصال بخدمة تسجيل الدخول.');
        }
      });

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
    setError('');
    if (!supabase) {
      setError('إعدادات Supabase غير مكتملة. أضف رابط المشروع والمفتاح العام في إعدادات Vercel.');
      return;
    }
    setSubmitting(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });
      if (authError) setError('تعذر تسجيل الدخول. تأكد من البريد الإلكتروني وكلمة المرور وأن الحساب مُفعّل.');
      else setPassword('');
    } catch {
      setError('حدث خطأ أثناء تسجيل الدخول. تحقق من اتصال الإنترنت وحاول مجددًا.');
    } finally {
      setSubmitting(false);
    }
  }

  async function signOut() {
    if (!supabase || signingOut) return;
    setError('');
    setSigningOut(true);
    const { error: authError } = await supabase.auth.signOut();
    if (authError) setError('تعذر تسجيل الخروج. حاول مرة أخرى.');
    setSigningOut(false);
  }

  if (loading) return <main className="center"><div className="loader" /> جارٍ التحقق من تسجيل الدخول...</main>;

  if (!supabase) return <main className="login-shell"><section className="login-card">
    <div className="brand-mark">ح</div><p className="eyebrow">نظام إدارة الأعمال</p><h1>الحسن للأجهزة</h1>
    <div className="error"><AlertCircle size={17}/> إعدادات Supabase غير مكتملة. أضف VITE_SUPABASE_URL وVITE_SUPABASE_ANON_KEY في إعدادات Vercel ثم أعد النشر.</div>
  </section></main>;

  // لا يتم عرض أي جزء من التطبيق إلا بوجود جلسة Auth صالحة.
  if (!session) return <main className="login-shell"><form className="login-card" onSubmit={signIn}>
    <div className="brand-mark">ح</div><p className="eyebrow">نظام إدارة الأعمال</p><h1>الحسن للأجهزة</h1><p className="muted">سجّل الدخول للمتابعة</p>
    <label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username" placeholder="name@example.com" /></label>
    <label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password" placeholder="••••••••" /></label>
    {error && <div className="error"><AlertCircle size={17}/>{error}</div>}
    <button className="primary" type="submit" disabled={submitting}>{submitting ? 'جارٍ تسجيل الدخول...' : <><LogIn size={18}/> تسجيل الدخول</>}</button>
    <small>الدخول متاح للحسابات التي أنشأها مسؤول النظام فقط</small>
  </form></main>;

  const items = [{id:'overview',label:'الرئيسية',icon:Package},{id:'sales',label:'المبيعات',icon:ShoppingCart},{id:'customers',label:'العملاء والأقساط',icon:Users},{id:'inventory',label:'المخزون',icon:Package},{id:'settings',label:'الإعدادات',icon:Settings}];
  return <div className="app-shell"><aside className="sidebar"><div className="side-brand"><div className="brand-mark small">ح</div><div><b>الحسن</b><small>للأجهزة والأدوات المنزلية</small></div></div><nav>{items.map(item=><button key={item.id} className={section===item.id?'nav-item active':'nav-item'} onClick={()=>setSection(item.id)}><item.icon size={19}/>{item.label}</button>)}</nav><button className="logout" onClick={signOut} disabled={signingOut}><LogOut size={18}/>{signingOut ? 'جارٍ تسجيل الخروج...' : 'تسجيل الخروج'}</button></aside><main className="content"><header><div><p className="eyebrow">لوحة التحكم</p><h1>{items.find(x=>x.id===section)?.label}</h1></div><span className="user-pill">{session.user.email}</span></header>{error && <div className="error">{error}</div>}{section==='overview'?<><div className="welcome"><div><h2>أهلاً بك في نظام الحسن</h2><p>إدارة المبيعات والعملاء والمخزون من مكان واحد.</p></div><Package size={44}/></div><div className="stat-grid"><article className="stat"><span>المبيعات اليومية</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>العملاء</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>الأقساط المستحقة</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>أصناف المخزون</span><strong>—</strong><small>سيتم ربط البيانات</small></article></div><div className="notice">تم تأمين واجهة التطبيق بتسجيل دخول Supabase Auth. لا تظهر صفحات النظام إلا بعد تسجيل الدخول.</div></>:<div className="empty-panel"><h2>{items.find(x=>x.id===section)?.label}</h2><p>القسم جاهز لاستكمال ربطه بقاعدة البيانات.</p></div>}</main></div>;
}
