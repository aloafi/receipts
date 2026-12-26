'use client';
import { useEffect, useMemo, useState } from 'react';
import { dateText, group, money, MONTHS, notesWord, receiptsWord, round, type Counted } from '@/lib/stats';
import type { Followup, Item, OpenStatement } from '@/lib/types';
import { Dialog, I, Riyal, Row } from './ui';

export const monthName = (k: string) => `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
export const when = (t: string) => dateText(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(t)));

const ERR: Record<string, string> = { name: 'اكتب اسمك', reply: 'اكتب ملاحظتك عشان يعرف وش يعدّل', decided: 'انسجّل الرد على هذا الكشف من قبل. حدّث الصفحة', closed: 'هذا الكشف توقف أو له نسخة أحدث' };

export default function StatementView({ token, first }: { token: string; first: OpenStatement }) {
  const [d, setD] = useState(first), [ask, setAsk] = useState<'ok' | 'back' | null>(null), [name, setName] = useState(''), [reply, setReply] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [file, setFile] = useState<Item | null>(null);
  const list = d.items as Counted[], call = (b: object) => fetch(`/api/s/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const by = useMemo(() => { const v = group(list, (i) => i.vendor || 'بدون جهة'), c = group(list, (i) => i.category); const p = group(list, (i) => i.project || 'بدون مشروع'); return p.length > 1 ? p : v.length > 1 ? v : c.length > 1 ? c : []; }, [list]);
  const ok = list.filter((i) => i.verified).length, diff = d.prev_total ? d.total - d.prev_total : null;
  // نسجّل إن المدير فتحه فعلاً. معاينة الروابط في واتساب ما تشغّل هذا
  useEffect(() => { const t = setTimeout(() => call({ action: 'seen' }).catch(() => {}), 1500); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // الملاحظات تنحفظ في جهاز المدير لين يرسلها، لو طلع ورجع ما تضيع
  const [marks, setMarks] = useState<Record<string, string>>(first.marks), draft = `rcpt-marks-${token}`, open = d.status === 'sent', n = Object.keys(marks).length;
  useEffect(() => { if (first.status !== 'sent') return; try { const m = JSON.parse(localStorage.getItem(draft) ?? '{}'); if (m && typeof m === 'object') setMarks(m); } catch {} }, [draft, first.status]);
  const mark = (id: string, t: string) => { const m = { ...marks }; if (t.trim()) m[id] = t.trim(); else delete m[id]; setMarks(m); setFile(null); try { localStorage.setItem(draft, JSON.stringify(m)); } catch {} };

  const send = async (yes: boolean) => {
    if (name.trim().length < 2) return setErr(ERR.name);
    if (!yes && !n && reply.trim().length < 2) return setErr(ERR.reply);
    setBusy(true); setErr('');
    try {
      const r = await (await call({ action: 'decide', ok: yes, name, reply, marks })).json();
      if (r.error) setErr(ERR[r.error] ?? 'ما انسجّل الرد، جرّب مرة ثانية'); else { setD(r); setMarks(r.marks); setAsk(null); try { localStorage.removeItem(draft); } catch {} scrollTo({ top: 0, behavior: 'smooth' }); }
    } catch { setErr('ما فيه اتصال، جرّب مرة ثانية'); }
    setBusy(false);
  };
  return (
    <main className="page stmt">
      <article className="paper sheet-paper">
        <header><div><p>{d.company || 'كشف مصاريف'}</p><h1>كشف {monthName(d.month)}</h1></div>
          {d.status !== 'sent' && <div className={`stamp ${d.status}`} role="status"><b>{d.status === 'approved' ? 'معتمد' : 'مرجّع'}</b><span>{d.reply_name}</span><span>{d.decided_at && when(d.decided_at)}</span></div>}</header>
        {d.status !== 'sent' && d.reply && <p className="quote"><b>{d.reply_name}:</b> {d.reply}</p>}
        <p className="big"><Riyal n={d.total} exact /></p>
        <dl className="facts">
          <div><dt>عدد الفواتير</dt><dd>{d.count}</dd></div>
          <div><dt>متوسط الفاتورة</dt><dd><Riyal n={d.total / d.count} /></dd></div>
          {diff !== null && <div><dt>مقارنة بالشهر اللي قبله</dt><dd>{Math.abs(diff) < 1 ? 'نفسه' : <>{diff > 0 ? 'أكثر' : 'أقل'} بـ <Riyal n={Math.abs(diff)} /></>}</dd></div>}
          {d.budget && <div><dt>الميزانية <bdi>{money(d.budget)}</bdi></dt><dd>{d.total > d.budget ? <>تجاوزت بـ <Riyal n={d.total - d.budget} /></> : <>باقي <Riyal n={d.budget - d.total} /></>}</dd></div>}
        </dl>
        {d.followup && <Changes f={d.followup} total={d.total} />}
        {d.note && <p className="quote"><b>ملاحظة المرسل:</b> {d.note}</p>}
        {d.brief.length > 0 && <section><h2>الخلاصة</h2><ul className="points">{d.brief.map((x) => <li key={x}>{x}</li>)}</ul></section>}
        {by.length > 0 && <section><h2>وين راح الصرف</h2><ul className="lines">{by.slice(0, 10).map((g) => <li key={g.name}><div><span>{g.name}</span><i /><bdi>{round(g.total)}</bdi><small><bdi>{Math.round((g.total / d.total) * 100)}%</bdi></small></div></li>)}</ul></section>}
        <section><h2>الفواتير</h2>{ok > 0 && <p className="trust"><I.seal width={18} height={18} />{ok === list.length ? 'كل المبالغ مطابقة للملفات الأصلية' : `${ok} من ${list.length} مطابقة للملفات الأصلية`}</p>}
          {open && <p className="lead">عندك سؤال عن فاتورة؟ اضغطها واكتب ملاحظتك.</p>}
          <ul className="rows">{list.map((i) => <Row key={i.id} i={i} flag={marks[i.id] ?? null} onItem={open || (d.show_files && i.file_id) ? setFile : undefined} />)}</ul>
          <p className="grand"><span>المجموع</span><Riyal n={d.total} exact /></p></section>
        <p className="made">أُرسل {when(d.sent_at)}. هذي نسخة ثابتة ما تتغير بعد الإرسال.</p>
      </article>
      {d.status === 'sent' ? <div className="decide-bar"><button className={`btn ${n ? 'quiet' : 'main'}`} onClick={() => { setErr(''); setAsk('ok'); }}><I.ok />اعتماد الكشف</button><button className={`btn ${n ? 'main' : 'quiet'}`} onClick={() => { setErr(''); setAsk('back'); }}>{n ? `إرجاع مع ${notesWord(n)}` : 'إرجاع بملاحظة'}</button></div>
        : <div className="after"><button className="btn quiet" onClick={() => window.print()}><I.print />حفظ PDF</button></div>}
      {ask && <Dialog title={ask === 'ok' ? `اعتماد كشف ${monthName(d.month)}` : 'إرجاع الكشف'} onClose={() => setAsk(null)}>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); send(ask === 'ok'); }}>
          <p className="lead">{ask === 'ok' ? `${receiptsWord(d.count)} بمجموع ${money(d.total)} ريال.` : 'ترجع الملاحظة للشخص اللي أرسل الكشف، ويعدّل ويرسل نسخة جديدة.'}</p>
          {n > 0 && <div className="attached"><b>{ask === 'ok' ? 'توصل مع الاعتماد' : 'توصل مع الإرجاع'} {notesWord(n)}:</b><ul>{list.filter((i) => marks[i.id]).map((i) => <li key={i.id}>{i.title}، {money(i.amount)} ريال: {marks[i.id]}</li>)}</ul></div>}
          <label className="field"><span>اسمك</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} autoFocus /></label>
          <label className="field"><span>{ask === 'ok' ? 'ملاحظة (اختيارية)' : n ? 'ملاحظة عامة (اختيارية)' : 'وش المطلوب تعديله؟'}</span><textarea className="msg" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={500} /></label>
          {err && <p className="hint bad" role="alert">{err}</p>}
          <button className="btn main wide" disabled={busy}>{ask === 'ok' ? 'اعتماد' : 'إرجاع الكشف'}</button>
        </form>
      </Dialog>}
      {file && <One key={file.id} item={file} url={d.show_files && file.file_id ? `/api/s/${token}/file/${file.file_id}` : null} text={marks[file.id] ?? ''} save={open ? (t) => mark(file.id, t) : undefined} onClose={() => setFile(null)} />}
    </main>
  );
}

