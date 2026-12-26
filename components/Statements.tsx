'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { counted, group, money, notesWord, receiptsWord } from '@/lib/stats';
import type { Gap } from '@/lib/gaps';
import type { Item, Statement } from '@/lib/types';
import { analyze, toMonth } from '@/lib/view';
import { daysWord } from './Gaps';
import { monthName, when } from './StatementView';
import { Dialog, I, Notice, Riyal } from './ui';

const said = (v: ReturnType<typeof analyze>) => [...(v.usual ? [`${v.verdict.text}${v.why ? `. ${v.why}` : '.'}`] : []), ...v.insights.map((i) => i.text)].slice(0, 6);
const url = (t: string) => `${location.origin}/s/${t}`;

function state(s: Statement | undefined): { text: string; tone: 'none' | 'wait' | 'ok' | 'back' } {
  if (!s) return { text: 'ما انرسل', tone: 'none' };
  if (s.status === 'approved') return { text: `اعتمده ${s.reply_name}`, tone: 'ok' };
  if (s.status === 'returned') return { text: `رجّعه ${s.reply_name}`, tone: 'back' };
  return { text: s.seen_at ? 'فتحه وما رد للحين' : 'الرابط جاهز وما انفتح للحين', tone: 'wait' };
}

/** الكشوف الشهرية: إرسال للاعتماد ومتابعة الرد */
export default function Statements({ items, statements, budget, company, today, set, review, onItem, holes, onHoles, start, started }: { start?: string | null; started: () => void; holes: Gap[]; onHoles: () => void; items: Item[]; statements: Statement[]; budget: number | null; company: string; today: string; set: (l: Statement[]) => void; review: Set<string>; onItem: (i: Item) => void }) {
  const [open, setOpen] = useState<string | null>(start ?? null), [note, setNote] = useState(''), [files, setFiles] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [again, setAgain] = useState(false);
  const months = useMemo(() => group(items.filter(counted), (i) => i.spent_on.slice(0, 7)).sort((a, b) => b.name.localeCompare(a.name)), [items]);
  useEffect(() => { if (start) started(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const live = new Map(statements.filter((s) => s.active).map((s) => [s.month, s]));
  const m = months.find((x) => x.name === open), s = open ? live.get(open) : undefined, past = statements.filter((x) => x.month === open && !x.active);
  const partial = open === today.slice(0, 7), lack = holes.filter((g) => g.day.slice(0, 7) === open).length, doubt = m ? m.items.filter((i) => review.has(i.id)).length : 0;
  // ردودك على ملاحظات المدير: تنحفظ في الجهاز لين ترسل النسخة الجديدة
  const [answers, setAnswers] = useState<Record<string, string>>({}), marks = s?.status === 'returned' ? s.marks : [], key = s ? `rcpt-answers-${s.id}` : '';
  useEffect(() => { let a = {}; try { a = JSON.parse((key && localStorage.getItem(key)) || '{}') ?? {}; } catch {} setAnswers(a); }, [key]);
  const answer = (id: string, t: string) => { const a = { ...answers, [id]: t }; setAnswers(a); try { localStorage.setItem(key, JSON.stringify(a)); } catch {} };
  const done = marks.filter((x) => answers[x.id]?.trim()).length;
  const show = (k: string) => { setOpen(k); setNote(''); setFiles(live.get(k)?.show_files ?? false); setErr(''); setMsg(''); setAgain(false); };
  const run = async (b: object) => { setBusy(true); setErr(''); setMsg(''); try { const r = await api<{ list?: Statement[]; error?: string }>('statements', 'POST', b); if (r.list) { set(r.list); setAgain(false); } else setErr('ما قدرنا نجهز الكشف'); } catch { setErr('ما وصلنا للخادم، جرّب مرة ثانية'); } setBusy(false); };
  const send = () => run({ action: 'send', month: open, note, files, answers, brief: said(analyze(items, toMonth({ preset: 'month', custom: { from: null, to: null }, category: null, vendor: null, project: null }, open!, today), today, budget)) });
  const text = s ? `${s.again ? 'نسخة معدّلة من كشف' : 'كشف'} مصاريف ${monthName(s.month)}${company ? ` لـ${company}` : ''}: ${money(s.total)} ريال من ${receiptsWord(s.count)}.\nللمراجعة والاعتماد: ${url(s.token!)}` : '';
  return (
    <section className="statements">
      <p className="lead">أرسل كشف أي شهر لمديرك برابط خاص. يراجعه ويعتمده من جواله، ويطلع لك رده هنا.</p>
      <ul className="stmts">{months.slice(0, 24).map((x) => { const c = live.get(x.name), t = state(c); return (
        <li key={x.name}><button onClick={() => show(x.name)}><span className="who">{monthName(x.name)}<small>{receiptsWord(x.count)}</small></span><span className="sum"><Riyal n={x.total} /></span><span className={`chip ${t.tone}`}>{t.text}</span>{c?.changed && <span className="chip back">تغيّر بعد الإرسال</span>}<I.more /></button></li>
      ); })}</ul>
      {m && <Dialog title={`كشف ${monthName(m.name)}`} onClose={() => setOpen(null)}>
        {s && !again ? <>
          <p className={`verdict ${state(s).tone}`}>{state(s).text}<small>{s.decided_at ? when(s.decided_at) : `تجهّز ${when(s.sent_at)}`}، {money(s.total)} ريال</small></p>
          {s.reply && <p className="quote"><b>{s.reply_name}:</b> {s.reply}</p>}
          {marks.length > 0 && <ul className="asks">{marks.map((x) => { const i = items.find((y) => y.id === x.id); return <li key={x.id}>
            <div><span className="who">{x.title}<small>{money(x.amount)} ريال{i ? i.amount !== null && i.amount !== x.amount ? `، صارت ${money(i.amount)}` : '' : '، محذوفة'}</small></span>{i && <button className="link" onClick={() => onItem(i)}>افتحها</button>}</div>
            <p className="quote">{x.text}</p>
            <input value={answers[x.id] ?? ''} onChange={(e) => answer(x.id, e.target.value)} maxLength={300} placeholder="ردك" aria-label={`ردك على ملاحظة ${x.title}`} />
          </li>; })}</ul>}
          {s.status === 'approved' && s.marks.length > 0 && <ul className="asks">{s.marks.map((x) => <li key={x.id}><div><span className="who">{x.title}<small>{money(x.amount)} ريال</small></span></div><p className="quote">{x.text}</p></li>)}</ul>}
          {s.status !== 'returned' && s.changed && <Notice tone="warn">فواتير الشهر تغيّرت بعد الإرسال. الكشف عند مديرك على حاله: {money(s.total)} ريال، والحين المجموع {money(m.total)}.</Notice>}
          {s.status !== 'returned' && <div className="pair">
            <a className="btn main" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><I.chat />أرسل بواتساب</a>
            <button className="btn quiet" onClick={async () => { try { await navigator.clipboard.writeText(url(s.token!)); setMsg('انتسخ الرابط'); } catch { setMsg('انسخه من الخانة تحت'); } }}>نسخ الرابط</button>
          </div>}
          {s.status !== 'returned' && <input className="copy" readOnly dir="ltr" value={url(s.token!)} onFocus={(e) => e.target.select()} aria-label="رابط الكشف" />}
          {msg && <p className="hint good" role="status">{msg}</p>}
          <div className="pair"><button className={`btn ${s.status === 'returned' || s.changed ? 'main' : 'quiet'}`} onClick={() => setAgain(true)}>{marks.length ? 'جهّز الرد' : 'نسخة جديدة'}</button><button className="btn quiet" disabled={busy} onClick={() => run({ action: 'stop', id: s.id })}>أوقف الرابط</button></div>
        </> : <form className="stack" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <p className="lead">{receiptsWord(m.count)} بمجموع {money(m.total)} ريال.{s ? ' الرابط القديم يتوقف، وترسل الجديد.' : ''}</p>
          {marks.length > 0 && <Notice tone={done < marks.length ? 'warn' : 'info'}>{done < marks.length ? `باقي ${notesWord(marks.length - done)} ما رديت عليها.` : `ردودك على ${notesWord(marks.length)} توصل مع الكشف، ومعها كل اللي تغيّر.`}</Notice>}
          {partial && <Notice tone="warn">الشهر ما انتهى. أي فاتورة تضيفها بعد الإرسال ما تدخل في هذا الكشف.</Notice>}
          {doubt > 0 && <Notice tone="warn">{receiptsWord(doubt)} في هذا الشهر تحتاج مراجعة منك قبل الإرسال.</Notice>}
          {lack > 0 && <Notice tone="warn" action={<button type="button" className="link" onClick={onHoles}>شوفها</button>}>{daysWord(lack)} في هذا الشهر فيها فواتير أقل من المعتاد. تأكد إنك ما نسيت شي.</Notice>}
          <label className="field"><span>ملاحظة لمديرك</span><textarea className="msg" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="اختيارية" /></label>
          <label className="check"><input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} /><span>خله يفتح أصول الفواتير<small>بدونها يشوف الأرقام والتواريخ فقط</small></span></label>
          <button className="btn main wide" disabled={busy}>{busy ? 'نجهز الكشف...' : 'جهّز الكشف'}</button>
        </form>}
        {err && <p className="hint bad" role="alert">{err}</p>}
        {past.length > 0 && <details><summary>نسخ سابقة ({past.length})</summary><ul className="past">{past.map((x) => <li key={x.id}>{when(x.sent_at)}: {money(x.total)} ريال، {x.status === 'sent' ? 'توقف بدون رد' : state(x).text}{x.reply && <small>{x.reply}</small>}</li>)}</ul></details>}
      </Dialog>}
    </section>
  );
}
