'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { today as now } from '@/lib/today';
import type { Item, Project } from '@/lib/types';
import { analyze, type Filter } from '@/lib/view';
import Dashboard, { firstFilter } from './Dashboard';
import Export from './Export';
import Present from './Present';
import { Report, usePrint } from './Report';
import { I } from './ui';
import { YearReport } from './Year';
import { counted } from '@/lib/stats';
import { yearly } from '@/lib/year';

export default function Manager({ company, budget, items, projects, look }: { look?: string[]; projects: Project[]; company: string; budget: number | null; items: Item[] }) {
  const [today] = useState(now);
  const [f, set] = useState<Filter>(() => firstFilter(items, today));
  const [out, setOut] = useState(false);
  const [show, setShow] = useState(false);
  const endShow = useCallback(() => setShow(false), []);
  const p = usePrint();
  const v = useMemo(() => analyze(items, f, today, budget), [items, f, today, budget]);
  useEffect(() => { document.title = company ? `صرف ${company}` : 'ملخص الصرف'; }, [company]);
  return (
    <main className="page guest">
      <header className="top"><h1>ملخص الصرف</h1><div className="tools"><button className="btn quiet" onClick={() => setShow(true)}><I.play />عرض</button><button className="btn quiet" onClick={() => setOut(true)}><I.share />تصدير</button></div></header>
      <Dashboard items={items} today={today} company={company} budget={budget} f={f} set={set} projects={projects} onYear={p.print} prefs={look} />
      {out && <Export v={v} items={items} company={company} today={today} link={null} print={p.print} files={false} onClose={() => setOut(false)} />}
      {show && <Present v={v} company={company} onClose={endShow} />}
      {p.on && (p.year ? <YearReport y={yearly(items.filter(counted), p.year, today, budget)} company={company} today={today} /> : <Report v={v} company={company} today={today} />)}
    </main>
  );
}
