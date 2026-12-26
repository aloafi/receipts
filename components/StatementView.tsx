'use client';
import { useEffect, useMemo, useState } from 'react';
import { dateText, group, money, MONTHS, receiptsWord, round, type Counted } from '@/lib/stats';
import type { Item, OpenStatement } from '@/lib/types';
import { Dialog, I, Riyal, Row } from './ui';

export const monthName = (k: string) => `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
export const when = (t: string) => dateText(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(t)));

const ERR: Record<string, string> = { name: 'اكتب اسمك', reply: 'اكتب ملاحظتك عشان يعرف وش يعدّل', decided: 'انسجّل الرد على هذا الكشف من قبل. حدّث الصفحة', closed: 'هذا الكشف توقف أو له نسخة أحدث' };

export default function StatementView({ token, first }: { token: string; first: OpenStatement }) {
  const [d, setD] = useState(first), [ask, setAsk] = useState<'ok' | 'back' | null>(null), [name, setName] = useState(''), [reply, setReply] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [file, setFile] = useState<Item | null>(null);
  const list = d.items as Counted[], call = (b: object) => fetch(`/api/s/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const by = useMemo(() => { const v = group(list, (i) => i.vendor || 'بدون جهة'), c = group(list, (i) => i.category); return v.length > 1 ? v : c.length > 1 ? c : []; }, [list]);
  const ok = list.filter((i) => i.verified).length, diff = d.prev_total ? d.total - d.prev_total : null;
  // نسجّل إن المدير فتحه فعلاً. معاينة الروابط في واتساب ما تشغّل هذا
  useEffect(() => { const t = setTimeout(() => call({ action: 'seen' }).catch(() => {}), 1500); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (yes: boolean) => {
    if (name.trim().length < 2) return setErr(ERR.name);
    if (!yes && reply.trim().length < 2) return setErr(ERR.reply);
    setBusy(true); setErr('');
    try {
      const r = await (await call({ action: 'decide', ok: yes, name, reply })).json();
      if (r.error) setErr(ERR[r.error] ?? 'ما انسجّل الرد، جرّب مرة ثانية'); else { setD(r); setAsk(null); scrollTo({ top: 0, behavior: 'smooth' }); }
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
        {d.note && <p className="quote"><b>ملاحظة المرسل:</b> {d.note}</p>}
        {d.brief.length > 0 && <section><h2>الخلاصة</h2><ul className="points">{d.brief.map((x) => <li key={x}>{x}</li>)}</ul></section>}
        {by.length > 0 && <section><h2>وين راح الصرف</h2><ul className="lines">{by.slice(0, 10).map((g) => <li key={g.name}><div><span>{g.name}</span><i /><bdi>{round(g.total)}</bdi><small><bdi>{Math.round((g.total / d.total) * 100)}%</bdi></small></div></li>)}</ul></section>}
        <section><h2>الفواتير</h2>{ok > 0 && <p className="trust"><I.seal width={18} height={18} />{ok === list.length ? 'كل المبالغ مطابقة للملفات الأصلية' : `${ok} من ${list.length} مطابقة للملفات الأصلية`}</p>}
          <ul className="rows">{list.map((i) => <Row key={i.id} i={i} onItem={d.show_files && i.file_id ? setFile : undefined} />)}</ul>
          <p className="grand"><span>المجموع</span><Riyal n={d.total} exact /></p></section>
        <p className="made">أُرسل {when(d.sent_at)}. هذي نسخة ثابتة ما تتغير بعد الإرسال.</p>
      </article>
      {d.status === 'sent' ? <div className="decide-bar"><button className="btn main" onClick={() => { setErr(''); setAsk('ok'); }}><I.ok />اعتماد الكشف</button><button className="btn quiet" onClick={() => { setErr(''); setAsk('back'); }}>إرجاع بملاحظة</button></div>
        : <div className="after"><button className="btn quiet" onClick={() => window.print()}><I.print />حفظ PDF</button></div>}
      {ask && <Dialog title={ask === 'ok' ? `اعتماد كشف ${monthName(d.month)}` : 'إرجاع الكشف'} onClose={() => setAsk(null)}>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); send(ask === 'ok'); }}>
          <p className="lead">{ask === 'ok' ? `${receiptsWord(d.count)} بمجموع ${money(d.total)} ريال.` : 'ترجع الملاحظة للشخص اللي أرسل الكشف، ويعدّل ويرسل نسخة جديدة.'}</p>
          <label className="field"><span>اسمك</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} autoFocus /></label>
          <label className="field"><span>{ask === 'ok' ? 'ملاحظة (اختيارية)' : 'وش المطلوب تعديله؟'}</span><textarea className="msg" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={500} /></label>
          {err && <p className="hint bad" role="alert">{err}</p>}
          <button className="btn main wide" disabled={busy}>{ask === 'ok' ? 'اعتماد' : 'إرجاع الكشف'}</button>
        </form>
      </Dialog>}
      {file && <Original item={file} url={`/api/s/${token}/file/${file.file_id}`} onClose={() => setFile(null)} />}
    </main>
  );
}

function Original({ item, url, onClose }: { item: Item; url: string; onClose: () => void }) {
  const [img, setImg] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let off = false, u = '';
    (async () => { try { const r = await fetch(url); if (!r.ok) throw new Error(); const b = await r.blob(); u = b.type === 'application/pdf' ? await (await import('@/lib/verify')).drawPdf(await b.arrayBuffer(), 1100) : URL.createObjectURL(b); if (!off) setImg(u); } catch { if (!off) setImg(null); } })();
    return () => { off = true; if (u.startsWith('blob:')) URL.revokeObjectURL(u); };
  }, [url]);
  return <Dialog title={item.title} onClose={onClose}><p className="lead">{dateText(item.spent_on!)}، {money(item.amount!)} ريال</p>{img === undefined ? <p className="none">نجيب الفاتورة...</p> : img ? <img className="original" src={img} alt={`أصل ${item.title}`} /> : <p className="none">ما قدرنا نعرضها هنا.</p>}<a className="btn quiet wide" href={url} target="_blank" rel="noreferrer">افتح الملف الأصلي</a></Dialog>;
}
