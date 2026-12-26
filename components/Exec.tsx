'use client';
import { useMemo, useState } from 'react';
import { addMonths, counted, group, monthKey, MONTHS, PRESETS, receiptsWord, round, type Counted } from '@/lib/stats';
import type { Item } from '@/lib/types';
import { matches, toMonth, type Filter, type Kpi, type View } from '@/lib/view';
import { Pace, Spark } from './charts';
import { Dialog, I, Riyal, useCount } from './ui';

const monthText = (k: string) => `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`;

/** الفترة: عنوان الصفحة نفسه. تضغطه تختار، أو تتنقل بالأسهم */
export function When({ f, set, items, today, small }: { f: Filter; set: (f: Filter) => void; items: Item[]; today: string; small?: boolean }) {
  const [open, setOpen] = useState(false), [range, setRange] = useState(false), now = today.slice(0, 7);
  const months = useMemo(() => group(items.filter(counted).filter((i) => matches(i, f)), (i) => i.spent_on.slice(0, 7)).sort((a, b) => b.name.localeCompare(a.name)), [items, f]);
  const key = f.preset === 'month' ? now : f.preset === 'last' ? addMonths(`${now}-01`, -1).slice(0, 7) : f.preset === 'custom' ? monthKey(f.custom) : null;
  const name = key ? monthText(key) : f.preset === 'custom' ? 'فترة محددة' : f.preset === 'year' ? `سنة ${today.slice(0, 4)}` : f.preset === 'all' ? 'كل الفترات' : PRESETS.find(([k]) => k === f.preset)![1];
  const oldest = months[months.length - 1]?.name ?? now, step = (k: number) => addMonths(`${key}-01`, k).slice(0, 7), pick = (n: Filter) => { set(n); setOpen(false); setRange(false); }, Tag = small ? 'h2' : 'h1';
  return (
    <div className={`when${small ? ' small' : ''}`}>
      <Tag><button onClick={() => { setRange(f.preset === 'custom' && !key); setOpen(true); }} aria-haspopup="dialog">{name}<I.more className="drop-ico" /></button></Tag>
      {key && <div className="steps-m"><button className="icon" aria-label="الشهر السابق" disabled={step(-1) < oldest} onClick={() => set(toMonth(f, step(-1), today))}><I.more className="flip" /></button><button className="icon" aria-label="الشهر التالي" disabled={step(1) > now} onClick={() => set(toMonth(f, step(1), today))}><I.more /></button></div>}
      {open && <Dialog title="الفترة" onClose={() => setOpen(false)}>
        <div className="presets" role="group" aria-label="الفترة">{PRESETS.map(([k, label]) => <button key={k} aria-pressed={k === 'custom' ? range : !range && f.preset === k} onClick={() => (k === 'custom' ? setRange(true) : pick({ ...f, preset: k }))}>{label}</button>)}</div>
        {range ? <form className="stack" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); pick({ ...f, preset: 'custom', custom: { from: String(d.get('from')) || null, to: String(d.get('to')) || null } }); }}>
          <div className="two"><label className="field"><span>من</span><input type="date" name="from" defaultValue={f.custom.from ?? ''} /></label><label className="field"><span>إلى</span><input type="date" name="to" defaultValue={f.custom.to ?? ''} /></label></div><button className="btn main wide">اعرض الفترة</button></form>
          : months.length > 0 && <ul className="month-list">{months.slice(0, 36).map((m) => <li key={m.name}><button aria-pressed={key === m.name} onClick={() => pick(toMonth(f, m.name, today))}><span>{monthText(m.name)}</span><small>{receiptsWord(m.count)}</small><b><Riyal n={m.total} /></b></button></li>)}</ul>}
      </Dialog>}
    </div>
  );
}

