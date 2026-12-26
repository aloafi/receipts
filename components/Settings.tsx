'use client';
import { useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { dateText } from '@/lib/stats';
import type { Account } from '@/lib/types';
import { I } from './ui';

const NAMES: Record<string, string> = { gemini: 'Google Gemini', openai: 'OpenAI', anthropic: 'Claude', openrouter: 'OpenRouter', gateway: 'Vercel AI Gateway' };

const VERCEL = 'https://vercel.com/draloafi-7579s-projects/receipts/settings/environment-variables';

export default function Settings({ a, set, onAi, onLogout, onTrash, onLog, backup, count }: { backup: (step: (n: number) => void) => Promise<{ files: number; missing: number }>; count: number; a: Account; set: (p: Partial<Account>) => void; onAi: () => void; onLogout: () => void; onTrash: () => void; onLog: () => void }) {
  const [name, setName] = useState(a.company);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? '');
  const [budget, setBudget] = useState(a.budget ? String(a.budget) : '');
  const [pw, setPw] = useState({ old: '', password: '' });
  const [pct, setPct] = useState<number | null>(null);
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

  const test = run('ai', async () => {
    const r = await api<{ error?: string; provider?: string; model?: string }>('settings', 'POST', { action: 'ai_test' });
    if (r.error) return say('ai', false, r.error);
    set({ ai: true, provider: r.provider!, model: r.model! });
    say('ai', true, 'المفتاح شغّال وجاهز يقرأ فواتيرك'); onAi();
  });

  return (
    <div className="settings">
      <section className="paper">
        <h2>الميزانية الشهرية</h2>
        <p>تظهر في الملخص مع الباقي منها، وننبهك إذا الصرف ماشي يتجاوزها.</p>
        <form className="inline" onSubmit={run('budget', async () => {
          const n = Number(budget.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,٬\s]/g, '') || 0);
          if (!Number.isFinite(n) || n < 0) return say('budget', false, 'اكتب المبلغ بالأرقام');
          await api('settings', 'POST', { action: 'budget', budget: n }); set({ budget: n || null }); say('budget', true, n ? 'انحفظت الميزانية' : 'انشالت الميزانية');
        })}>
          <input inputMode="decimal" dir="ltr" value={budget} onChange={(e) => setBudget(e.target.value)} aria-label="الميزانية الشهرية بالريال" placeholder="1500" /><button className="btn quiet" disabled={busy === 'budget'}>حفظ</button>
        </form>
        <Msg k="budget" />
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
        <h2>نسخة احتياطية</h2>
        <p>ملف واحد فيه كل أصول فواتيرك وجدول Excel والبيانات كاملة. احفظه في جهازك أو سحابتك مرة كل شهر.{a.prefs?.saved ? ` آخر نسخة ${dateText(a.prefs.saved)}.` : ''}</p>
        <button className="btn quiet" disabled={pct !== null || !count} onClick={run('zip', async () => { setPct(0); try { const r = await backup(setPct); say('zip', !r.missing, r.missing ? `انحفظت النسخة، و${r.missing} ملف ما قدرنا نجيبها. جرّب مرة ثانية` : `انحفظت النسخة وفيها ${r.files} ملف`); } finally { setPct(null); } })}><I.zip />{pct === null ? 'نزّل النسخة' : `نجهزها ${pct}%`}</button>
        {pct !== null && <progress max={100} value={pct} aria-label="تجهيز النسخة" />}
        <Msg k="zip" />
      </section>

      <section className="paper">
        <h2>السجل والمحذوفات</h2>
        <ul className="options"><li><button className="option" onClick={onTrash}><I.bin /><span>سلة المحذوفات<small>ترجّع اللي انحذف خلال 30 يوم</small></span><I.more /></button></li><li><button className="option" onClick={onLog}><I.note /><span>سجل التغييرات<small>كل تعديل وحذف وكشف، ومتى صار</small></span><I.more /></button></li></ul>
      </section>

      <section className="paper">
        <h2>المظهر</h2>
        <div className="seg theme" role="group" aria-label="المظهر">{([['', 'حسب الجوال'], ['light', 'فاتح'], ['dark', 'داكن']] as const).map(([k, n]) => <button key={k} aria-pressed={theme === k} onClick={() => {
          setTheme(k);
          if (k) document.documentElement.dataset.theme = k; else delete document.documentElement.dataset.theme;
          try { if (k) localStorage.setItem('theme', k); else localStorage.removeItem('theme'); } catch { /* التخزين مقفل: يبقى لهذي الزيارة */ }
        }}>{n}</button>)}</div>
      </section>

      <section className="paper">
        <h2>كلمة المرور</h2>
        <p>تغييرها يطلّع كل الأجهزة الثانية من الموقع.</p>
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
      <section id="ai" className="paper">
        <h2>مفتاح الذكاء الاصطناعي</h2>
        {a.ai ? (
          <div className="state"><I.ok /><p>المفتاح واصل من Vercel<small><bdi>{NAMES[a.provider ?? ''] ?? a.provider}</bdi></small></p><button className="btn quiet" disabled={busy === 'ai'} onClick={test}>{busy === 'ai' ? 'نجرّبه...' : 'جرّب المفتاح'}</button></div>
        ) : <>
          <ol className="steps">
            <li>افتح إعدادات Vercel من الزر تحت.</li>
            <li>في خانة Key اكتب <bdi>AI_API_KEY</bdi> وفي Value الصق مفتاحك، ثم Save.</li>
            <li>اضغط Redeploy عشان يوصل المفتاح للموقع.</li>
          </ol>
          <div className="pair"><a className="btn main" href={VERCEL} target="_blank" rel="noreferrer">افتح Vercel</a><button className="btn quiet" disabled={busy === 'ai'} onClick={test}>تأكد إنه وصل</button></div>
        </>}
        <Msg k="ai" />
      </section>
      <button className="link out" onClick={onLogout}>تسجيل خروج</button>
    </div>
  );
}
