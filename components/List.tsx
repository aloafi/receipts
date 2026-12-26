'use client';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { group, inside, MONTHS, range, receiptsWord, sum } from '@/lib/stats';
import type { Item, PendingFile } from '@/lib/types';
import { CATEGORIES } from '@/lib/types';
import { matches, type Filter } from '@/lib/view';
import { Chips, When } from './Exec';
import { ProjectField } from './Projects';
import { Dialog, I, Riyal, Row } from './ui';

export default function List({ asks, projects, items, files, dups, today, f, set, onItem, onManual, onRetry, onFileGone, onItems, onGone, ai }: {
  asks: Map<string, string>; projects: string[]; items: Item[]; files: PendingFile[]; dups: Set<string>; today: string; f: Filter; set: (f: Filter) => void;
  onItem: (i: Item) => void; onManual: (file: PendingFile) => void; onRetry: (l: PendingFile[]) => void; onFileGone: (id: string) => void; onItems: (l: Item[]) => void; onGone: (ids: Set<string>) => void; ai: boolean;
}) {
  const [q, setQ] = useState('');
  const [many, setMany] = useState(200);
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [edit, setEdit] = useState<'title' | 'category' | 'project' | 'drop' | null>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const flip = (ids: string[], on: boolean) => setSel((s) => { const n = new Set(s); for (const i of ids) if (on) n.add(i); else n.delete(i); return n; });
  const apply = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); setEdit(null); setSel(null); setTitle(''); } catch { alert('ما انحفظ التغيير. تأكد من الاتصال وجرّب مرة ثانية.'); } setBusy(false); };
  const change = (b: { title?: string; category?: string; project?: string }) => apply(async () => onItems((await api<{ items: Item[] }>('items/bulk', 'POST', { ids: [...sel!], ...b })).items));
  const review = items.filter((i) => asks.has(i.id) || i.review || dups.has(i.id) || i.amount === null || !i.spent_on);
  const months = useMemo(() => {
    const r = range(f.preset, today, f.custom), t = q.trim().toLowerCase();
    const l = items.filter((i) => i.spent_on && inside(i, r) && matches(i, f)
      && (!t || [i.title, i.vendor, i.category, i.project, i.note, i.receipt_no, String(i.amount ?? '')].some((x) => x?.toLowerCase().includes(t))));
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
            {review.map((i) => <Row key={i.id} i={i} onItem={onItem} flag={asks.get(i.id) ?? i.review ?? (dups.has(i.id) ? 'ممكن مكررة' : 'ناقصة')} />)}
          </ul>
        </section>
      )}
      <div className="list-when"><When f={f} set={set} items={items} today={today} small /></div>
      <Chips f={f} set={set} />
      <div className="find"><label className="search"><I.search /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم أو جهة أو مبلغ" aria-label="بحث" /></label>{shown > 0 && <button className="btn quiet" aria-pressed={!!sel} onClick={() => setSel(sel ? null : new Set())}>{sel ? 'إلغاء' : 'تحديد'}</button>}</div>
      {months.map((m) => {
        const rows = m.items.map((x) => x.i).sort((a, b) => b.spent_on!.localeCompare(a.spent_on!)).slice(0, Math.max(0, left));
        left -= rows.length;
        return rows.length > 0 && (
          <section key={m.name} className="month">
            <header>{sel && <button className="link" onClick={() => { const ids = m.items.map((x) => x.i.id), all = ids.every((i) => sel.has(i)); flip(ids, !all); }}>{m.items.every((x) => sel.has(x.i.id)) ? 'شيل الكل' : 'حدد الكل'}</button>}{months.length > 1 && <h2>{MONTHS[+m.name.slice(5) - 1]} {m.name.slice(0, 4)}</h2>}<p>{receiptsWord(m.count)}، <Riyal n={sum(m.items)} /></p></header>
            <ul className="rows">{rows.map((i) => <Row key={i.id} i={i} onItem={onItem} check={sel ? { on: sel.has(i.id), set: () => flip([i.id], !sel.has(i.id)) } : undefined} />)}</ul>
          </section>
        );
      })}
      {shown > many && <button className="btn quiet wide" onClick={() => setMany(many + 300)}>عرض المزيد</button>}
      {!shown && <p className="none">{items.length ? 'ما فيه فواتير بهذا الاختيار.' : 'ما عندك فواتير للحين. ارفع أول وحدة.'}</p>}
      {sel && sel.size > 0 && <div className="bulk"><p>{receiptsWord(sel.size)}</p><button className="btn quiet" onClick={() => setEdit('title')}>الاسم</button><button className="btn quiet" onClick={() => { setTitle(''); setEdit('project'); }}>المشروع</button><button className="btn quiet" onClick={() => setEdit('category')}>النوع</button><button className="btn danger" onClick={() => setEdit('drop')}>حذف</button></div>}
      {sel && edit && (
        <Dialog title={edit === 'title' ? `اسم جديد لـ ${receiptsWord(sel.size)}` : edit === 'project' ? `مشروع ${receiptsWord(sel.size)}` : edit === 'category' ? `نوع جديد لـ ${receiptsWord(sel.size)}` : `حذف ${receiptsWord(sel.size)}`} onClose={() => setEdit(null)}>
          {edit === 'title' && <form className="stack" onSubmit={(e) => { e.preventDefault(); change({ title }); }}><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: مشاوير العملاء" aria-label="الاسم الجديد" maxLength={200} autoFocus /><button className="btn main wide" disabled={busy || !title.trim()}>حفظ</button></form>}
          {edit === 'project' && <form className="stack" onSubmit={(e) => { e.preventDefault(); change({ project: title.trim() }); }}><ProjectField value={title} set={setTitle} names={projects} label="اسم المشروع" focus={!projects.length} /><button className="btn main wide" disabled={busy || !title.trim()}>حفظ</button>{[...sel].some((id) => items.find((i) => i.id === id)?.project) && <button type="button" className="btn quiet wide" disabled={busy} onClick={() => change({ project: '' })}>شيلها من مشروعها</button>}</form>}
          {edit === 'category' && <div className="choices">{CATEGORIES.map((c) => <button key={c} className="btn quiet" disabled={busy} onClick={() => change({ category: c })}>{c}</button>)}</div>}
          {edit === 'drop' && <><p className="lead">تروح لسلة المحذوفات، وتقدر ترجعها خلال 30 يوم.</p><button className="btn danger wide" disabled={busy} onClick={() => apply(async () => { await api('items/bulk', 'DELETE', { ids: [...sel] }); onGone(sel); })}>احذف {receiptsWord(sel.size)}</button></>}
        </Dialog>
      )}
    </div>
  );
}
