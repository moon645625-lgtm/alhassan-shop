import React from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('Alhassan UI render failure:', error, info?.componentStack);
  }
  render() {
    if (this.state.error) {
      return <main dir="rtl" style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24,background:'#f4f6fa',fontFamily:'Arial,sans-serif'}}>
        <section style={{width:'min(680px,100%)',background:'#fff',padding:24,borderRadius:16,boxShadow:'0 8px 30px #0001'}}>
          <h1 style={{color:'#991b1b',fontSize:22}}>تعذر فتح واجهة التطبيق</h1>
          <p>حدث خطأ أثناء عرض إحدى صفحات النظام. لم يتم حذف أو تعديل أي بيانات.</p>
          <pre dir="ltr" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',background:'#f8fafc',padding:12,borderRadius:8,fontSize:12}}>{String(this.state.error?.stack || this.state.error?.message || this.state.error)}</pre>
          <button type="button" onClick={() => window.location.reload()} style={{padding:'10px 18px',border:0,borderRadius:8,background:'#172554',color:'#fff',cursor:'pointer'}}>إعادة تحميل التطبيق</button>
        </section>
      </main>;
    }
    return this.props.children;
  }
}

if (Capacitor.isNativePlatform()) {
  StatusBar.hide().catch((error) => console.warn('تعذر إخفاء شريط الحالة:', error));
}

if ('serviceWorker' in navigator && !Capacitor.isNativePlatform() && !window.__TAURI_INTERNALS__) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('تعذر تسجيل Service Worker:', error);
    });
  });
}
window.addEventListener('error', (event) => {
  console.error('Alhassan window error:', event.error || event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  console.error('Alhassan unhandled promise rejection:', event.reason);
});
createRoot(document.getElementById('root')).render(
  <React.StrictMode><AppErrorBoundary><App /></AppErrorBoundary></React.StrictMode>
);
