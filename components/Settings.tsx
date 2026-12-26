'use client';
import { useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import type { Account } from '@/lib/types';
import { I } from './ui';

const NAMES: Record<string, string> = { gemini: 'Google Gemini', openai: 'OpenAI', anthropic: 'Claude', openrouter: 'OpenRouter', gateway: 'Vercel AI Gateway' };

export default function Settings({ a, set, onAi, onLogout }: { a: Account; set: (p: Partial<Account>) => void; onAi: () => void; onLogout: () => void }) {
  const [key, setKey] = useState('');
  const [edit, setEdit] = useState(!a.ai);
  const [name, setName] = useState(a.company);
  const [pw, setPw] = useState({ old: '', password: '' });
  const [msg, setMsg] = useState<Record<string, { ok: boolean; t: string }>>({});
  const [busy, setBusy] = useState('');
  const say = (k: string, ok: boolean, t: string) => setMsg((m) => ({ ...m, [k]: { ok, t } }));
  const run = (k: string, fn: () => Promise<void>) => async (e?: { preventDefault(): void }) => {
    e?.preventDefault(); setBusy(k); setMsg((m) => ({ ...m, [k]: { ok: true, t: '' } }));
    try { await fn(); } catch { say(k, false, 'ما وصلنا للخادم، جرّب مرة ثانية'); }
    setBusy('');
  };
  const Msg = ({ k }: { k: string }): ReactNode => msg[k]?.t ? <p className={`hint ${msg[k].ok ? 'good' : 'bad'}`} role="status">{msg[k].t}</p> : null;
  const link = a.share ? `${location.origin}/m/${a.share}` : '';

  const saveKey = run('ai', async () => {
    const r = await api<{ error?: string; provider?: string; model?: string }>('settings', 'POST', { action: 'ai', key });
    if (r.error) return say('ai', false, r.error);
    set({ ai: true, provider: r.provider!, model: r.model! });
    setKey(''); setEdit(false); say('ai', true, 'المفتاح شغّال وجاهز يقرأ فواتيرك'); onAi();
  });

  return (
    <div className="settings">
      <section id="ai" className="paper">
        <h2>مفتاح الذكاء الاصطناعي</h2>
        {a.ai && !edit ? (
          <div className="state"><I.ok /><p>متصل مع <bdi>{NAMES[a.provider ?? ''] ?? a.provider}</bdi><small><bdi>{a.model}</bdi></small></p><button className="btn quiet" onClick={() => setEdit(true)}>تغيير المفتاح</button></div>
        ) : (
          <form onSubmit={saveKey}>
            <p>الصق المفتاح هنا ونتأكد إنه شغّال على طول. يشتغل مع Gemini و OpenAI و Claude و OpenRouter.</p>
            <label className="field"><span>المفتاح</span><input type="password" dir="ltr" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} data-testid="key" /></label>
            <div className="pair"><button className="btn main" disabled={!key.trim() || busy === 'ai'}>{busy === 'ai' ? 'نجرّب المفتاح...' : 'احفظ وجرّب'}</button>{a.ai && <button type="button" className="btn quiet" onClick={() => { setEdit(false); setKey(''); }}>إلغاء</button>}</div>
            <small>ينحفظ مشفّر في قاعدة بياناتك وما يظهر مرة ثانية.</small>
          </form>
        )}
        <Msg k="ai" />
      </section>

      <section className="paper">
        <h2>رابط المدير</h2>
        <p>يشوف الملخص والأرقام فقط. ما يقدر يعدّل ولا يفتح صور الفواتير.</p>
        {a.share ? <>
          <input className="copy" readOnly dir="ltr" value={link} onFocus={(e) => e.target.select()} aria-label="رابط المدير" />
          <div className="pair">
            <button className="btn main" onClick={async () => {
              if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: 'ملخص الصرف', url: link }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
              try { await navigator.clipboard.writeText(link); say('share', true, 'انتسخ الرابط'); } catch { say('share', false, 'انسخه من الخانة فوق'); }
            }}><I.share />أرسل الرابط</button>
            <button className="btn quiet" disabled={busy === 'share'} onClick={run('share', async () => { await api('settings', 'POST', { action: 'share', on: false }); set({ share: null }); say('share', true, 'انقفل الرابط القديم'); })}>أوقف الرابط</button>
          </div>
        </> : <button className="btn main" disabled={busy === 'share'} onClick={run('share', async () => { set({ share: (await api<{ share: string }>('settings', 'POST', { action: 'share', on: true })).share }); })}>سوّ رابط</button>}
        <Msg k="share" />
      </section>

      <section className="paper">
        <h2>اسم الشركة</h2>
        <form className="inline" onSubmit={run('name', async () => { await api('settings', 'POST', { action: 'company', name }); set({ company: name.trim() }); say('name', true, 'انحفظ'); })}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="اسم الشركة" placeholder="يظهر فوق الملخص" /><button className="btn quiet" disabled={busy === 'name'}>حفظ</button>
        </form>
        <Msg k="name" />
      </section>

      <section className="paper">
        <h2>كلمة المرور</h2>
        <form onSubmit={run('pw', async () => {
          const r = await api<{ error?: string }>('auth', 'POST', { action: 'password', ...pw });
          if (r.error) return say('pw', false, r.error === 'short' ? 'الجديدة لازم 8 خانات أو أكثر' : 'كلمة المرور الحالية غلط');
          setPw({ old: '', password: '' }); say('pw', true, 'تغيّرت كلمة المرور');
        })}>
          <div className="two">
            <label className="field"><span>الحالية</span><input type="password" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} /></label>
            <label className="field"><span>الجديدة</span><input type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></label>
          </div>
          <button className="btn quiet" disabled={!pw.old || !pw.password || busy === 'pw'}>غيّرها</button>
        </form>
        <Msg k="pw" />
      </section>
      <button className="link out" onClick={onLogout}>تسجيل خروج</button>
    </div>
  );
}
