'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays, compact, dateText, DAYS, daysBetween, MONTHS, receiptsWord, round, weekday, type Bucket, type Counted } from '@/lib/stats';
import { Riyal } from './ui';

export function niceMax(v: number) {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v / 4));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p * 4 >= v) return m * p * 4;
  return v;
}

export function Columns({ title, data, avgLabel, avg, count, rest, wide }: { title: string; data: Bucket[]; avgLabel?: string; avg?: number; count?: boolean; rest?: ReactNode; wide?: boolean }) {
  const [on, setOn] = useState<string | null>(null);
  const val = (b: Bucket) => (count ? b.count : b.total);
  const top = count ? Math.max(4, Math.ceil(niceMax(Math.max(...data.map(val))) / 4) * 4) : niceMax(Math.max(...data.map(val), avg ?? 0));
  const peak = data.reduce((a, b) => (val(b) > val(a) ? b : a), data[0]);
  const cur = data.find((b) => b.key === on);
  const every = Math.ceil(data.length / 8);
  return (
    <section className={`chart${wide ? ' wide' : ''}`}>
      <header>
        <h2>{title}</h2>
        <p className="readout" aria-live="polite">
          {cur ? <><b>{count ? receiptsWord(cur.count) : <Riyal n={cur.total} />}</b><span>{cur.full}{count ? `، بمجموع ${round(cur.total)} ريال` : `، ${cur.count ? receiptsWord(cur.count) : 'بدون فواتير'}`}</span></>
            : rest ?? (peak && val(peak) > 0 && <><b><Riyal n={peak.total} /></b><span>الأعلى: {peak.full}</span></>)}
        </p>
      </header>
      {avg !== undefined && avg > 0 && <p className="key"><i />{avgLabel} <Riyal n={avg} /></p>}
      <div className="plot" onPointerLeave={() => setOn(null)}>
        <div className="grid" aria-hidden>{[4, 3, 2, 1, 0].map((i) => <i key={i}><bdi>{compact((top / 4) * i)}</bdi></i>)}</div>
        <div className="cols">
          {data.map((b, n) => (
            <button key={b.key} className={`col${cur ? (cur.key === b.key ? ' hot' : ' dim') : ''}`} aria-label={`${b.full}: ${round(b.total)} ريال، ${b.count} فواتير`}
              onPointerEnter={() => setOn(b.key)} onFocus={() => setOn(b.key)} onBlur={() => setOn(null)} onClick={() => setOn(b.key)}>
              <span className="track"><i style={{ height: `${Math.max(0, (val(b) / top) * 100)}%` }} /></span>
              <small><bdi>{n % every === 0 || data.length <= 8 ? b.label : ''}</bdi></small>
            </button>
          ))}
          {avg !== undefined && avg > 0 && <div className="avg" style={{ bottom: `calc(24px + (100% - 24px) * ${avg / top})` }} />}
        </div>
      </div>
    </section>
  );
}

/** مسار الصرف التراكمي: الفترة الحالية مقابل اللي قبلها، والمتوقع بخط متقطع. الزمن يمشي من اليمين لليسار */
export function Pace({ line, forecast, nowName, wasName, light }: { light?: boolean; line: { now: number[]; was: number[]; days: number; from: string; wasFrom: string }; forecast: number | null; nowName: string; wasName: string }) {
  const [at, setAt] = useState<number | null>(null);
  const { now, was, days, from } = line, n = Math.max(2, days);
  const top = Math.max(...now, ...was, forecast ?? 0, 1) * 1.08;
  const x = (i: number) => 1000 - (i / (n - 1)) * 1000, y = (v: number) => 200 - (v / top) * 200;
  const path = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const last = now.length - 1, i = at === null ? last : at;
  const monthly = days <= 31, day = (k: number) => (monthly ? `يوم ${k + 1}` : dateText(addDays(from, k)));
  return (
    <figure className={`pace${light ? ' light' : ''}`}>
      <figcaption>
        <span className="k now"><i />{nowName}<b><bdi>{i <= last ? round(now[i]) : '-'}</bdi></b></span>
        {was.length > 0 && <span className="k was"><i />{wasName}<b><bdi>{round(was[Math.min(i, was.length - 1)])}</bdi></b></span>}
        <span className="when">لين {day(i)}</span>
      </figcaption>
      <div className="pace-plot" role="img" aria-label={`الصرف التراكمي لين ${day(last)}: ${round(now[last])} ريال${was.length ? `، مقابل ${round(was[Math.min(last, was.length - 1)])} في ${wasName}` : ''}`}
        onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(n - 1, Math.round(((b.right - e.clientX) / b.width) * (n - 1))))); }} onPointerLeave={() => setAt(null)}>
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden>
          <path d={`${path(now)}L${x(last)} 200L1000 200Z`} className="fill" />
          {was.length > 0 && <path d={path(was)} className="was" />}
          {forecast !== null && last < n - 1 && <path d={`M${x(last)} ${y(now[last])}L0 ${y(forecast)}`} className="guess" />}
          <path d={path(now)} className="now" />
          {at !== null && <path d={`M${x(at)} 0V200`} className="hair" />}
        </svg>
        <i className="dot" style={{ left: `${x(Math.min(i, last)) / 10}%`, top: `${y(now[Math.min(i, last)]) / 2}%` }} />
      </div>
      <div className="pace-x" aria-hidden><span>{monthly ? '1' : dateText(from)}</span><span>{monthly ? n : dateText(addDays(from, n - 1))}</span></div>
    </figure>
  );
}

