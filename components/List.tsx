'use client';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { group, inside, MONTHS, range, receiptsWord, sum } from '@/lib/stats';
import type { Item, PendingFile } from '@/lib/types';
import { matches, Periods, Row, type Filter } from './Dashboard';
import { I, Riyal } from './ui';

export default function List({ items, files, dups, today, f, set, onItem, onManual, onRetry, onFileGone, ai }: {
  items: Item[]; files: PendingFile[]; dups: Set<string>; today: string; f: Filter; set: (f: Filter) => void;
  onItem: (i: Item) => void; onManual: (file: PendingFile) => void; onRetry: (l: PendingFile[]) => void; onFileGone: (id: string) => void; ai: boolean;
}) {
  const [q, setQ] = useState('');
  const [many, setMany] = useState(200);
  const review = items.filter((i) => i.review || dups.has(i.id) || i.amount === null || !i.spent_on);
  const months = useMemo(() => {
    const r = range(f.preset, today, f.custom), t = q.trim().toLowerCase();
    const l = items.filter((i) => i.spent_on && inside(i, r) && matches(i, f)
      && (!t || [i.title, i.vendor, i.category, i.note, i.receipt_no, String(i.amount ?? '')].some((x) => x?.toLowerCase().includes(t))));
    return group(l.map((i) => ({ i, amount: i.amount ?? 0 })), (x) => x.i.spent_on!.slice(0, 7)).sort((a, b) => b.name.localeCompare(a.name));
  }, [items, f, q, today]);
  let left = many;
  const shown = months.reduce((a, m) => a + m.count, 0);

  return (
    <div className="list">
      {(review.length > 0 || files.length > 0) && (
        <section className="paper review">
          <h2>تحتاج نظرة منك</h2>
          <ul className="rows">
            {files.map((x) => (
              <li key={x.id} className="stuck">
                <span className="who">{x.note || x.name}<em><I.warn width={14} height={14} />{x.error ?? (ai ? 'ما انقرت للحين' : 'تنتظر مفتاح الذكاء الاصطناعي')}</em></span>
                <span className="acts">
                  {ai && <button className="link" onClick={() => onRetry([x])}>اقرأها</button>}
                  <button className="link" onClick={() => onManual(x)}>اكتبها</button>
                  <button className="link" onClick={async () => { if (confirm('تحذف هذا الملف نهائياً؟')) { await api(`files/${x.id}`, 'DELETE').catch(() => {}); onFileGone(x.id); } }}>احذفها</button>
                </span>
              </li>
            ))}
            {review.map((i) => <Row key={i.id} i={i} onItem={onItem} flag={i.review ?? (dups.has(i.id) ? 'ممكن مكررة' : 'ناقصة')} />)}
          </ul>
        </section>
      )}
      <Periods f={f} set={set} />
      <label className="search"><I.search /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم أو جهة أو مبلغ" aria-label="بحث" /></label>
      {months.map((m) => {
        const rows = m.items.map((x) => x.i).sort((a, b) => b.spent_on!.localeCompare(a.spent_on!)).slice(0, Math.max(0, left));
        left -= rows.length;
        return rows.length > 0 && (
          <section key={m.name} className="month">
            <header><h2>{MONTHS[+m.name.slice(5) - 1]} {m.name.slice(0, 4)}</h2><p>{receiptsWord(m.count)}، <Riyal n={sum(m.items)} /></p></header>
            <ul className="rows">{rows.map((i) => <Row key={i.id} i={i} onItem={onItem} />)}</ul>
          </section>
        );
      })}
      {shown > many && <button className="btn quiet wide" onClick={() => setMany(many + 300)}>عرض المزيد</button>}
      {!shown && <p className="none">{items.length ? 'ما فيه فواتير بهذا الاختيار.' : 'ما عندك فواتير للحين. ارفع أول وحدة.'}</p>}
    </div>
  );
}