export function Chips({ f, set }: { f: Filter; set: (f: Filter) => void }) {
  if (f.category === null && f.vendor === null && f.project === null) return null;
  return <div className="active-filters"><span>تشوف الحين:</span>
    {f.project !== null && <button onClick={() => set({ ...f, project: null })}>{f.project || 'بدون مشروع'}<I.x aria-label="إزالة" /></button>}
    {f.category !== null && <button onClick={() => set({ ...f, category: null })}>{f.category}<I.x aria-label="إزالة" /></button>}
    {f.vendor !== null && <button onClick={() => set({ ...f, vendor: null })}>{f.vendor || 'بدون جهة'}<I.x aria-label="إزالة" /></button>}</div>;
}

/** اللوحة الرئيسية: الرقم، الحكم، المسار مقابل المعدل، وثلاثة أرقام تشرحه */
export function Hero({ v, company, today }: { v: View; company: string; today: string }) {
  const shown = useCount(Math.round(v.total)), live = v.month === today.slice(0, 7), name = v.month ? MONTHS[+v.month.slice(5) - 1] : 'هذي الفترة';
  const ref: [string, number | null][] = v.budget ? [['الميزانية', v.budget], [live ? 'المتوقع نهاية الشهر' : 'المعدل', live ? v.forecast : v.usual?.total ?? null], [live ? 'المعدل لين اليوم' : 'الشهر اللي قبله', live ? v.usual?.total ?? null : v.prev ? v.was : null]]
    : v.month ? [[live ? 'المتوقع نهاية الشهر' : 'متوسط اليوم', live ? v.forecast : v.avg.day], [live ? 'المعدل لين اليوم' : 'المعدل', v.usual?.total ?? null], [live ? 'الشهر الماضي لين اليوم' : 'الشهر اللي قبله', v.prev ? v.was : null]]
    : [['المتوسط الشهري', v.avg.months > 1 ? v.avg.month : null], ['الفترة السابقة', v.prev && v.before.length ? v.was : null], ['متوسط اليوم', v.avg.day]];
  const bar = v.budget ? Math.min(100, (v.total / v.budget) * 100) : null;
  return (
    <section className="hero">
      <div className="hero-main">
        <p className="hero-label">{[company, v.month ? `صرف ${name}${live ? ` لين يوم ${+today.slice(8)}` : ''}` : v.label].filter(Boolean).join('، ')}</p>
        <p className="total"><Riyal n={shown} /></p>
        <p className={`call ${v.verdict.tone}`}>{v.verdict.tone !== 'flat' && (v.verdict.tone === 'good' ? <I.ok /> : <I.warn />)}{v.verdict.text}</p>
        {v.why && <p className="why">{v.why}</p>}
        {bar !== null && <div className={`budget${v.total > v.budget! ? ' over' : ''}`}><div className="bar" role="img" aria-label={`صرفنا ${Math.round((v.total / v.budget!) * 100)}% من الميزانية`}><i style={{ width: `${bar}%` }} />{v.forecast !== null && v.forecast < v.budget! && <u style={{ right: `${(v.forecast / v.budget!) * 100}%` }} />}</div><strong><bdi>{Math.round((v.total / v.budget!) * 100)}%</bdi></strong></div>}
      </div>
      {v.line && v.list.length > 0 && <Pace line={v.line} forecast={v.forecast} nowName={name} wasName={v.line.name} />}
      {v.list.length > 0 && <dl className="refs">{ref.filter((r) => r[1] !== null).map(([k, n]) => <div key={k}><dt>{k}</dt><dd><Riyal n={n!} /></dd></div>)}</dl>}
    </section>
  );
}

