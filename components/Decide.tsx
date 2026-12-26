'use client';
import { useMemo, useState } from 'react';
import { drivers } from '@/lib/insights';
import { baseline, monthly, side, whatIf } from '@/lib/plan';
import { addDays, addMonths, money, receiptsWord, round, type Counted } from '@/lib/stats';
import { pace } from '@/lib/insights';
import { Pace } from './charts';
import { Riyal } from './ui';

/** مقارنة أي شهرين */
export function Compare({ all, today }: { all: Counted[]; today: string }) {
  const months = useMemo(() => monthly(all, today, 60).filter((m) => m.count).reverse(), [all, today]);
  const [a, setA] = useState(months[0]?.key ?? ''), [b, setB] = useState(months[1]?.key ?? '');
  if (months.length < 2) return null;
  const has = (k: string, d: number) => (months.some((m) => m.key === k) ? k : months[d].key);
  const A = side(all, has(a, 0), today), B = side(all, has(b, 1), today), d = drivers(A.list, B.list);
  const end = (k: string) => addDays(addMonths(`${k}-01`, 1), -1);
  const line = { now: pace(A.list, A.from, A.to), was: pace(B.list, B.from, B.to), days: Math.max(+end(A.key).slice(8), +end(B.key).slice(8)), from: A.from, wasFrom: B.from };
  const rows: [string, number, number, boolean][] = [['المجموع', A.total, B.total, true], ['عدد الفواتير', A.count, B.count, false], ['متوسط الفاتورة', A.avg, B.avg, true], ['أعلى فاتورة', A.top, B.top, true], ['أيام فيها صرف', A.active, B.active, false]];
  const Pick = ({ v, set, label }: { v: string; set: (k: string) => void; label: string }) => <select value={v} onChange={(e) => set(e.target.value)} aria-label={label}>{months.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}</select>;
  return (
    <section className="chart decide">
      <header><h2>قارن شهرين</h2></header>
      <div className="versus"><Pick v={A.key} set={setA} label="الشهر الأول" /><span>مقابل</span><Pick v={B.key} set={setB} label="الشهر الثاني" /></div>
      {A.key === B.key ? <p className="none">اختر شهرين مختلفين.</p> : <>
        <Pace light line={line} forecast={null} nowName={A.name} wasName={B.name} />
        <table>
          <thead><tr><th /><th>{A.name.split(' ')[0]}</th><th>{B.name.split(' ')[0]}</th><th>الفرق</th></tr></thead>
          <tbody>{rows.map(([n, x, y, m]) => <tr key={n}><td>{n}</td><td><b>{round(x)}</b></td><td>{round(y)}</td><td>{x === y ? 'نفسه' : <>{x > y ? '▲' : '▼'} <bdi>{m ? round(Math.abs(x - y)) : Math.abs(x - y)}</bdi></>}</td></tr>)}</tbody>
        </table>
        {d && Math.abs(d.diff) >= 1 && <p className="rest">عدد الفواتير {d.volume >= 0 ? 'رفع' : 'نزّل'} الصرف <bdi>{round(Math.abs(d.volume))}</bdi> ريال، وقيمة الفاتورة {d.price >= 0 ? 'رفعته' : 'نزّلته'} <bdi>{round(Math.abs(d.price))}</bdi>.</p>}
        {A.days < +end(A.key).slice(8) && <p className="rest">{A.name.split(' ')[0]} ما اكتمل، مضى منه {A.days} يوم.</p>}
      </>}
    </section>
  );
}

const Slider = ({ label, value, set, min, max, step, text }: { label: string; value: number; set: (n: number) => void; min: number; max: number; step: number; text: string }) => {
  // التلوين من نقطة «بدون تغيير» لين المؤشر
  const pos = ((value - min) / (max - min)) * 100, zero = min < 0 ? (-min / (max - min)) * 100 : 100;
  return (
  <label className="slider"><span>{label}<b>{text}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(+e.target.value)} aria-valuetext={text} style={{ ['--a' as string]: `${Math.min(pos, zero)}%`, ['--b' as string]: `${Math.max(pos, zero)}%` }} /></label>
  );
};

/** ماذا لو: يجرب المدير قرار ويشوف أثره بالشهر والسنة */
export function WhatIf({ all, today }: { all: Counted[]; today: string }) {
  const b = useMemo(() => baseline(all, today), [all, today]);
  const sample = useMemo(() => all.slice(-400).map((i) => i.amount).filter((x) => x > 0).sort((x, y) => x - y), [all]);
  const lo = sample.length ? Math.ceil(sample[Math.floor(sample.length / 2)] / 5) * 5 : 0, hi = sample.length ? Math.max(lo + 10, Math.ceil(sample[sample.length - 1] / 5) * 5) : 0, step = Math.max(1, Math.round((hi - lo) / 40)), off = lo + Math.ceil((hi - lo) / step) * step;
  const [n, setN] = useState(0), [p, setP] = useState(0), [cap, setCap] = useState<number | null>(null);
  if (!b || sample.length < 8) return null;
  const r = whatIf(b, n, p, cap, sample), pc = (x: number) => (x === 0 ? 'بدون تغيير' : `${x > 0 ? 'زيادة' : 'أقل'} ${Math.abs(x)}%`), idle = n === 0 && p === 0 && cap === null;
  return (
    <section className="chart decide">
      <header><h2>ماذا لو</h2>{!idle && <button className="link" onClick={() => { setN(0); setP(0); setCap(null); }}>رجّعها</button>}</header>
      <p className="basis">محسوبة على معدل {b.names.length > 1 ? `${b.names[0]} إلى ${b.names[b.names.length - 1]}` : b.names[0]}: {receiptsWord(Math.round(b.count))} بالشهر، بمتوسط <bdi>{round(b.avg)}</bdi> ريال.</p>
      <Slider label="عدد الفواتير" value={n} set={setN} min={-50} max={50} step={5} text={pc(n)} />
      <Slider label="قيمة الفاتورة" value={p} set={setP} min={-50} max={50} step={5} text={pc(p)} />
      <Slider label="حد أعلى للفاتورة" value={cap ?? off} set={(x) => setCap(x >= off ? null : x)} min={lo} max={off} step={step} text={cap === null ? 'بدون حد' : `${cap} ريال`} />
      <div className="outcome" aria-live="polite">
        <div><span>الصرف بالشهر</span><b><Riyal n={r.now} /></b>{!idle && <small>بدل <bdi>{round(r.was)}</bdi></small>}</div>
        <div className={r.year >= 0 ? 'good' : 'bad'}><span>{r.year >= 0 ? 'التوفير بالسنة' : 'الزيادة بالسنة'}</span><b><Riyal n={Math.abs(r.year)} /></b>{idle && <small>حرّك المؤشرات</small>}</div>
      </div>
      {cap !== null && <p className="rest">الحد الأعلى يحسب إن أي فاتورة فوق <bdi>{money(cap)}</bdi> ريال تنزل للحد نفسه.</p>}
    </section>
  );
}