/** المدير رجّع نسخة: هنا يشوف الرد على كل ملاحظة، والمبلغ قبل وبعد */
function Changes({ f, total }: { f: Followup; total: number }) {
  const what = (r: Followup['rows'][number]) => r.now === null ? `انشالت من الكشف (${money(r.was!)} ريال)` : r.was === null ? `انضافت: ${money(r.now)} ريال`
    : [r.was !== r.now && `المبلغ من ${money(r.was)} إلى ${money(r.now)} ريال`, r.was_on !== r.now_on && `التاريخ من ${dateText(r.was_on!)} إلى ${dateText(r.now_on!)}`].filter(Boolean).join('، و') || 'ما تغيّرت';
  const li = (r: Followup['rows'][number]) => <li key={r.id}><b>{r.title}</b><span>{what(r)}</span>{r.mark && <p>{f.reply_name}: {r.mark}</p>}{r.answer && <p className="answer">الرد: {r.answer}</p>}</li>;
  const main = f.rows.filter((r) => r.mark), rest = f.rows.filter((r) => !r.mark);
  return <section className="followup"><h2>وش تغيّر عن النسخة اللي رجعتها</h2>
    <p>{f.total === total ? `المجموع نفسه، ${money(total)} ريال.` : `المجموع كان ${money(f.total)} ريال وصار ${money(total)}.`}</p>
    {f.reply && <p className="quote"><b>{f.reply_name}:</b> {f.reply}</p>}
    {!f.rows.length && <p>ما تغيّرت أي فاتورة.</p>}
    {main.length > 0 && <ul>{main.map(li)}</ul>}
    {rest.length > 0 && (rest.length <= 4 ? <ul>{rest.map(li)}</ul> : <details><summary>{receiptsWord(rest.length)} غيرها تغيّرت</summary><ul>{rest.map(li)}</ul></details>)}
  </section>;
}