export function Kpis({ list }: { list: Kpi[] }) {
  return <dl className="kpis">{list.map((k) => { const d = k.ref ? Math.round(((k.now - k.ref) / k.ref) * 100) : null; return (
    <div key={k.id}><dt>{k.name}</dt><dd className="n">{k.money ? <Riyal n={k.now} /> : <bdi>{round(k.now)}</bdi>}</dd>
      {k.trail.length >= 3 && <dd className="trail"><Spark values={k.trail} label={`${k.name} آخر ${k.trail.length} أشهر: ${k.trail.map(round).join('، ')}`} /></dd>}
      <dd className="vs">{d === null ? '' : Math.abs(d) < 3 ? `مثل ${k.refName}` : <><bdi>{Math.min(999, Math.abs(d))}%</bdi> {d > 0 ? 'أعلى' : 'أقل'} من {k.refName} <bdi>({round(k.ref!)})</bdi></>}</dd></div>); })}</dl>;
}

/** الأشهر جنب بعض مع خط المعدل أو الميزانية. الشهر الحالي معه المتوقع مفرّغ فوقه */
export function Months({ v, all, today, budget, onPick }: { v: View; all: Counted[]; today: string; budget: number | null; onPick: (k: string) => void }) {
  const run = v.run, done = run.filter((p) => !p.partial && p.count), first = all.reduce((a, i) => (i.spent_on < a ? i.spent_on : a), today), full = done.length > 2 && +first.slice(8) > 5 ? done.filter((p) => p.key !== first.slice(0, 7)) : done;
  if (run.length < 2) return null;
  const avg = full.length ? full.reduce((a, p) => a + p.total, 0) / full.length : 0, line = budget ?? avg, top = Math.max(...run.map((p) => p.total), v.next ?? 0, line, 1), now = run[run.length - 1];
  return (
    <section className="chart months">
      <header><h2>آخر {run.length} أشهر</h2>{line > 0 && <p className="key"><i />{budget ? 'الميزانية' : 'المعدل'} <Riyal n={line} />{now.partial && v.next && v.next > now.total ? <><i className="box" />المتوقع <Riyal n={v.next} /></> : null}</p>}</header>
      <div className="m-plot">
        {line > 0 && <div className="m-line" style={{ bottom: `calc(26px + (100% - 50px) * ${line / top})` }} />}
        {run.map((p) => { const guess = p === now && p.partial && v.next && v.next > p.total ? v.next : null; return (
          <button key={p.key} aria-pressed={v.month === p.key} onClick={() => onPick(p.key)} aria-label={`${p.name}: ${round(p.total)} ريال، ${receiptsWord(p.count)}${guess ? `، والمتوقع ${round(guess)}` : ''}`}>
            <span>{guess && <u style={{ height: `${(guess / top) * 100}%` }} />}<i className={line > 0 && p.total > line ? 'above' : ''} style={{ height: `${(p.total / top) * 100}%` }} />{guess && (guess - p.total) / top > 0.13 && <em style={{ bottom: `${(guess / top) * 100}%` }}>{round(guess)}</em>}<b className={guess ? 'on-guess' : ''} style={{ bottom: `${(p.total / top) * 100}%` }}><bdi>{round(p.total)}</bdi></b></span><small>{p.name.split(' ')[0]}</small>
          </button>); })}
      </div>
    </section>
  );
}

export type Action = { id: string; tone: 'bad' | 'watch' | 'info'; text: string; note?: string; label: string; run: () => void | Promise<void> };
export function Actions({ list }: { list: Action[] }) {
  const [all, setAll] = useState(false), [busy, setBusy] = useState(''), shown = all ? list : list.slice(0, 4);
  return (
    <section className="acts-card">
      <h2>ينتظر قرارك <span><bdi>{list.length}</bdi></span></h2>
      <ul>{shown.map((a) => <li key={a.id} className={a.tone}><p>{a.text}{a.note && <small>{a.note}</small>}</p><button className="btn quiet" disabled={busy === a.id} onClick={async () => { setBusy(a.id); try { await a.run(); } catch { /* الزر يبقى ويقدر يعيد */ } setBusy(''); }}>{a.label}</button></li>)}</ul>
      {list.length > 4 && <button className="link" onClick={() => setAll(!all)}>{all ? 'أقل' : `${list.length - 4} غيرها`}</button>}
    </section>
  );
}
