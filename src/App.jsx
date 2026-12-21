import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { LogIn, LogOut, Package, Users, ShoppingCart, Settings, AlertCircle } from 'lucide-react';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && key ? createClient(url, key) : null;

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [section, setSection] = useState('overview');

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function signIn(e) {
    e.preventDefault(); setError('');
    if (!supabase) return setError('إعدادات Supabase غير مكتملة. يلزم إضافة رابط المشروع والمفتاح العام في إعدادات Vercel.');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError('تعذر تسجيل الدخول. راجع البريد الإلكتروني وكلمة المرور.');
  }
  async function signOut() { await supabase?.auth.signOut(); }

  if (loading) return <main className="center"><div className="loader" /> جارٍ التحميل...</main>;
  if (!session) return <main className="login-shell"><form className="login-card" onSubmit={signIn}>
    <div className="brand-mark">ح</div><p className="eyebrow">نظام إدارة الأعمال</p><h1>الحسن للأجهزة</h1><p className="muted">سجّل الدخول للمتابعة</p>
    <label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="name@example.com" /></label>
    <label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="••••••••" /></label>
    {error && <div className="error"><AlertCircle size={17}/>{error}</div>}
    <button className="primary" type="submit"><LogIn size={18}/> تسجيل الدخول</button>
    <small>الدخول متاح للمستخدمين المسجلين فقط</small>
  </form></main>;

  const items = [{id:'overview',label:'الرئيسية',icon:Package},{id:'sales',label:'المبيعات',icon:ShoppingCart},{id:'customers',label:'العملاء والأقساط',icon:Users},{id:'inventory',label:'المخزون',icon:Package},{id:'settings',label:'الإعدادات',icon:Settings}];
  return <div className="app-shell"><aside className="sidebar"><div className="side-brand"><div className="brand-mark small">ح</div><div><b>الحسن</b><small>للأجهزة والأدوات المنزلية</small></div></div><nav>{items.map(item=><button key={item.id} className={section===item.id?'nav-item active':'nav-item'} onClick={()=>setSection(item.id)}><item.icon size={19}/>{item.label}</button>)}</nav><button className="logout" onClick={signOut}><LogOut size={18}/> تسجيل الخروج</button></aside><main className="content"><header><div><p className="eyebrow">لوحة التحكم</p><h1>{items.find(x=>x.id===section)?.label}</h1></div><span className="user-pill">{session.user.email}</span></header>{section==='overview'?<><div className="welcome"><div><h2>أهلاً بك في نظام الحسن</h2><p>إدارة المبيعات والعملاء والمخزون من مكان واحد.</p></div><Package size={44}/></div><div className="stat-grid"><article className="stat"><span>المبيعات اليومية</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>العملاء</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>الأقساط المستحقة</span><strong>—</strong><small>سيتم ربط البيانات</small></article><article className="stat"><span>أصناف المخزون</span><strong>—</strong><small>سيتم ربط البيانات</small></article></div><div className="notice">تم تجهيز واجهة الدخول. بعد ضبط مفاتيح Supabase وإنشاء الجداول ستظهر بيانات العمل الفعلية هنا.</div></>:<div className="empty-panel"><h2>{items.find(x=>x.id===section)?.label}</h2><p>القسم جاهز لاستكمال ربطه بقاعدة البيانات.</p></div>}</main></div>;
}