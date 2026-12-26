'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { dateText, group, money, receiptsWord } from '@/lib/stats';
import type { Item } from '@/lib/types';
import { monthName, when } from './StatementView';
import { Dialog, I, Row } from './ui';

type Entry = { id: number; at: string; action: string; item_id: string | null; detail: Record<string, unknown> };
const NAME: Record<string, string> = { amount: 'المبلغ', spent_on: 'التاريخ', title: 'الاسم', vendor: 'الجهة', category: 'النوع', project: 'المشروع' };
const val = (k: string, v: unknown) => (v === null || v === '' ? 'فاضي' : k === 'amount' ? `${money(Number(v))} ريال` : k === 'spent_on' ? dateText(String(v)) : String(v));
const time = (t: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' }).format(new Date(t));

export function changes(d: Record<string, unknown>) {
  return Object.keys(NAME).filter((k) => Array.isArray(d[k])).map((k) => { const [a, b] = d[k] as unknown[]; return `${NAME[k]} من ${val(k, a)} إلى ${val(k, b)}`; });
}
// التعديل الجماعي يصير في لحظة وحدة: سطر واحد بدل عشرات الأسطر
function merge(log: Entry[]): Entry[] {
  const m = new Map<string, Entry[]>();
  for (const e of log) { const k = e.action === 'edit' ? `edit-${e.at}` : String(e.id); m.set(k, [...(m.get(k) ?? []), e]); }
  return [...m.values()].map((l) => (l.length === 1 ? l[0] : { ...l[0], action: 'many', detail: { count: l.length, to: Object.keys(NAME).filter((k) => l.every((e) => Array.isArray(e.detail[k]))).map((k) => `${NAME[k]} صار «${val(k, (l[0].detail[k] as unknown[])[1])}»`).join('، ') } }));
}
function say(e: Entry): string {
  const d = e.detail, n = Number(d.count ?? 0), m = d.month ? monthName(String(d.month)) : '';
  switch (e.action) {
    case 'edit': return `تعديل «${d.name}»: ${changes(d).join('، و')}`;
    case 'many': return `تعديل ${receiptsWord(n)} دفعة واحدة${d.to ? `: ${d.to}` : ''}`;
    case 'trash': return `حذف ${receiptsWord(n)}${d.total ? ` بمجموع ${money(Number(d.total))} ريال` : ''}`;
    case 'back': return `استرجاع ${receiptsWord(n)} من السلة`;
    case 'purge': return `حذف نهائي لـ ${receiptsWord(n)}`;
    case 'sent': return `تجهيز كشف ${m} (${money(Number(d.total))} ريال)`;
    case 'approved': return `${d.by} اعتمد كشف ${m}`;
    case 'returned': return `${d.by} رجّع كشف ${m}`;
    case 'budget': { const b = (d.budget as (number | null)[])[1]; return b ? `الميزانية صارت ${money(Number(b))} ريال` : 'انشالت الميزانية'; }
    default: return e.action;
  }
}

/** سجل التغييرات: اللي تغيّر ومتى. الإضافات تنحسب من الفواتير نفسها */
export function Log({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const [log, setLog] = useState<Entry[] | null | undefined>(undefined);
  useEffect(() => { api<{ log: Entry[] }>('log').then((r) => setLog(r.log)).catch(() => setLog(null)); }, []);
  const days = useMemo(() => {
    const l = merge(log ?? []).map((e) => ({ day: when(e.at), at: e.at, text: say(e), key: String(e.id) }));
    for (const g of group(items.filter((i) => i.created_at).map((i) => ({ i, amount: i.amount ?? 0 })), (x) => when(x.i.created_at!))) {
      const at = g.items.reduce((a, x) => (x.i.created_at! > a ? x.i.created_at! : a), '');
      l.push({ day: g.name, at, text: `إضافة ${receiptsWord(g.count)} بمجموع ${money(g.total)} ريال`, key: `add-${g.name}` });
    }
    const m = new Map<string, typeof l>();
    for (const x of l.sort((a, b) => b.at.localeCompare(a.at))) m.set(x.day, [...(m.get(x.day) ?? []), x]);
    return [...m];
  }, [log, items]);
  return (
    <Dialog title="سجل التغييرات" onClose={onClose}>
      {log === undefined ? <p className="none">لحظة...</p> : log === null ? <p className="none">ما وصلنا للسجل. تأكد من الاتصال.</p> : !days.length ? <p className="none">ما فيه تغييرات للحين.</p>
        : days.map(([d, l]) => <section key={d}><h3>{d}</h3><ul className="log">{l.map((x) => <li key={x.key}><time><bdi>{time(x.at)}</bdi></time><span>{x.text}</span></li>)}</ul></section>)}
    </Dialog>
  );
}

export function ItemLog({ id }: { id: string }) {
  const [log, setLog] = useState<Entry[]>([]);
  useEffect(() => { api<{ log: Entry[] }>(`log?item=${id}`).then((r) => setLog(r.log)).catch(() => {}); }, [id]);
  if (!log.length) return null;
  return <details><summary>تعديلات سابقة ({log.length})</summary><ul className="log">{log.map((e) => <li key={e.id}><time>{when(e.at)}</time><span>{changes(e.detail).join('، و')}</span></li>)}</ul></details>;
}

export function Trash({ onBack, onClose }: { onBack: (l: Item[]) => void; onClose: () => void }) {
  const [l, setL] = useState<(Item & { deleted_at: string })[] | null | undefined>(undefined), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { api<{ items: (Item & { deleted_at: string })[] }>('trash').then((r) => setL(r.items)).catch(() => setL(null)); }, []);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(''); try { await fn(); } catch { setErr('ما وصلنا للخادم، جرّب مرة ثانية'); } setBusy(false); };
  const back = (ids: string[]) => run(async () => { const r = await api<{ items: Item[] }>('trash', 'POST', { ids }); onBack(r.items); setL((x) => x!.filter((i) => !ids.includes(i.id))); });
  const left = (t: string) => Math.max(0, 30 - Math.floor((Date.now() - +new Date(t)) / 864e5));
  return (
    <Dialog title="سلة المحذوفات" onClose={onClose}>
      {l === undefined ? <p className="none">لحظة...</p> : l === null ? <p className="none">ما وصلنا للسلة. تأكد من الاتصال.</p> : !l.length ? <p className="none">السلة فاضية.</p> : <>
        <p className="lead">تبقى هنا 30 يوم ثم تنحذف نهائياً. ما تنحسب في أي رقم.</p>
        <ul className="rows trash">{l.map((i) => <li key={i.id}><div><ul><Row i={i} flag={null} /></ul><small>باقي {left(i.deleted_at)} يوم</small></div><button className="btn quiet" disabled={busy} onClick={() => back([i.id])}>رجّعها</button></li>)}</ul>
        <div className="pair">{l.length > 1 && <button className="btn main" disabled={busy} onClick={() => back(l.map((i) => i.id))}>رجّع الكل</button>}
          {sure ? <button className="btn danger" disabled={busy} onClick={() => run(async () => { await api('trash', 'DELETE', { ids: l.map((i) => i.id) }); setL([]); })}>احذف {receiptsWord(l.length)} نهائياً</button> : <button className="btn quiet" onClick={() => setSure(true)}>إفراغ السلة</button>}</div>
      </>}
      {err && <p className="hint bad" role="alert">{err}</p>}
    </Dialog>
  );
}

export type Note = { text: string; undo?: () => Promise<void> };
export function Toast({ note, onClose }: { note: Note; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(onClose, 9000); return () => clearTimeout(t); }, [note, onClose]);
  return <div className="toast" role="status"><span>{note.text}</span>{note.undo && <button disabled={busy} onClick={async () => { setBusy(true); try { await note.undo!(); onClose(); } catch { setBusy(false); } }}>تراجع</button>}<button className="icon" aria-label="إخفاء" onClick={onClose}><I.x /></button></div>;
}
