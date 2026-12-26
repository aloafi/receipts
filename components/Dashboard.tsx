'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { bands, type Insight } from '@/lib/insights';
import { addDays, addMonths, counted, inside, money, monthKey, MONTHS, PRESETS, range, receiptsWord, round, sum, type Bucket } from '@/lib/stats';
import { lookOf, type Block, type Item, type Project } from '@/lib/types';
import { analyze, toMonth, type Dim, type Filter } from '@/lib/view';
import { baseline, monthly } from '@/lib/plan';
import { Arrange } from './Arrange';
import { Calendar, Columns, Pace, Spark } from './charts';
import { Budget, Compare, WhatIf } from './Decide';
import { Projects } from './Projects';
import { Year } from './Year';
import { Dialog, I, Riyal, Row, useCount } from './ui';

export const firstFilter = (items: Item[], today: string): Filter => {
  const custom = { from: null, to: null };
  const has = items.some((i) => i.amount !== null && inside(i, range('month', today, custom)));
  // أول أيام الشهر قبل أي فاتورة: الشهر الماضي أفيد من صفحة فاضية
  const last = !has && items.some((i) => i.amount !== null && inside(i, range('last', today, custom)));
  return { preset: has || !items.length ? 'month' : last ? 'last' : 'all', custom, category: null, vendor: null, project: null };
};

export function Periods({ f, set }: { f: Filter; set: (f: Filter) => void }) {
  const box = useRef<HTMLDivElement>(null), [edit, setEdit] = useState(false);
  const key = f.preset === 'custom' ? monthKey(f.custom) : null; // شهر جاء من الأسهم: نعرض اسمه بدل خانات التاريخ
  useEffect(() => {
    const el = box.current, on = el?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - on.offsetWidth) / 2;
  }, [f.preset, key]);
  return (
    <div className="filters">
      <div ref={box} className="periods" role="group" aria-label="الفترة">
        {PRESETS.map(([k, label]) => <button key={k} aria-pressed={f.preset === k} onClick={() => { setEdit(k === 'custom'); set({ ...f, preset: k }); }}>{k === 'custom' && key && !edit ? `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}` : label}</button>)}
      </div>
      {f.preset === 'custom' && (edit || !key) && (
        <div className="custom">
          <label>من <input type="date" value={f.custom.from ?? ''} onChange={(e) => set({ ...f, custom: { ...f.custom, from: e.target.value || null } })} /></label>
          <label>إلى <input type="date" value={f.custom.to ?? ''} onChange={(e) => set({ ...f, custom: { ...f.custom, to: e.target.value || null } })} /></label>
        </div>
      )}
      {(f.category !== null || f.vendor !== null || f.project !== null) && (
        <div className="active-filters">
          <span>تشوف الحين:</span>
          {f.project !== null && <button onClick={() => set({ ...f, project: null })}>{f.project || 'بدون مشروع'}<I.x aria-label="إزالة" /></button>}
          {f.category !== null && <button onClick={() => set({ ...f, category: null })}>{f.category}<I.x aria-label="إزالة" /></button>}
          {f.vendor !== null && <button onClick={() => set({ ...f, vendor: null })}>{f.vendor || 'بدون جهة'}<I.x aria-label="إزالة" /></button>}
        </div>
      )}
    </div>
  );
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const ICON = { up: I.rise, down: I.fall, watch: I.eye, fact: I.note };

function Stat({ name, children, now, was, spark }: { name: string; children: ReactNode; now?: number; was?: number | null; spark?: { values: number[]; label: string } | null }) {
  const d = now !== undefined && was ? ((now - was) / was) * 100 : null;
  return <div className={spark ? 'has-spark' : ''}><dt>{name}</dt><dd>{children}</dd>{spark && <dd className="trail"><Spark {...spark} /></dd>}{d !== null && Math.abs(d) >= 1 && <dd className="was">{d > 0 ? '▲' : '▼'} كان <bdi>{round(was!)}</bdi></dd>}</div>;
}

