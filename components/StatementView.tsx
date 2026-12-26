'use client';
import { useEffect, useMemo, useState } from 'react';
import { dateText, daysWord, fixed2, group, money, MONTHS, notesWord, receiptsWord, round, type Counted } from '@/lib/stats';
import type { Followup, Item, OpenStatement } from '@/lib/types';
import { dayOf } from '@/lib/today';
import { Dialog, I, Riyal, VERIFIED } from './ui';

export const monthName = (k: string) => `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
export const when = (t: string) => dateText(dayOf(t));

const ERR: Record<string, string> = { name: 'اكتب اسمك', reply: 'اكتب ملاحظتك عشان يعرف وش يعدّل', decided: 'انسجّل الرد على هذا الكشف من قبل. حدّث الصفحة', closed: 'هذا الكشف توقف أو له نسخة أحدث' };

export default function StatementView({ token, first }: { token: string; first: OpenStatement }) {
  const [d, setD] = useState(first), [ask, setAsk] = useState<'ok' | 'back' | null>(null), [name, setName] = useState(''), [reply, setReply] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [file, setFile] = useState<Item | null>(null);
  const list = d.items as Counted[], call = (b: object) => fetch(`/api/s/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const by = useMemo(() => { const v = group(list, (i) => i.vendor || 'بدون جهة'), c = group(list, (i) => i.category); const p = group(list, (i) => i.project || 'بدون مشروع'); return p.length > 1 ? p : v.length > 1 ? v : c.length > 1 ? c : []; }, [list]);
  const ok = list.filter((i) => i.verified).length;
  // أول جملة في الخلاصة هي الحكم إذا كان فيه معدل نقارن معه، فتطلع فوق مع الرقم
  const isCall = /^(أعلى|أقل) من المعدل|^قريب من المعدل|الميزانية/.test(d.brief[0] ?? ''), lead = isCall ? d.brief[0].replace(/\.$/, '').split(/\. (?=السبب)/) : null, points = isCall ? d.brief.slice(1) : d.brief;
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
      <header className="s-head"><div><p>{d.company || 'كشف مصاريف'}</p><h1>كشف {monthName(d.month)}</h1><small>أُرسل {when(d.sent_at)}</small></div>
        {d.status !== 'sent' && <div className={`stamp ${d.status}`} role="status"><b>{d.status === 'approved' ? 'معتمد' : 'مرجّع'}</b><span>{d.reply_name}</span><span>{d.decided_at && when(d.decided_at)}</span></div>}</header>
      <section className="hero">
        <div className="hero-main"><p className="hero-label">{open ? 'المطلوب اعتماده' : d.status === 'approved' ? 'المبلغ المعتمد' : 'مجموع الكشف'}</p><p className="total"><Riyal n={d.total} exact /></p>
          {lead ? <><p className={`call ${/^أقل|^ضمن/.test(lead[0]) ? 'good' : /^قريب/.test(lead[0]) ? 'flat' : 'watch'}`}>{lead[0]}</p>{lead[1] && <p className="why">{lead[1]}</p>}</> : null}</div>
        <dl className="refs">
          <div><dt>الفواتير</dt><dd><bdi>{d.count}</bdi></dd></div>
          <div><dt>متوسط الفاتورة</dt><dd><Riyal n={d.total / d.count} /></dd></div>
          {d.budget ? <div><dt>{d.total > d.budget ? 'فوق الميزانية' : 'باقي من الميزانية'}</dt><dd><Riyal n={Math.abs(d.budget - d.total)} /></dd></div> : d.prev_total ? <div><dt>الشهر اللي قبله</dt><dd><Riyal n={d.prev_total} /></dd></div> : null}
        </dl>
      </section>
      {d.status !== 'sent' && d.reply && <section className="panel"><p className="quote"><b>{d.reply_name}:</b> {d.reply}</p></section>}
      {d.followup && <Changes f={d.followup} total={d.total} />}
      {(d.note || points.length > 0) && <section className="panel">{d.note && <p className="quote"><b>ملاحظة المرسل:</b> {d.note}</p>}{points.length > 0 && <><h2>الخلاصة</h2><ul className="points">{points.map((x) => <li key={x}>{x}</li>)}</ul></>}</section>}
      <section className="panel"><h2>الصرف كل يوم</h2><Days list={list} month={d.month} /></section>
      {by.length > 0 && <section className="panel"><h2>وين راح الصرف</h2><ul className="lines">{by.slice(0, 10).map((g) => <li key={g.name}><div><span>{g.name}</span><i /><bdi>{round(g.total)}</bdi><small><bdi>{Math.round((g.total / d.total) * 100)}%</bdi></small></div></li>)}</ul></section>}
      <section className="panel"><h2>الفواتير</h2>{ok > 0 && <p className="trust"><I.seal width={18} height={18} />{ok === list.length ? 'كل المبالغ مطابقة للملفات الأصلية' : `${ok} من ${list.length} مطابقة للملفات الأصلية`}</p>}
        {open && <p className="lead">عندك سؤال عن فاتورة؟ اضغطها واكتب ملاحظتك.</p>}
        <ul className="slim">{list.map((i) => <Line key={i.id} i={i} mark={marks[i.id]} go={open || (d.show_files && i.file_id) ? () => setFile(i) : undefined} />)}</ul>
        <p className="grand"><span>المجموع</span><Riyal n={d.total} exact /></p>
        <p className="made">هذي نسخة ثابتة ما تتغير بعد الإرسال.</p></section>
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

