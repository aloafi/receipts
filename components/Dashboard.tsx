'use client';
import { useMemo, useState, type ReactNode } from 'react';
import { bands, type Insight } from '@/lib/insights';
import { addDays, addMonths, counted, inside, money, MONTHS, range, receiptsWord, round, sum, type Bucket } from '@/lib/stats';
import { lookOf, type Block, type Item, type Project } from '@/lib/types';
import { analyze, toMonth, type Dim, type Filter } from '@/lib/view';
import { baseline } from '@/lib/plan';
import { Arrange } from './Arrange';
import { Calendar, Columns } from './charts';
import { Budget, Compare, WhatIf } from './Decide';
import { Actions, Chips, Hero, Kpis, Months, When, type Action } from './Exec';
import { Projects } from './Projects';
import { Year } from './Year';
import { Dialog, I, Riyal, Row } from './ui';

export const firstFilter = (items: Item[], today: string): Filter => {
  const custom = { from: null, to: null };
  const has = items.some((i) => i.amount !== null && inside(i, range('month', today, custom)));
  // أول أيام الشهر قبل أي فاتورة: الشهر الماضي أفيد من صفحة فاضية
  const last = !has && items.some((i) => i.amount !== null && inside(i, range('last', today, custom)));
  return { preset: has || !items.length ? 'month' : last ? 'last' : 'all', custom, category: null, vendor: null, project: null };
};

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const ICON = { up: I.rise, down: I.fall, watch: I.eye, fact: I.note };

const HEIGHT: Record<Block, number> = { months: 32, detail: 40, brief: 30, top: 42, ask: 16, trend: 32, calendar: 44, budget: 46, projects: 36 };
type Part = 'look' | 'study' | 'decide' | 'year' | 'extra';