function One({ item, url, text, save, onClose }: { item: Item; url: string | null; text: string; save?: (t: string) => void; onClose: () => void }) {
  const [t, setT] = useState(text);
  return <Dialog title={item.title} onClose={onClose}><p className="lead">{[item.vendor, dateText(item.spent_on!), `${money(item.amount!)} ريال`].filter(Boolean).join('، ')}</p>
    {save ? <form className="stack" onSubmit={(e) => { e.preventDefault(); save(t); }}><label className="field"><span>ملاحظتك على هذي الفاتورة</span><textarea className="msg" rows={2} value={t} onChange={(e) => setT(e.target.value)} maxLength={300} placeholder="مثلاً: وش كان المشوار هذا؟" /></label><button className="btn main wide" disabled={t.trim() === text}>{text && !t.trim() ? 'شيل الملاحظة' : 'حفظ الملاحظة'}</button></form> : text && <p className="quote">{text}</p>}
    {url && <Original url={url} title={item.title} />}</Dialog>;
}

function Original({ url, title }: { url: string; title: string }) {
  const [img, setImg] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let off = false, u = '';
    (async () => { try { const r = await fetch(url); if (!r.ok) throw new Error(); const b = await r.blob(); u = b.type === 'application/pdf' ? await (await import('@/lib/verify')).drawPdf(await b.arrayBuffer(), 1100) : URL.createObjectURL(b); if (!off) setImg(u); } catch { if (!off) setImg(null); } })();
    return () => { off = true; if (u.startsWith('blob:')) URL.revokeObjectURL(u); };
  }, [url]);
  return <>{img === undefined ? <p className="none">نجيب الفاتورة...</p> : img ? <img className="original" src={img} alt={`أصل ${title}`} /> : <p className="none">ما قدرنا نعرضها هنا.</p>}<a className="btn quiet wide" href={url} target="_blank" rel="noreferrer">افتح الملف الأصلي</a></>;
}