export default function Dashboard({ items, today, company, budget, f, set, onItem, onList, ask, onBudget, extra, projects, onProject, onYear, prefs, onLook }: {
  items: Item[]; today: string; company: string; budget: number | null; f: Filter; set: (f: Filter) => void;
  onItem?: (i: Item) => void; onList?: () => void; ask?: ReactNode; onBudget?: (n: number | null) => Promise<void>; onYear: (year: string) => void; prefs?: string[]; onLook?: (l: Block[]) => Promise<void>; projects: Project[]; onProject?: (b: { name: string; rename: string; budget: number | null }) => Promise<void>; extra?: { name: string; badge?: string; open: () => void; el: ReactNode };
}) {
  const v = useMemo(() => analyze(items, f, today, budget), [items, f, today, budget]);
  const [dim, setDim] = useState<Dim['id'] | null>(null);
  const [part, setPart] = useState<'look' | 'study' | 'decide' | 'year' | 'extra'>('look');
  const [sort, setSort] = useState(false);
  const [peek, setPeek] = useState<Insight | null>(null);
  const shown = useCount(Math.round(v.total));
  const d = v.dims.find((x) => x.id === dim) ?? v.dims[0];
  const band = useMemo(() => bands(v.list), [v.list]);
  const maxVendor = Math.max(...v.vendors.map((x) => x.total), 1);
  const names = v.month ? [MONTHS[+v.month.slice(5) - 1], MONTHS[+addMonths(`${v.month}-01`, -1).slice(5, 7) - 1]] : f.preset === 'year' ? ['هذه السنة', 'السنة الماضية'] : ['هذي الفترة', 'اللي قبلها'];
  const span = v.list.length ? { from: v.r.from ?? v.list.reduce((a, i) => (i.spent_on < a ? i.spent_on : a), today), to: v.r.to ?? v.list.reduce((a, i) => (i.spent_on > a ? i.spent_on : a), '') } : null;
  const left = v.budget ? Math.round((v.budget - v.total) * 100) / 100 : 0;

  const every = useMemo(() => items.filter(counted), [items]);
  const run = useMemo(() => monthly(v.all, today, 6), [v.all, today]);
  const trail = (k: 'count' | 'avg' | 'total', name: string) => (run.length >= 3 ? { values: run.map((p) => p[k]), label: `${name} آخر ${run.length} أشهر: ${run.map((p) => `${p.name} ${round(p[k])}`).join('، ')}` } : null);
  const oldest = useMemo(() => v.all.reduce((a, i) => (i.spent_on < a ? i.spent_on : a), today).slice(0, 7), [v.all, today]);
  const step = (k: number) => addMonths(`${v.month}-01`, k).slice(0, 7);
  const base = useMemo(() => (budget ? null : baseline(v.all, today)), [budget, v.all, today]);
  const offer = onBudget && !budget && base && v.plain && v.month === today.slice(0, 7) ? Math.ceil(base.month / 50) * 50 : 0;
  const look = part === 'look';
  const inHero = !v.line && v.t.unit === 'month' && v.t.buckets.length > 1 && v.t.buckets.length <= 8;

  const pick = (id: Dim['id'], key: string) => {
    if (id === 'project') set({ ...f, project: f.project === key ? null : key });
    else if (id === 'category') set({ ...f, category: f.category === key ? null : key });
    else if (id === 'vendor') set({ ...f, vendor: f.vendor === key ? null : key });
    else if (id === 'month') set(toMonth(f, key, today));
    else set({ ...f, preset: 'custom', custom: { from: key, to: addDays(key, 6) } });
  };

  const hasProjects = projects.some((p) => p.budget || every.some((i) => i.project === p.name));
  const blocks: Record<Block, ReactNode> = {
    ask,
    brief: v.insights.length > 0 && (
            <section className="brief">
              <h2>الخلاصة</h2>
              <ul>{v.insights.map((x) => { const Icon = ICON[x.tone]; return <li key={x.id} className={x.tone}><Icon /><p>{x.text}{x.ids && <button className="link" onClick={() => setPeek(x)}>شوفها</button>}</p></li>; })}</ul>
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
  const shownBlocks = lookOf({ look: prefs }), rest = shownBlocks.filter((b) => b !== 'ask' && blocks[b]);

  return (
    <div className="dash">
      <div className="head">
      <div className="views seg" role="group" aria-label="أقسام الملخص">
        {([['look', 'النظرة'], ['study', 'التحليل'], ['decide', 'القرار'], ['year', 'السنة'], ...(extra ? [['extra', extra.name] as const] : [])] as const).map(([k, n]) => <button key={k} aria-pressed={part === k} onClick={() => { setPart(k); if (k === 'extra') extra?.open(); }}>{n}{k === 'extra' && extra?.badge ? <b><bdi>{extra.badge}</bdi></b> : null}</button>)}
      </div>
      {part !== 'extra' && part !== 'year' && <Periods f={f} set={set} />}
      </div>
      {part === 'extra' && extra ? extra.el : part === 'year' ? <Year all={every} today={today} budget={budget} onItem={onItem} print={onYear} onMonth={(k) => { set(toMonth({ ...f, category: null, vendor: null, project: null }, k, today)); setPart('look'); scrollTo(0, 0); }} /> : <>
      <section className={`hero${look ? '' : ' brief-hero'}`}>
        <div className="hero-main">
          {company && look && <p className="hero-label">{company}</p>}
          <div className="hero-when">{v.month && <button className="icon" aria-label="الشهر السابق" disabled={step(-1) < oldest} onClick={() => set(toMonth(f, step(-1), today))}><I.more className="flip" /></button>}<p>{v.label}</p>{v.month && <button className="icon" aria-label="الشهر التالي" disabled={step(1) > today.slice(0, 7)} onClick={() => set(toMonth(f, step(1), today))}><I.more /></button>}</div>
          <p className="total"><Riyal n={shown} /></p>
          {v.change !== null && v.prev && Math.abs(v.change) >= 0.5
            ? <p className={`delta ${v.change > 0 ? 'more' : 'less'}`}>{v.change > 0 ? '▲' : '▼'} <bdi>{Math.abs(v.change) > 999 ? '+999' : Math.round(Math.abs(v.change))}%</bdi> {v.change > 0 ? 'أكثر' : 'أقل'} {v.prev.label}</p>
            : <p className="delta">مجموع الصرف</p>}
          {look && v.budget && (
            <div className={`budget${left < 0 ? ' over' : ''}`}>
              <div className="bar" role="img" aria-label={`صرفنا ${pct(v.total, v.budget)}% من الميزانية`}><i style={{ width: `${Math.min(100, (v.total / v.budget) * 100)}%` }} />{v.forecast && v.forecast < v.budget && <u style={{ right: `${(v.forecast / v.budget) * 100}%` }} />}</div>
              <p><span className="left">{left >= 0 ? <>باقي <b><bdi>{money(left)}</bdi></b> من ميزانية <bdi>{money(v.budget)}</bdi></> : <>تجاوزنا ميزانية <bdi>{money(v.budget)}</bdi> بـ <b><bdi>{money(-left)}</bdi></b></>}</span><strong><bdi>{pct(v.total, v.budget)}%</bdi></strong></p>
            </div>
          )}
          {look && v.forecast !== null && <p className="guess-text">المتوقع نهاية الشهر <b><bdi>{round(v.forecast)}</bdi></b> ريال تقريباً</p>}
          {look && offer > 0 && <button className="offer" onClick={() => onBudget!(offer)}>حط ميزانية {money(offer)} ريال بالشهر</button>}
        </div>
        {look && !v.line && inHero && (
          <figure className="hero-bars" role="img" aria-label={`الصرف كل شهر: ${v.t.buckets.map((b) => `${b.full} ${round(b.total)}`).join('، ')}`}>
            {v.t.buckets.map((b) => { const h = `${(Math.max(0, b.total) / Math.max(...v.t.buckets.map((x) => x.total), 1)) * 100}%`; return <button key={b.key} onClick={() => pick('month', b.key.slice(0, 7))}><span><i style={{ height: h }} /><b style={{ bottom: h }}><bdi>{round(b.total)}</bdi></b></span><small>{b.label}</small></button>; })}
          </figure>
        )}
        {look && v.line && <Pace line={v.line} forecast={v.forecast} nowName={names[0]} wasName={names[1]} />}
        {look && v.list.length > 0 && (
          <dl className="stats">
            <Stat name="الفواتير" now={v.list.length} was={v.before.length || null} spark={trail('count', 'عدد الفواتير')}><bdi>{round(v.list.length)}</bdi></Stat>
            <Stat name="متوسط الفاتورة" now={v.avg.receipt} was={v.prevAvg} spark={trail('avg', 'متوسط الفاتورة')}><Riyal n={v.avg.receipt} /></Stat>
            {v.avg.months > 1 ? <Stat name="المتوسط الشهري" spark={trail('total', 'الصرف')}><Riyal n={v.avg.month} /></Stat> : <Stat name="المتوسط اليومي"><Riyal n={v.avg.day} /></Stat>}
            {v.vat.count > 0 ? <Stat name={v.vat.count === v.list.length ? 'منها ضريبة' : `ضريبة ${receiptsWord(v.vat.count)}`}><Riyal n={v.vat.total} /></Stat> : <Stat name="أعلى فاتورة"><Riyal n={v.top[0].amount} /></Stat>}
          </dl>
        )}
      </section>

      {look && shownBlocks.includes('ask') && ask}

      {!v.list.length ? <p className="none">ما فيه فواتير في هذه الفترة. جرّب «الكل».</p> : <>
        {look && <div className={`desk n${rest.length}`}>{rest.map((b) => <div key={b} className="block">{blocks[b]}</div>)}</div>}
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
