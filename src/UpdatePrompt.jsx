import { useCallback, useEffect, useState } from 'react';

const CURRENT_BUILD = String(import.meta.env.VITE_APP_BUILD_ID || '');

export default function UpdatePrompt() {
  const [availableBuild, setAvailableBuild] = useState('');

  const checkForUpdate = useCallback(async () => {
    if (!CURRENT_BUILD || document.visibilityState === 'hidden') return;
    try {
      const response = await fetch('/version.json', {
        method: 'GET',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!response.ok) return;
      const data = await response.json();
      const remoteBuild = String(data?.buildId || '');
      if (remoteBuild && remoteBuild !== CURRENT_BUILD) {
        setAvailableBuild(remoteBuild);
      }
    } catch (error) {
      console.warn('تعذر التحقق من إصدار تطبيق الحسن:', error);
    }
  }, []);

  useEffect(() => {
    checkForUpdate();
    const interval = window.setInterval(checkForUpdate, 30 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', checkForUpdate);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', checkForUpdate);
    };
  }, [checkForUpdate]);

  if (!availableBuild) return null;

  function applyUpdate() {
    const url = new URL(window.location.href);
    url.searchParams.set('app_update', availableBuild);
    window.location.replace(url.toString());
  }

  return <aside className="app-update-notice" role="status" aria-live="polite" dir="rtl">
    <div className="app-update-copy">
      <strong>يتوفر تحديث جديد لتطبيق الحسن</strong>
      <span>تم نشر إصدار أحدث. اضغط تحديث الآن لفتح أحدث نسخة.</span>
    </div>
    <div className="app-update-actions">
      <button type="button" className="app-update-now" onClick={applyUpdate}>تحديث الآن</button>
    </div>
  </aside>;
}
