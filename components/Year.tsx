'use client';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { dateText, fixed2, money, receiptsWord, round, type Counted } from '@/lib/stats';
import { yearly, years, type Year as Data } from '@/lib/year';
import { Columns } from './charts';
import { I, Riyal, Row } from './ui';
import type { Item } from '@/lib/types';


/** السنة على صفحة: كل ربع سطر، وكل شهر خانة تحتها شريط بطول صرفه */
export function Year({ all, today, budget, onMonth, onItem, print }: { all: Counted[]; today: string; budget: number | null; onMonth: (key: string) => void; onItem?: (i: Item) => void; print: (year: string) => void }) {
  const list = useMemo(() => years(all), [all]), [pick, setPick] = useState<string | null>(null);
  const year = pick && list.includes(pick) ? pick : list.includes(today.slice(0, 4)) ? today.slice(0, 4) : list[list.length - 1] ?? today.slice(0, 4), at = list.indexOf(year);
  const y = useMemo(() => yearly(all, year, today, budget), [all, year, today, budget]);
  if (!all.length) return <p className="none">ما فيه فواتير للحين.</p>;
  return (
    <div className="year">
      <section className="hero">
        <div className="hero-main">
          <div className="hero-when"><button className="icon" aria-label="السنة السابقة" disabled={at <= 0} onClick={() => setPick(list[at - 1])}><I.more className="flip" /></button><p>سنة {year}</p><button className="icon" aria-label="السنة التالية" disabled={at >= list.length - 1} onClick={() => setPick(list[at + 1])}><I.more /></button></div>
          <p className="total"><Riyal n={y.total} /></p>
          {y.change !== null && Math.abs(y.change) >= 0.5 ? <p className={`delta ${y.change > 0 ? 'more' : 'less'}`}>{y.change > 0 ? '▲' : '▼'} <bdi>{Math.round(Math.abs(y.change))}%</bdi> {y.change > 0 ? 'أكثر' : 'أقل'} عن {y.live ? 'نفس الفترة من ' : ''}{+year - 1}</p> : <p className="delta">{y.live ? 'من أول السنة لليوم' : 'صرف السنة كاملة'}</p>}
        </div>
        {y.bars.length > 1 && <figure className="hero-bars big-only" aria-hidden>{y.bars.map((b) => { const h = `${(b.total / y.peak) * 100}%`; return <div key={b.key}><span><i style={{ height: h }} />{b.total > 0 && <b style={{ bottom: h }}><bdi>{round(b.total)}</bdi></b>}</span><small>{b.label}</small></div>; })}</figure>}
        {y.count > 0 && <dl className="refs">
          {y.guess !== null && <div><dt>المتوقع نهاية السنة</dt><dd><Riyal n={y.guess} /></dd></div>}
          <div><dt>المتوسط الشهري</dt><dd><Riyal n={y.avg.month} /></dd></div>
          {y.ahead ? <div><dt>{y.ahead.next ? `سنة ${y.ahead.next} على نفس المعدل` : '12 شهر على نفس المعدل'}</dt><dd><Riyal n={y.ahead.total} /></dd></div> : <div><dt>عدد الفواتير</dt><dd><bdi>{round(y.count)}</bdi></dd></div>}
        </dl>}
      </section>
      <div className="year-desk">
        <div>
        <section className="paper quarters">
          <header><h2>الأرباع والأشهر</h2><button className="btn quiet" onClick={() => print(year)}><I.print />تقرير السنة</button></header>
          {y.quarters.map((q) => <div key={q.name} className="quarter">
            <p><b>{q.name}</b><span>{q.count ? <><Riyal n={q.total} />، {receiptsWord(q.count)}</> : q.months.every((m) => m.state === 'next') ? 'ما بدأ' : 'بدون فواتير'}</span></p>
            {q.count > 0 && <div>{q.months.map((m) => { const over = budget !== null && m.total > budget; return <button key={m.key} className={over ? 'over' : ''} style={{ ['--w' as string]: `${(m.total / y.peak) * 100}%` }} disabled={!m.count} onClick={() => onMonth(m.key)} aria-label={`${m.name}: ${m.count ? `${round(m.total)} ريال، ${receiptsWord(m.count)}${over ? '، تجاوز الميزانية' : ''}` : 'بدون فواتير'}`}>
              <span>{m.name}</span><b>{m.count ? <bdi>{round(m.total)}</bdi> : '-'}</b>{over && <I.warn width={16} height={16} />}</button>; })}</div>}
          </div>)}
          {y.over.length > 0 && <p className="key"><I.warn width={16} height={16} />تجاوز الميزانية الشهرية <bdi>{money(budget!)}</bdi></p>}
        </section>
          {y.count > 0 && <section className="chart"><header><h2>أكبر فواتير السنة</h2></header><ul className="rows">{y.top.slice(0, 5).map((i) => <Row key={i.id} i={i} onItem={onItem} />)}</ul></section>}
        </div>
        <div>
          {y.ahead && <section className="chart plan"><header><h2>{y.ahead.next ? `ميزانية ${y.ahead.next}` : 'خطة السنة'}</h2></header>
            <table><tbody>{([['نفس المعدل', 1], ['أقل 10%', 0.9], ['أقل 20%', 0.8]] as const).map(([n, k]) => <tr key={n}><td>{n}</td><td><b>{round(y.ahead!.total * k)}</b> بالسنة</td><td>{round((y.ahead!.total * k) / 12)} بالشهر</td><td>{k < 1 ? `توفر ${round(y.ahead!.total * (1 - k))}` : ''}</td></tr>)}</tbody></table>
            <p className="rest">محسوبة على معدل {y.ahead.months}: <bdi>{round(y.ahead.total / 12)}</bdi> ريال بالشهر.</p></section>}
          {y.facts.length > 0 && <section className="brief"><h2>خلاصة السنة</h2><ul>{y.facts.map((t) => <li key={t} className="fact"><I.note /><p>{t}</p></li>)}</ul></section>}
        </div>
      </div>
    </div>
  );
}

