'use client';
import { useEffect, useState } from 'react';
import { inside, range } from '@/lib/stats';
import { today as now } from '@/lib/today';
import type { Item } from '@/lib/types';
import Dashboard, { type Filter } from './Dashboard';
import { I } from './ui';

export const firstFilter = (items: Item[], today: string): Filter => {
  const custom = { from: null, to: null };
  const has = items.some((i) => i.amount !== null && inside(i, range('month', today, custom)));
  return { preset: has || !items.length ? 'month' : 'all', custom, category: null, vendor: null };
};

export default function Manager({ company, items }: { company: string; items: Item[] }) {
  const [today] = useState(now);
  const [f, set] = useState<Filter>(() => firstFilter(items, today));
  useEffect(() => { document.title = company ? `صرف ${company}` : 'ملخص الصرف'; }, [company]);
  return (
    <main className="page">
      <header className="top"><h1>ملخص الصرف</h1><button className="btn quiet" onClick={() => window.print()}><I.print />حفظ PDF</button></header>
      <Dashboard items={items} today={today} company={company} f={f} set={set} />
    </main>
  );
}