export default function Dashboard({ items, today, company, budget, f, set, onItem, onList, ask, onBudget, extra, projects, onProject, onYear, prefs, onLook, tools, actions }: {
  tools: ReactNode; actions?: (go: (p: Part) => void) => Action[];
  items: Item[]; today: string; company: string; budget: number | null; f: Filter; set: (f: Filter) => void;
  onItem?: (i: Item) => void; onList?: () => void; ask?: ReactNode; onBudget?: (n: number | null) => Promise<void>; onYear: (year: string) => void; prefs?: string[]; onLook?: (l: Block[]) => Promise<void>; projects: Project[]; onProject?: (b: { name: string; rename: string; budget: number | null }) => Promise<void>; extra?: { name: string; badge?: string; open: () => void; el: ReactNode };
}) {
  const v = useMemo(() => analyze(items, f, today, budget), [items, f, today, budget]);
  const [dim, setDim] = useState<Dim['id'] | null>(null);
  const [part, setPart] = useState<Part>('look');
  const [sort, setSort] = useState(false);
  const [peek, setPeek] = useState<Insight | null>(null);
  const d = v.dims.find((x) => x.id === dim) ?? v.dims[0];
  const band = useMemo(() => bands(v.list), [v.list]);
  const maxVendor = Math.max(...v.vendors.map((x) => x.total), 1);
  const span = v.list.length ? { from: v.r.from ?? v.list.reduce((a, i) => (i.spent_on < a ? i.spent_on : a), today), to: v.r.to ?? v.list.reduce((a, i) => (i.spent_on > a ? i.spent_on : a), '') } : null;

  const every = useMemo(() => items.filter(counted), [items]);
  const base = useMemo(() => (budget ? null : baseline(v.all, today)), [budget, v.all, today]);
  const offer = onBudget && !budget && base && v.plain && v.month === today.slice(0, 7) ? Math.ceil(base.month / 50) * 50 : 0;
  const look = part === 'look', open = (k: Part) => { setPart(k); if (k === 'extra') extra?.open(); scrollTo(0, 0); };
  const todo: Action[] = [...(actions?.(open) ?? []), ...(offer ? [{ id: 'budget', tone: 'info' as const, text: `حط ميزانية ${money(offer)} ريال بالشهر`, note: 'محسوبة من معدل صرفك. تقدر تغيّرها من «القرار».', label: 'اعتمد', run: () => onBudget!(offer) }] : [])];
  const side = todo.length > 0 ? 'todo' : v.insights.length > 0 ? 'brief' : null, toMonthKey = (k: string) => { set(toMonth(f, k, today)); };

  const pick = (id: Dim['id'], key: string) => {
    if (id === 'project') set({ ...f, project: f.project === key ? null : key });
    else if (id === 'category') set({ ...f, category: f.category === key ? null : key });
    else if (id === 'vendor') set({ ...f, vendor: f.vendor === key ? null : key });
    else if (id === 'month') set(toMonth(f, key, today));
    else set({ ...f, preset: 'custom', custom: { from: key, to: addDays(key, 6) } });
  };

  const hasProjects = projects.some((p) => p.budget || every.some((i) => i.project === p.name));
  const blocks: Record<Block, ReactNode> = {
    months: v.run.length > 1 && <Months v={v} all={v.all} today={today} budget={v.plain ? budget : null} onPick={toMonthKey} />,
    ask,
    brief: v.insights.length > 0 && (
            <section className="brief">
              <h2>الخلاصة</h2>
              <ul>{v.insights.filter((x) => x.id !== 'usual' && !(x.id === 'why' && v.usual)).slice(0, 5).map((x) => { const Icon = ICON[x.tone]; return <li key={x.id} className={x.tone}><Icon /><p>{x.text}{x.ids && <button className="link" onClick={() => setPeek(x)}>شوفها</button>}</p></li>; })}</ul>
            </section>
          ),
    detail: d && (
            <section className="paper summary">
              <header><h2>تفصيل الصرف</h2>{v.dims.length > 1 && <div className="seg" role="group" aria-label="التفصيل حسب">{v.dims.map((x) => <button key={x.id} aria-pressed={x.id === d.id} onClick={() => setDim(x.id)}>{x.name}</button>)}</div>}</header>
              <ul className="lines">
                {d.rows.slice(0, 12).map((c) => (
                  <li key={c.key}><button onClick={() => pick(d.id, c.key)}><span>{c.name}</span><i /><bdi>{round(c.total)}</bdi><small><bdi>{pct(c.total, v.total)}%</bdi></small></button></li>
                ))}
                {d.rows.length > 12 && <li><div><span>{d.rows.length - 12} غيرها</span><i /><bdi>{round(sum(d.rows.slice(12).map((x) => ({ amount: x.total }))))}</bdi><small><bdi>{pct(sum(d.rows.slice(12).map((x) => ({ amount: x.total }))), v.total)}%</bdi></small></div></li>}
              </ul>
              <p className="grand"><span>المجموع</span><Riyal n={v.total} exact /></p>
              {v.verified > 0 && <p className="trust"><I.seal width={18} height={18} />{v.verified === v.list.length ? `كل المبالغ (${v.verified}) مطابقة للملفات الأصلية` : `${v.verified} من ${v.list.length} مطابقة للملفات الأصلية`}</p>}
            </section>
          ),
    top: v.list.length > 0 && (
          <section className="chart">
            <header><h2>أعلى الفواتير</h2>{onList && <button className="link" onClick={onList}>كل الفواتير</button>}</header>
            <ul className="rows">{v.top.map((i) => <Row key={i.id} i={i} onItem={onItem} flag={v.odd.has(i.id) ? 'أعلى من ضعف المعتاد' : null} />)}</ul>
          </section>
    ),
    trend: v.t.buckets.length > 1 && <Columns wide title={v.t.unit === 'day' ? 'الصرف كل يوم' : v.t.unit === 'week' ? 'الصرف كل أسبوع' : 'الصرف كل شهر'} data={v.t.buckets}
            avgLabel={v.t.unit === 'day' ? 'المتوسط اليومي' : v.t.unit === 'week' ? 'المتوسط الأسبوعي' : 'المتوسط الشهري'} avg={v.total / v.t.buckets.length} />,
    calendar: span && v.list.length >= 5 && <Calendar list={v.list} from={span.from} to={span.to} today={today} />,
    budget: <Budget all={v.all} today={today} budget={budget} plain={v.plain} save={onBudget} />,
    projects: v.plain && <Projects all={v.all} projects={projects} save={onProject} onPick={(project) => { set({ ...f, preset: 'all', project }); setPart('look'); scrollTo(0, 0); }} />,
  };
  const shownBlocks = lookOf({ look: prefs }), rest = shownBlocks.filter((b) => blocks[b] && !(b === 'brief' && side === 'brief'));

  // عمودين متوازنين على الكمبيوتر، وعلى الجوال يرجع ترتيب المالك نفسه
  const cols: Block[][] = [[], []], tall = [0, 0];
  for (const b of rest) { const k = tall[0] <= tall[1] ? 0 : 1; cols[k].push(b); tall[k] += HEIGHT[b]; }

  return (
    <div className="dash">
      <header className="board-head">
        {part === 'extra' || part === 'year' ? <div className="when"><h1>{part === 'year' ? 'السنة' : extra?.name}</h1></div> : <When f={f} set={set} items={items} today={today} />}
        <div className="tools">{tools}</div>
        <nav className="views" aria-label="أقسام الملخص">
          {([['look', 'النظرة'], ['study', 'التحليل'], ['decide', 'القرار'], ['year', 'السنة'], ...(extra ? [['extra', extra.name] as const] : [])] as const).map(([k, n]) => <button key={k} aria-pressed={part === k} onClick={() => open(k)}>{n}{k === 'extra' && extra?.badge ? <b><bdi>{extra.badge}</bdi></b> : null}</button>)}
        </nav>
      </header>
      {part === 'extra' && extra ? extra.el : part === 'year' ? <Year all={every} today={today} budget={budget} onItem={onItem} print={onYear} onMonth={(k) => { set(toMonth({ ...f, category: null, vendor: null, project: null }, k, today)); setPart('look'); scrollTo(0, 0); }} /> : <>
      <Chips f={f} set={set} />
      {look ? <div className={`cockpit${side ? '' : ' alone'}`}><Hero v={v} company={company} today={today} />{side === 'todo' ? <Actions list={todo} /> : side === 'brief' ? <div className="acts-card">{blocks.brief}</div> : null}</div>
        : <p className="line-sum"><b><Riyal n={v.total} /></b><span className={`call ${v.verdict.tone}`}>{v.verdict.text}</span></p>}

      {!v.list.length ? <p className="none">ما فيه فواتير في هذه الفترة. جرّب «الكل».</p> : <>
        {look && <Kpis list={v.kpis} />}
        {look && <div className="desk">{cols.map((l, i) => <div key={i} className="col-stack">{l.map((b) => <div key={b} className="block" style={{ order: rest.indexOf(b) }}>{blocks[b]}</div>)}</div>)}</div>}
        {look && onLook && <button className="btn quiet arrange-open" onClick={() => setSort(true)}><I.gear />رتّب النظرة</button>}

        {part === 'study' && <div className="charts">
          {blocks.trend}
          <div className="flow">

          {v.vendors.length > 1 && (
            <section className="chart">
              <header><h2>وين راح الصرف</h2></header>
              <ol className="ranks">
                {v.vendors.slice(0, 7).map((x) => (
                  <li key={x.name}><button onClick={() => pick('vendor', x.name)} aria-pressed={f.vendor === x.name}>
                    <span className="who">{x.name || 'بدون جهة'}<small>{receiptsWord(x.count)}، المتوسط <bdi>{round(x.total / x.count)}</bdi></small></span>
                    <span className="sum"><Riyal n={x.total} /></span>
                    <span className="bar"><i style={{ width: `${Math.max(0.5, (Math.max(0, x.total) / maxVendor) * 100)}%` }} /></span>
                  </button></li>
                ))}
              </ol>
              {v.vendors.length > 7 && <p className="rest">و{v.vendors.length - 7} جهات ثانية بمجموع <Riyal n={sum(v.vendors.slice(7).map((x) => ({ amount: x.total })))} /></p>}
            </section>
          )}

          {blocks.calendar}

          {band && (() => {
            const name = (b: (typeof band)[0]) => (b.hi === Infinity ? `${round(b.lo)} وفوق` : `${round(b.lo)} إلى ${round(b.hi)}`);
            const top = band.reduce((a, b) => (b.count > a.count ? b : a));
            return <Columns count title="كم قيمة الفاتورة عادةً" data={band.map((b): Bucket => ({ key: String(b.lo), label: b.hi === Infinity ? `+${round(b.lo)}` : `${round(b.lo)}-${round(b.hi)}`, full: `${name(b)} ريال`, total: b.total, count: b.count }))}
              rest={<><b>{pct(top.count, v.list.length)}%</b><span>منها {name(top)} ريال</span></>} />;
          })()}

          {v.avg.months > 1 && v.list.length >= 10 && <Columns title="أيام الأسبوع" data={v.week} />}

          {v.months.length > 1 && (
            <section className="chart">
              <header><h2>شهر بشهر</h2></header>
              <table>
                <thead><tr><th>الشهر</th><th>الفواتير</th><th>المتوسط</th><th>المجموع</th><th>التغير</th></tr></thead>
                <tbody>{v.months.slice(0, 12).map((m, k) => {
                  const p = v.months[k + 1], c = p && p.total > 0 && addMonths(`${m.name}-01`, -1).slice(0, 7) === p.name ? Math.round(((m.total - p.total) / p.total) * 100) : null;
                  return <tr key={m.name} className={budget && v.plain && m.total > budget ? 'over' : ''}><td><button className="link" onClick={() => { set(toMonth(f, m.name, today)); setPart('look'); scrollTo(0, 0); }}>{MONTHS[+m.name.slice(5) - 1]} {m.name.slice(0, 4)}</button></td><td>{m.count}</td><td>{round(m.total / m.count)}</td><td><b>{round(m.total)}</b></td><td>{c === null ? '' : <>{c > 0 ? '▲' : c < 0 ? '▼' : ''} <bdi>{Math.abs(c)}%</bdi></>}</td></tr>;
                })}</tbody>
              </table>
              {budget && v.plain && v.months.some((m) => m.total > budget) ? <p className="rest">الأشهر المعلّمة تجاوزت الميزانية (<bdi>{money(budget)}</bdi> ريال).</p> : null}
            </section>
          )}

          </div>
        </div>}

        {part === 'decide' && <div className="decisions">{hasProjects && blocks.projects}{blocks.budget}<Compare all={v.all} today={today} /><WhatIf all={v.all} today={today} />{!hasProjects && blocks.projects}</div>}
      </>}
      </>}

      {sort && onLook && <Arrange look={shownBlocks} save={onLook} onClose={() => setSort(false)} />}
      {peek && (() => {
        const l = v.list.filter((i) => peek.ids!.includes(i.id)).sort((a, b) => b.amount - a.amount);
        return <Dialog title={receiptsWord(l.length)} onClose={() => setPeek(null)}><p className="lead">{peek.text}</p><ul className="rows">{l.map((i) => <Row key={i.id} i={i} onItem={onItem ? (x) => { setPeek(null); onItem(x); } : undefined} />)}</ul></Dialog>;
      })()}
    </div>
  );
}
