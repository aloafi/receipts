'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  averages, compact, counted, dateText, DAYS, group, inside, MONTHS, previous, range, receiptsWord, round, sum, trend, weekday, type Bucket, type Counted, type Preset, type Range,
} from '@/lib/stats';
import type { Item } from '@/lib/types';
import { I, Riyal } from './ui';

export type Filter = { preset: Preset; custom: Range; category: string | null; vendor: string | null };
export const matches = (i: Item, f: Filter) => (f.category === null || i.category === f.category) && (f.vendor === null || i.vendor === f.vendor);

export function FilterChips({ f, set }: { f: Filter; set: (f: Filter) => void }) {
  if (f.category === null && f.vendor === null) return null;
  return (
    <div className="active-filters">
      <span>تشوف الحين:</span>
      {f.category !== null && <button onClick={() => set({ ...f, category: null })}>{f.category}<I.x aria-label="إزالة" /></button>}
      {f.vendor !== null && <button onClick={() => set({ ...f, vendor: null })}>{f.vendor || 'بدون جهة'}<I.x aria-label="إزالة" /></button>}
    </div>
  );
}

export function Periods({ f, set }: { f: Filter; set: (f: Filter) => void }) {
  const list: [Preset, string][] = [['month', 'هذا الشهر'], ['last', 'الشهر الماضي'], ['quarter', 'آخر 3 أشهر'], ['year', 'هذه السنة'], ['all', 'الكل'], ['custom', 'فترة محددة']];
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current, on = el?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - on.offsetWidth) / 2;
  }, [f.preset]);
  return (
    <div className="filters">
      <div ref={box} className="periods" role="group" aria-label="الفترة">
        {list.map(([k, label]) => <button key={k} aria-pressed={f.preset === k} onClick={() => set({ ...f, preset: k })}>{label}</button>)}
      </div>
      {f.preset === 'custom' && (
        <div className="custom">
          <label>من <input type="date" value={f.custom.from ?? ''} onChange={(e) => set({ ...f, custom: { ...f.custom, from: e.target.value || null } })} /></label>
          <label>إلى <input type="date" value={f.custom.to ?? ''} onChange={(e) => set({ ...f, custom: { ...f.custom, to: e.target.value || null } })} /></label>
        </div>
      )}
      <FilterChips f={f} set={set} />
    </div>
  );
}

function niceMax(v: number) {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v / 4));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p * 4 >= v) return m * p * 4;
  return v;
}