/** التقرير السنوي A4 */
export function YearReport({ y, company, today }: { y: Data; company: string; today: string }) {
  const stats: [string, string][] = [['عدد الفواتير', String(y.count)], ['المتوسط الشهري', `${round(y.avg.month)} ريال`], ['متوسط الفاتورة', `${round(y.avg.receipt)} ريال`], ...(y.high ? [['أعلى شهر', `${y.high.name}، ${round(y.high.total)}`] as [string, string]] : []), ...(y.guess !== null ? [['المتوقع نهاية السنة', `${round(y.guess)} ريال`] as [string, string]] : []), ...(y.ahead?.next ? [[`سنة ${y.ahead.next} على نفس المعدل`, `${round(y.ahead.total)} ريال`] as [string, string]] : [])];
  const share = (n: number) => `${y.total ? Math.round((n / y.total) * 100) : 0}%`;
  const dims = [['المشروع', y.projects, 'بدون مشروع'], ['الجهة', y.vendors, 'بدون جهة'], ['النوع', y.cats, 'أخرى']].filter((d) => (d[1] as Data['cats']).length > 1) as [string, Data['cats'], string][];
  return createPortal(
    <article className="report year-report">
      <header><div><h1>التقرير السنوي {y.year}</h1><p>{company}</p></div><dl><dt>الفترة</dt><dd>{y.live ? `من أول السنة إلى ${dateText(today)}` : `سنة ${y.year}`}</dd><dt>تاريخ التقرير</dt><dd>{dateText(today)}</dd></dl></header>
      <section className="r-top"><div className="r-total"><span>مجموع الصرف</span><b><bdi>{money(y.total)}</bdi> <small>ريال</small></b>{y.change !== null && Math.abs(y.change) >= 0.5 && <p>{y.change > 0 ? '▲' : '▼'} <bdi>{Math.round(Math.abs(y.change))}%</bdi> {y.change > 0 ? 'أكثر' : 'أقل'} عن {+y.year - 1}</p>}</div><dl className="r-stats">{stats.map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl></section>
      {y.facts.length > 0 && <section><h2>الخلاصة</h2><ul className="r-brief">{y.facts.map((t) => <li key={t}>{t}</li>)}</ul></section>}
      {y.bars.length > 1 && <Columns title="الصرف كل شهر" data={y.bars} />}
      <section className="r-quarters"><h2>الأرباع</h2><table><thead><tr><th>الربع</th><th>الشهر الأول</th><th>الثاني</th><th>الثالث</th><th>الفواتير</th><th>المجموع</th></tr></thead><tbody>{y.quarters.filter((q) => q.count).map((q) => <tr key={q.name}><td><b>{q.name}</b></td>{q.months.map((m) => <td key={m.key}>{m.name}: {m.count ? fixed2(m.total) : '-'}</td>)}<td>{q.count}</td><td><b>{fixed2(q.total)}</b></td></tr>)}</tbody><tfoot><tr><td colSpan={4}>المجموع</td><td>{y.count}</td><td>{fixed2(y.total)}</td></tr></tfoot></table></section>
      <div className="r-second">
        {dims.length > 0 && <div className="r-dims">{dims.map(([n, l, none]) => <section key={n}><h2>حسب {n}</h2><table><tbody>{l.slice(0, 12).map((g) => <tr key={g.name}><td>{g.name || none}</td><td>{g.count}</td><td><b>{fixed2(g.total)}</b></td><td>{share(g.total)}</td></tr>)}</tbody></table></section>)}</div>}
        <section><h2>أكبر الفواتير</h2><table><thead><tr><th>#</th><th>التاريخ</th><th>الفاتورة</th><th>الجهة</th><th>المبلغ</th></tr></thead><tbody>{y.top.map((i, n) => <tr key={i.id}><td>{n + 1}</td><td>{dateText(i.spent_on)}</td><td>{i.title}</td><td>{i.vendor}</td><td>{fixed2(i.amount)}</td></tr>)}</tbody></table>
          {y.verified > 0 && <p className="r-note">{y.verified === y.count ? `كل المبالغ (${y.count}) مطابقة للملفات الأصلية.` : `${y.verified} من ${y.count} مبلغ مطابق للملفات الأصلية.`}</p>}</section>
        <div className="r-sign"><p>إعداد</p><p>اعتماد</p></div>
      </div>
    </article>, document.body);
}
