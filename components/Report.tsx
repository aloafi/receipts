'use client';
import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { dateText, fixed2, money, round } from '@/lib/stats';
import type { View } from '@/lib/view';
import { Columns } from './charts';

/** تقرير A4 رسمي. يظهر عند الطباعة أو حفظ PDF فقط */
export function Report({ v, company, today }: { v: View; company: string; today: string }) {
  const list = [...v.list].sort((a, b) => a.spent_on.localeCompare(b.spent_on)), vat = v.vat.count > 0, many = v.vendors.length > 1, proj = list.some((i) => i.project);
  const stats: [string, string, string][] = [
    ...v.kpis.map((k): [string, string, string] => [k.name, k.money ? `${round(k.now)} ريال` : round(k.now), k.ref === null ? '' : `${k.refName} ${round(k.ref)}`]),
    ...(v.forecast !== null ? [['المتوقع نهاية الشهر', `${round(v.forecast)} ريال`, ''] as [string, string, string]] : v.avg.months > 1 ? [['المتوسط الشهري', `${round(v.avg.month)} ريال`, ''] as [string, string, string]] : []),
    ...(v.budget ? [[v.total <= v.budget ? 'باقي الميزانية' : 'تجاوز الميزانية', `${money(Math.round(Math.abs(v.budget - v.total) * 100) / 100)} ريال`, `من ${money(v.budget)}`] as [string, string, string]] : v.usual ? [['المعدل لنفس الأيام', `${round(v.usual.total)} ريال`, v.usual.names] as [string, string, string]] : v.top[0] ? [['أعلى فاتورة', `${round(v.top[0].amount)} ريال`, ''] as [string, string, string]] : []),
  ];
  return createPortal(
    <article className="report">
      <header><div><h1>تقرير الصرف</h1><p>{company}</p></div><dl><dt>الفترة</dt><dd>{v.label}</dd><dt>تاريخ التقرير</dt><dd>{dateText(today)}</dd></dl></header>
      <section className="r-top">
        <div className="r-total"><span>مجموع الصرف</span><b><bdi>{money(v.total)}</bdi> <small>ريال</small></b><p className="r-call">{v.verdict.text}</p>{v.why && <p>{v.why}</p>}</div>
        <dl className="r-stats">{stats.map(([k, x, n]) => <div key={k}><dt>{k}</dt><dd>{x}</dd>{n && <dd className="r-ref">{n}</dd>}</div>)}</dl>
      </section>
      {v.insights.length > 0 && <section><h2>الخلاصة</h2><ul className="r-brief">{v.insights.map((i) => <li key={i.id}>{i.text}</li>)}</ul></section>}
      {v.t.buckets.length > 1 && <Columns title={v.t.unit === 'day' ? 'الصرف كل يوم' : v.t.unit === 'week' ? 'الصرف كل أسبوع' : 'الصرف كل شهر'} data={v.t.buckets} />}
      {v.month && v.run.length > 1 && <Columns title={`آخر ${v.run.length} أشهر`} data={v.run.map((p) => ({ key: p.key, label: p.name.split(' ')[0], full: p.name, total: p.total, count: p.count }))} />}
      <div className="r-dims">{v.dims.slice(0, 2).map((d) => (
        <section key={d.id}><h2>حسب {d.name}</h2><table><tbody>{d.rows.slice(0, 10).map((x) => <tr key={x.key}><td>{x.name}</td><td>{x.count}</td><td><b>{fixed2(x.total)}</b></td><td>{v.total ? Math.round((x.total / v.total) * 100) : 0}%</td></tr>)}</tbody></table></section>
      ))}</div>
      <section className="r-list">
        <h2>كشف الفواتير</h2>
        <table>
          <thead><tr><th>#</th><th>التاريخ</th><th>الفاتورة</th>{many && <th>الجهة</th>}{proj && <th>المشروع</th>}<th>المبلغ</th>{vat && <th>الضريبة</th>}<th>مطابقة</th></tr></thead>
          <tbody>{list.map((i, n) => <tr key={i.id}><td>{n + 1}</td><td>{dateText(i.spent_on)}</td><td>{i.title}</td>{many && <td>{i.vendor}</td>}{proj && <td>{i.project}</td>}<td>{fixed2(i.amount)}</td>{vat && <td>{i.vat ? fixed2(i.vat) : ''}</td>}<td>{i.verified ? '✓' : ''}</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={3 + +many + +proj}>المجموع ({list.length})</td><td>{fixed2(v.total)}</td>{vat && <td>{fixed2(v.vat.total)}</td>}<td>{v.verified || ''}</td></tr></tfoot>
        </table>
        {v.verified > 0 && <p className="r-note">علامة ✓ تعني إن المبلغ مطابق لرمز الفاتورة الضريبية أو للنص المكتوب في ملفها الأصلي.</p>}
        <div className="r-sign"><p>إعداد</p><p>اعتماد</p></div>
      </section>
    </article>, document.body);
}

/** يجهز التقرير قبل أي طباعة، سواء من الزر أو من المتصفح */
export function usePrint() {
  const [on, setOn] = useState(false), [year, setYear] = useState<string | null>(null);
  useEffect(() => {
    const h = () => flushSync(() => setOn(true));
    addEventListener('beforeprint', h);
    return () => removeEventListener('beforeprint', h);
  }, []);
  const print = (y?: string) => { flushSync(() => { setOn(true); setYear(typeof y === 'string' ? y : null); }); setTimeout(() => window.print(), 80); };
  return { on, year, print };
}