function Columns({ title, data, avgLabel, avg }: { title: string; data: Bucket[]; avgLabel?: string; avg?: number }) {
  const [on, setOn] = useState<string | null>(null);
  const top = niceMax(Math.max(...data.map((b) => b.total), avg ?? 0));
  const peak = data.reduce((a, b) => (b.total > a.total ? b : a), data[0]);
  const cur = data.find((b) => b.key === on);
  const every = Math.ceil(data.length / 8);
  return (
    <section className="chart">
      <header>
        <h2>{title}</h2>
        <p className="readout" aria-live="polite">
          {cur ? <><b><Riyal n={cur.total} /></b><span>{cur.full}، {cur.count ? receiptsWord(cur.count) : 'بدون فواتير'}</span></>
            : peak && peak.total > 0 && <><b><Riyal n={peak.total} /></b><span>الأعلى: {peak.full}</span></>}
        </p>
      </header>
      {avg !== undefined && avg > 0 && <p className="key"><i />{avgLabel} <Riyal n={avg} /></p>}
      <div className="plot" onPointerLeave={() => setOn(null)}>
        <div className="grid" aria-hidden>{[4, 3, 2, 1, 0].map((i) => <i key={i}><bdi>{compact((top / 4) * i)}</bdi></i>)}</div>
        <div className="cols">
          {data.map((b, n) => (
            <button key={b.key} className={`col${cur ? (cur.key === b.key ? ' hot' : ' dim') : ''}`} aria-label={`${b.full}: ${round(b.total)} ريال، ${b.count} فواتير`}
              onPointerEnter={() => setOn(b.key)} onFocus={() => setOn(b.key)} onBlur={() => setOn(null)} onClick={() => setOn(b.key)}>
              <span className="track"><i style={{ height: `${Math.max(0, (b.total / top) * 100)}%` }} /></span>
              <small>{n % every === 0 || data.length <= 8 ? b.label : ''}</small>
            </button>
          ))}
          {avg !== undefined && avg > 0 && <div className="avg" style={{ bottom: `calc(24px + (100% - 24px) * ${avg / top})` }} />}
        </div>
      </div>
    </section>
  );
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export default function Dashboard({ items, today, company, f, set, onItem, onList, tools }: {
  items: Item[]; today: string; company: string; f: Filter; set: (f: Filter) => void;
  onItem?: (i: Item) => void; onList?: () => void; tools?: React.ReactNode;
}) {
  const v = useMemo(() => {
    const base = items.filter(counted).filter((i) => matches(i, f));
    const r = range(f.preset, today, f.custom);
    const list = base.filter((i) => inside(i, r));
    const prev = previous(f.preset, r, today);
    const before = prev ? sum(base.filter((i) => inside(i, prev.range))) : 0;
    const t = trend(list, r, today);
    const wd = group(list, (i) => String(weekday(i.spent_on)));
    const months = group(list, (i) => i.spent_on.slice(0, 7)).sort((a, b) => b.name.localeCompare(a.name));
    return {
      r, list, prev, before, t, months, total: sum(list), avg: averages(list, r, today),
      cats: group(list, (i) => i.category), vendors: group(list, (i) => i.vendor),
      week: DAYS.map((d, i): Bucket => { const g = wd.find((x) => x.name === String(i)); return { key: String(i), label: d.replace('ال', ''), full: d, total: g?.total ?? 0, count: g?.count ?? 0 }; }),
      top: [...list].sort((a, b) => b.amount - a.amount).slice(0, 5),
    };
  }, [items, today, f]);

  const change = v.before > 0 ? ((v.total - v.before) / v.before) * 100 : null;
  const label = (f.preset === 'month' || f.preset === 'last') && v.r.from ? `${MONTHS[+v.r.from.slice(5, 7) - 1]} ${v.r.from.slice(0, 4)}`
    : f.preset === 'year' ? `سنة ${today.slice(0, 4)}`
    : v.r.from && v.r.to ? `${dateText(v.r.from)} إلى ${dateText(v.r.to)}`
    : v.list.length ? `من ${dateText(v.list.reduce((a, b) => (b.spent_on < a ? b.spent_on : a), v.list[0].spent_on))}` : 'كل الفترات';
  const lead = v.vendors[0], busy = v.week.reduce((a, b) => (b.total > a.total ? b : a));
  const maxVendor = Math.max(...v.vendors.map((x) => x.total), 1);
  const perMonth = v.avg.months > 1;

  return (
    <div className="dash">
      <Periods f={f} set={set} />
      <div className="desk">
        <aside className="paper summary">
          <header><strong>{company || 'ملخص الصرف'}</strong><span>{label}</span></header>
          <div className="total">
            <span>مجموع الصرف</span>
            <b><Riyal n={v.total} /></b>
            {change !== null && v.prev && Math.abs(change) >= 0.5 && (
              <p className={change > 0 ? 'more' : 'less'}>{change > 0 ? '▲' : '▼'} <bdi>{Math.abs(change) > 999 ? '+999' : Math.round(Math.abs(change))}%</bdi> {change > 0 ? 'أكثر' : 'أقل'} {v.prev.label}</p>
            )}
          </div>
          {v.list.length > 0 ? <>
            <ul className="lines">
              {v.cats.map((c) => (
                <li key={c.name}><button onClick={() => set({ ...f, category: f.category === c.name ? null : c.name })} aria-pressed={f.category === c.name}>
                  <span>{c.name}</span><i /><bdi>{round(c.total)}</bdi><small><bdi>{pct(c.total, v.total)}%</bdi></small>
                </button></li>
              ))}
            </ul>
            <dl className="facts">
              <div><dt>عدد الفواتير</dt><dd><bdi>{round(v.list.length)}</bdi></dd></div>
              <div><dt>متوسط الفاتورة</dt><dd><Riyal n={v.avg.receipt} /></dd></div>
              <div><dt>المتوسط اليومي</dt><dd><Riyal n={v.avg.day} /></dd></div>
              {perMonth && <div><dt>المتوسط الشهري</dt><dd><Riyal n={v.avg.month} /></dd></div>}
              <div><dt>أعلى فاتورة</dt><dd><Riyal n={v.top[0].amount} /></dd></div>
            </dl>
          </> : <p className="none">ما فيه فواتير في هذه الفترة. جرّب «الكل».</p>}
        </aside>

        {v.list.length > 0 && (
          <div className="charts">
            <Columns title={v.t.unit === 'day' ? 'الصرف كل يوم' : v.t.unit === 'week' ? 'الصرف كل أسبوع' : 'الصرف كل شهر'} data={v.t.buckets}
              avgLabel={v.t.unit === 'day' ? 'المتوسط اليومي' : v.t.unit === 'week' ? 'المتوسط الأسبوعي' : 'المتوسط الشهري'} avg={v.t.buckets.length > 1 ? v.total / v.t.buckets.length : undefined} />

            <section className="chart">
              <header><h2>وين راح الصرف</h2>{lead && lead.name && <p className="readout"><span>{pct(lead.total, v.total)}% من المجموع على {lead.name}</span></p>}</header>
              <ol className="ranks">
                {v.vendors.slice(0, 8).map((x) => (
                  <li key={x.name}><button onClick={() => set({ ...f, vendor: f.vendor === x.name ? null : x.name })} aria-pressed={f.vendor === x.name}>
                    <span className="who">{x.name || 'بدون جهة'}<small>{receiptsWord(x.count)}، المتوسط <bdi>{round(x.total / x.count)}</bdi></small></span>
                    <span className="sum"><Riyal n={x.total} /></span>
                    <span className="bar"><i style={{ width: `${Math.max(0.5, (Math.max(0, x.total) / maxVendor) * 100)}%` }} /></span>
                  </button></li>
                ))}
              </ol>
              {v.vendors.length > 8 && <p className="rest">و{v.vendors.length - 8} جهات ثانية بمجموع <Riyal n={sum(v.vendors.slice(8).map((x) => ({ amount: x.total })))} /></p>}
            </section>

            {v.list.length >= 5 && <Columns title={`أكثر الصرف يوم ${busy.full}`} data={v.week} />}

            {v.months.length > 1 && (
              <section className="chart">
                <header><h2>شهر بشهر</h2></header>
                <table>
                  <thead><tr><th>الشهر</th><th>الفواتير</th><th>المتوسط</th><th>المجموع</th></tr></thead>
                  <tbody>{v.months.slice(0, 12).map((m) => (
                    <tr key={m.name}><td>{MONTHS[+m.name.slice(5) - 1]} {m.name.slice(0, 4)}</td><td>{m.count}</td><td>{round(m.total / m.count)}</td><td><b>{round(m.total)}</b></td></tr>
                  ))}</tbody>
                </table>
              </section>
            )}

            <section className="chart">
              <header><h2>أعلى الفواتير</h2>{onList && <button className="link" onClick={onList}>كل الفواتير</button>}</header>
              <ul className="rows">{v.top.map((i) => <Row key={i.id} i={i} onItem={onItem} />)}</ul>
            </section>
          </div>
        )}
      </div>
      {tools}
    </div>
  );
}

export function Row({ i, onItem, flag }: { i: Item | Counted; onItem?: (i: Item) => void; flag?: string | null }) {
  const body = <>
    <span className="who">{i.title}<small>{[i.vendor && !i.title.includes(i.vendor) ? i.vendor : '', i.spent_on ? dateText(i.spent_on) : 'بدون تاريخ'].filter(Boolean).join('، ')}</small>{flag && <em><I.warn width={14} height={14} />{flag}</em>}</span>
    <span className="sum">{i.amount === null ? 'بدون مبلغ' : <Riyal n={i.amount} exact />}</span>
  </>;
  return <li>{onItem ? <button className="row" onClick={() => onItem(i)}>{body}</button> : <div className="row">{body}</div>}</li>;
}
