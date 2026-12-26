'use client';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { dateText, group, money, receiptsWord, round, sum, type Counted } from '@/lib/stats';
import type { Project } from '@/lib/types';
import { Dialog, I, Riyal } from './ui';

/** المشاريع من أول فاتورة لليوم، لأن ميزانية المشروع للمشروع كله مو للشهر */
export function Projects({ all, projects, save, onPick }: { all: Counted[]; projects: Project[]; save?: (b: { name: string; rename: string; budget: number | null }) => Promise<void>; onPick: (name: string) => void }) {
  const [edit, setEdit] = useState<Project | null>(null), [name, setName] = useState(''), [budget, setBudget] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const rows = useMemo(() => {
    const g = new Map(group(all.filter((i) => i.project), (i) => i.project!).map((x) => [x.name, x]));
    return projects.map((p) => { const x = g.get(p.name), d = x?.items.map((i) => i.spent_on).sort(); return { ...p, total: x?.total ?? 0, count: x?.count ?? 0, last: d?.[d.length - 1] ?? null }; }).filter((p) => p.count || p.budget).sort((a, b) => b.total - a.total);
  }, [all, projects]);
  const none = all.filter((i) => !i.project);
  if (!rows.length) return save ? <section className="chart decide"><header><h2>المشاريع</h2></header><p className="lead">اكتب اسم المشروع عند الرفع، أو من «الفواتير» اضغط «تحديد» ثم «المشروع». بعدها يطلع هنا صرف كل مشروع وميزانيته.</p></section> : null;
  const typed = Number(budget.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,٬\s]/g, ''));
  const submit = async () => {
    if (budget.trim() && !(typed > 0)) return setErr('اكتب المبلغ بالأرقام');
    setBusy(true); setErr('');
    try { await save!({ name: edit!.name, rename: name.trim(), budget: typed > 0 ? typed : null }); setEdit(null); } catch { setErr('ما انحفظت، جرّب مرة ثانية'); }
    setBusy(false);
  };
  const top = Math.max(...rows.map((r) => r.total), 1);
  return (
    <section className="chart decide projects">
      <header><h2>المشاريع</h2><p className="readout"><span>من أول فاتورة لليوم</span></p></header>
      <ul>{rows.map((r) => { const over = r.budget !== null && r.total > r.budget; return <li key={r.name}>
        <div><button className="who" onClick={() => onPick(r.name)}>{r.name}<small>{r.count ? `${receiptsWord(r.count)}، آخرها ${dateText(r.last!)}` : 'ما فيه فواتير للحين'}</small></button><span className="sum"><Riyal n={r.total} /></span>{save && <button className="icon" aria-label={`تعديل ${r.name}`} onClick={() => { setEdit(r); setName(r.name); setBudget(r.budget ? String(r.budget) : ''); setErr(''); }}><I.edit /></button>}</div>
        <span className={`bar${over ? ' over' : ''}`}><i style={{ width: `${Math.min(100, (r.total / (r.budget ?? top)) * 100)}%` }} /></span>
        {r.budget !== null && <p className={over ? 'bad' : ''}>{over ? <>تجاوز ميزانيته <bdi>{money(r.budget)}</bdi> بـ <bdi>{money(Math.round((r.total - r.budget) * 100) / 100)}</bdi> ريال</> : <>باقي <bdi>{money(Math.round((r.budget - r.total) * 100) / 100)}</bdi> من ميزانية <bdi>{money(r.budget)}</bdi> (صرفنا <bdi>{Math.round((r.total / r.budget) * 100)}%</bdi>)</>}</p>}
      </li>; })}</ul>
      {none.length > 0 && <p className="rest">{receiptsWord(none.length)} بدون مشروع، مجموعها <bdi>{round(sum(none))}</bdi> ريال.</p>}
      {edit && <Dialog title={edit.name} onClose={() => setEdit(null)}><form className="stack" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="field"><span>ميزانية المشروع كله</span><input inputMode="decimal" dir="ltr" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="بدون ميزانية" autoFocus /></label>
        <label className="field"><span>اسم المشروع</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /><small>إذا كتبت اسم مشروع ثاني موجود، يندمجون مع بعض.</small></label>
        {err && <p className="hint bad" role="alert">{err}</p>}
        <button className="btn main wide" disabled={busy || !name.trim()}>حفظ</button>
      </form></Dialog>}
    </section>
  );
}

/** خانة المشروع: تكتب اسم جديد أو تختار من الموجود بضغطة */
export function ProjectField({ value, set, names, label = 'المشروع', hint, focus }: { value: string; set: (v: string) => void; names: string[]; label?: string; hint?: string; focus?: boolean }) {
  const q = value.trim(), l = names.filter((n) => n !== q && (!q || names.includes(q) || n.includes(q))).slice(0, 8);
  return <div className="field"><label className="field"><span>{label}</span><input value={value} onChange={(e) => set(e.target.value)} maxLength={80} placeholder="اختياري" autoFocus={focus} enterKeyHint="done" /></label>
    {l.length > 0 && <div className="pickers">{l.map((n) => <button key={n} type="button" onClick={() => set(n)}>{n}</button>)}</div>}{hint && <small>{hint}</small>}</div>;
}
