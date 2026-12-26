'use client';
import { useEffect, useMemo, useState } from 'react';
import { today as now } from '@/lib/today';
import type { Item } from '@/lib/types';
import { analyze, type Filter } from '@/lib/view';
import Dashboard, { firstFilter } from './Dashboard';
import Export from './Export';
import { Report, usePrint } from './Report';
import { I } from './ui';

export default function Manager({ company, budget, items }: { company: string; budget: number | null; items: Item[] }) {
  const [today] = useState(now);
  const [f, set] = useState<Filter>(() => firstFilter(items, today));
  const [out, setOut] = useState(false);
  const p = usePrint();
  const v = useMemo(() => analyze(items, f, today, budget), [items, f, today, budget]);
  useEffect(() => { document.title = company ? `صرف ${company}` : 'ملخص الصرف'; }, [company]);
  return (
    <main className="page guest">
      <header className="top"><h1>ملخص الصرف</h1><button className="btn quiet" onClick={() => setOut(true)}><I.share />تصدير</button></header>
      <Dashboard items={items} today={today} company={company} budget={budget} f={f} set={set} />
      {out && <Export v={v} items={items} company={company} today={today} link={null} print={p.print} files={false} onClose={() => setOut(false)} />}
      {p.on && <Report v={v} company={company} today={today} />}
    </main>
  );
}
