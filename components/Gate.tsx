'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const ERR: Record<string, string> = {
  bad_password: 'كلمة المرور غلط', locked: 'محاولات كثيرة. انتظر 10 دقايق وجرّب', bad_code: 'رابط التفعيل غير صحيح أو مستخدم من قبل', short: 'لازم 8 خانات أو أكثر', not_ready: 'الموقع ما تفعّل للحين',
};

export default function Gate({ onIn }: { onIn: () => void }) {
  const [mode, setMode] = useState<'wait' | 'login' | 'setup' | 'closed'>('wait');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = /^#setup=(.+)$/.exec(location.hash)?.[1] ?? '';
    setCode(c);
    api<{ ready: boolean }>('auth').then((r) => setMode(c ? 'setup' : r.ready ? 'login' : 'closed')).catch(() => setMode('login'));
  }, []);
  const go = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (mode === 'setup' && password.length < 8) return setErr(ERR.short);
    if (mode === 'setup' && password !== again) return setErr('الكلمتين مو متطابقتين');
    setBusy(true); setErr('');
    try {
      const r = await api<{ error?: string }>('auth', 'POST', { action: mode, password, code });
      if (r.error) setErr(ERR[r.error] ?? 'صار خطأ، جرّب مرة ثانية');
      else { history.replaceState(null, '', '/'); return onIn(); }
    } catch { setErr('ما وصلنا للخادم، جرّب مرة ثانية'); }
    setBusy(false);
  };
  return (
    <main className="gate">
      <form className="paper gate-paper" onSubmit={go}>
        <h1>الفواتير</h1>
        {mode === 'closed' ? <p>افتح الموقع من رابط التفعيل اللي وصلك عشان تحط كلمة المرور أول مرة.</p> : mode !== 'wait' && <>
          <p>{mode === 'setup' ? 'اختر كلمة مرور لموقعك. أنت الوحيد اللي تدخل فيها.' : 'ادخل بكلمة المرور.'}</p>
          <input type="text" name="username" autoComplete="username" defaultValue="receipts" hidden readOnly />
          <label className="field"><span>كلمة المرور</span><input type="password" autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {mode === 'setup' && <label className="field"><span>اكتبها مرة ثانية</span><input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>}
          {err && <p className="hint bad" role="alert">{err}</p>}
          <button className="btn main wide" disabled={busy || !password}>{mode === 'setup' ? 'ابدأ' : 'دخول'}</button>
        </>}
      </form>
    </main>
  );
}