/** فاتورة في سطر واحد، عشان الشهر كله ينقرأ بنظرة */
function Line({ i, mark, go }: { i: Counted; mark?: string; go?: () => void }) {
  const body = <><time>{+i.spent_on.slice(8)} {MONTHS[+i.spent_on.slice(5, 7) - 1]}</time><span>{i.title}{i.verified && <I.seal className="seal" width={15} height={15} aria-label={VERIFIED[i.verified]} />}{[i.project, i.vendor && !i.title.includes(i.vendor) ? i.vendor : ''].filter(Boolean).length > 0 && <small>{[i.project, i.vendor && !i.title.includes(i.vendor) ? i.vendor : ''].filter(Boolean).join('، ')}</small>}</span><b><bdi>{fixed2(i.amount)}</bdi></b>{mark && <em>{mark}</em>}</>;
  return <li>{go ? <button onClick={go}>{body}</button> : <div>{body}</div>}</li>;
}

function Days({ list, month }: { list: Counted[]; month: string }) {
  const n = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate(), day = new Map(group(list, (i) => String(+i.spent_on.slice(8))).map((g) => [g.name, g])), peak = Math.max(...[...day.values()].map((g) => g.total), 1), top = [...day.values()].sort((a, b) => b.total - a.total)[0];
  return <><div className="day-bars" role="img" aria-label={`الصرف في ${day.size} يوم، والأعلى يوم ${top.name} بـ ${round(top.total)} ريال`}>{Array.from({ length: n }, (_, k) => <i key={k} style={{ height: `${((day.get(String(k + 1))?.total ?? 0) / peak) * 100}%` }} />)}</div>
    <p className="day-x"><bdi>1</bdi><span>{daysWord(day.size)} فيها صرف، والأعلى يوم {top.name}: {round(top.total)} ريال</span><bdi>{n}</bdi></p></>;
}

/** المدير رجّع نسخة: هنا يشوف الرد على كل ملاحظة، والمبلغ قبل وبعد */
function Changes({ f, total }: { f: Followup; total: number }) {
  const what = (r: Followup['rows'][number]) => r.now === null ? `انشالت من الكشف (${money(r.was!)} ريال)` : r.was === null ? `انضافت: ${money(r.now)} ريال`
    : [r.was !== r.now && `المبلغ من ${money(r.was)} إلى ${money(r.now)} ريال`, r.was_on !== r.now_on && `التاريخ من ${dateText(r.was_on!)} إلى ${dateText(r.now_on!)}`].filter(Boolean).join('، و') || 'ما تغيّرت';
  const li = (r: Followup['rows'][number]) => <li key={r.id}><b>{r.title}</b><span>{what(r)}</span>{r.mark && <p>{f.reply_name}: {r.mark}</p>}{r.answer && <p className="answer">الرد: {r.answer}</p>}</li>;
  const main = f.rows.filter((r) => r.mark), rest = f.rows.filter((r) => !r.mark);
  return <section className="panel followup"><h2>وش تغيّر عن النسخة اللي رجعتها</h2>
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
