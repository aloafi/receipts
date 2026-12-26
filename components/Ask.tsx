'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { answer, type Question } from '@/lib/insights';
import { receiptsWord, round } from '@/lib/stats';
import type { Item } from '@/lib/types';
import { I, Riyal, Row } from './ui';

export default function Ask({ items, onItem }: { items: Item[]; onItem: (i: Item) => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);
  const [got, setGot] = useState<Question | null>(null);
  const tries = ['كم صرفنا الشهر الماضي؟', 'أي شهر كان الأعلى؟', 'كم فاتورة فوق 50 ريال؟', 'كم صرفنا في نهاية الأسبوع؟'];

  const go = async (text: string) => {
    if (!text.trim() || busy) return;
    setQ(text); setBusy(true); setErr(''); setGot(null); setOpen(false);
    try {
      const r = await api<{ question?: Question; error?: string }>('ask', 'POST', { q: text });
      if (!r.question || r.question.metric === 'unknown') setErr(r.error ?? 'هذا السؤال ما نقدر نجاوبه من الفواتير. جرّب تسأل عن مبلغ أو عدد أو فترة أو جهة.');
      else setGot(r.question);
    } catch { setErr('انقطع الاتصال، جرّب مرة ثانية'); }
    setBusy(false);
  };
  const a = got && answer(got, items), max = a ? Math.max(...a.parts.map((p) => p.value), 1) : 1;
  return (
    <section className="ask">
      <form onSubmit={(e) => { e.preventDefault(); go(q); }}>
        <I.chat /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسأل عن الصرف" aria-label="اسأل عن الصرف" maxLength={300} enterKeyHint="search" />
        <button className="btn main" disabled={busy || !q.trim()}>{busy ? 'لحظة...' : 'اسأل'}</button>
      </form>
      {!got && !err && !busy && <div className="tries">{tries.map((t) => <button key={t} onClick={() => go(t)}>{t}</button>)}</div>}
      {err && <p className="hint bad" role="alert">{err}</p>}
      {a && (
        <div className="paper reply" aria-live="polite">
          <header><p>{a.label}<small>{a.scope}</small></p><button className="icon" aria-label="إغلاق الجواب" onClick={() => { setGot(null); setQ(''); }}><I.x /></button></header>
          {a.count === 0 ? <p className="none">ما فيه فواتير تطابق هذا السؤال.</p> : <>
            {!(a.parts.length > 1 && got!.metric !== 'total' && got!.metric !== 'count') && <p className="big">{a.money ? <Riyal n={a.value} exact /> : receiptsWord(a.value)}</p>}
            {a.parts.length > 0 && <ol className="ranks">{a.parts.slice(0, 12).map((p) => (
              <li key={p.key}><div><span className="who">{p.name}</span><span className="sum">{a.money ? <Riyal n={p.value} /> : receiptsWord(p.value)}</span><span className="bar"><i style={{ width: `${Math.max(0.5, (p.value / max) * 100)}%` }} /></span></div></li>
            ))}</ol>}
            <p className="from">محسوب من {receiptsWord(a.count)}{a.money && got!.metric !== 'total' ? `، مجموعها ${round(a.total)} ريال` : ''}. <button className="link" onClick={() => setOpen(!open)}>{open ? 'إخفاء الفواتير' : 'شوف الفواتير'}</button></p>
            {open && <ul className="rows">{a.list.slice(0, 50).map((i) => <Row key={i.id} i={i} onItem={onItem} />)}</ul>}
          </>}
        </div>
      )}
    </section>
  );
}