/** خط سير صغير جنب الرقم: آخر الأشهر، والشهر الحالي بلون مختلف */
export function Spark({ values, label }: { values: number[]; label: string }) {
  const top = Math.max(...values, 0.01);
  return <span className="spark" role="img" aria-label={label}>{values.map((v, i) => <i key={i} style={{ height: `${Math.max(4, (v / top) * 100)}%` }} />)}</span>;
}

const level = (v: number, max: number) => (v <= 0 ? 0 : Math.min(5, Math.ceil((v / max) * 5)));

/** تقويم الصرف: شهر واحد يطلع كتقويم فيه المبالغ، والفترات الأطول شريط أسابيع */
export function Calendar({ list, from, to, today }: { list: Counted[]; from: string; to: string; today: string }) {
  const [on, setOn] = useState<string | null>(null);
  const { by, max, weeks } = useMemo(() => {
    const m = new Map<string, { total: number; count: number }>();
    for (const i of list) { const d = m.get(i.spent_on) ?? { total: 0, count: 0 }; d.total = Math.round((d.total + i.amount) * 100) / 100; d.count++; m.set(i.spent_on, d); }
    const v = [...m.values()].map((d) => d.total).sort((a, b) => a - b), w: string[] = [];
    const start = addDays(to, -52 * 7) > from ? addDays(to, -52 * 7) : from; // الأطول من سنة نعرض آخر سنة منه
    for (let d = addDays(start, -weekday(start)); d <= to; d = addDays(d, 7)) w.push(d);
    return { by: m, max: v[Math.floor((v.length - 1) * 0.95)] || 1, weeks: w };
  }, [list, from, to]);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { if (strip.current) strip.current.scrollLeft = -strip.current.scrollWidth; }, [weeks]);
  const one = daysBetween(from, to) <= 31, long = weeks.length > 52, busy = [...by].sort((a, b) => b[1].total - a[1].total)[0];
  const cur = on ? { d: on, ...(by.get(on) ?? { total: 0, count: 0 }) } : { d: busy[0], ...busy[1] };
  const cell = (d: string) => {
    if (d < from || d > to) return <i key={d} className="off" />;
    const x = by.get(d);
    return <button key={d} className={`${d > today && !x ? 'soon' : `l${level(x?.total ?? 0, max)}`}${on === d ? ' on' : ''}`} onPointerEnter={() => setOn(d)} onFocus={() => setOn(d)} onClick={() => setOn(d)} aria-label={`${dateText(d)}: ${x ? `${round(x.total)} ريال` : 'بدون صرف'}`}>{one && <><span>{+d.slice(8)}</span>{x && <b><bdi>{round(x.total)}</bdi></b>}</>}</button>;
  };
  return (
    <section className="chart">
      <header><h2>تقويم الصرف{long ? ' آخر سنة' : ''}</h2><p className="readout" aria-live="polite"><b><Riyal n={cur.total} /></b><span>{on ? '' : 'الأعلى: '}{DAYS[weekday(cur.d)]} {dateText(cur.d)}{cur.count ? `، ${receiptsWord(cur.count)}` : ''}</span></p></header>
      {one ? (
        <div className="month-grid" onPointerLeave={() => setOn(null)}>
          {DAYS.map((d) => <small key={d}>{d.replace('ال', '')}</small>)}
          {weeks.flatMap((w) => Array.from({ length: 7 }, (_, k) => cell(addDays(w, k))))}
        </div>
      ) : (
        <div className="heat" onPointerLeave={() => setOn(null)}>
          <div className="heat-days" aria-hidden><small />{DAYS.map((d, k) => <small key={d}>{k % 2 === 0 ? d.replace('ال', '') : ''}</small>)}</div>
          <div ref={strip} className="heat-in" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(12px, 26px))` }}>
            {weeks.map((w, n) => { const m = addDays(w, 6).slice(5, 7), first = n === 0 ? weeks.length < 4 || addDays(weeks[3] ?? w, 6).slice(5, 7) === m : addDays(weeks[n - 1], 6).slice(5, 7) !== m; return <div key={w}><small>{first ? MONTHS[+m - 1] : ''}</small>{Array.from({ length: 7 }, (_, k) => cell(addDays(w, k)))}</div>; })}
          </div>
        </div>
      )}
      <p className="legend" aria-hidden>أقل<i className="l1" /><i className="l2" /><i className="l3" /><i className="l4" /><i className="l5" />أكثر</p>
    </section>
  );
}
