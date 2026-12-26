'use client';
import { useState } from 'react';
import type { Gap } from '@/lib/gaps';
import { dateText, DAYS, group, money, receiptsWord, round, weekday } from '@/lib/stats';
import { monthName } from './StatementView';
import { Dialog } from './ui';

export const daysWord = (n: number) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n % 100 >= 3 && n % 100 <= 10 ? `${n} أيام` : `${n} يوم`);

/** الأيام اللي يمكن ناقصتها فواتير. للمالك فقط، وما تظهر للمدير */
export function Gaps({ list, done, onUpload, onClose }: { list: Gap[]; done: (days: string[]) => Promise<void>; onUpload: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const mark = async (d: string[]) => { setBusy(true); setErr(''); try { await done(d); } catch { setErr('ما انحفظ، جرّب مرة ثانية'); } setBusy(false); };
  const months = group(list, (g) => g.day.slice(0, 7)).sort((a, b) => b.name.localeCompare(a.name)), missing = list.reduce((a, g) => a + g.usual - g.count, 0), guess = list.reduce((a, g) => a + g.guess, 0);
  return (
    <Dialog title="أيام يمكن ناقصة" onClose={onClose}>
      {!list.length ? <p className="none">كل أيامك كاملة.</p> : <>
        <p className="lead">المعتاد عندك {receiptsWord(list[0].usual)} من {list[0].vendor} في اليوم، وهذي الأيام فيها أقل. إذا كانت كلها ناقصة، فهي {receiptsWord(missing)} بحوالي <bdi>{round(guess)}</bdi> ريال.</p>
        <div className="pair"><button className="btn main" onClick={onUpload}>ارفع الناقص</button></div>
        {months.map((m) => <section key={m.name}><h3>{monthName(m.name)}</h3><ul className="gaps">{[...m.items].sort((a, b) => b.day.localeCompare(a.day)).map((g) => <li key={g.day + g.vendor}>
          <span className="who">{DAYS[weekday(g.day)]} {dateText(g.day)}<small>{receiptsWord(g.count)} بـ {money(g.amount)} ريال{list.some((x) => x.vendor !== list[0].vendor) ? `، ${g.vendor}` : ''}</small></span>
          <button className="btn quiet" disabled={busy} onClick={() => mark([g.day])} aria-label={`${dateText(g.day)} كامل`}>كامل</button></li>)}</ul></section>)}
        {list.length > 1 && <button className="btn quiet wide" disabled={busy} onClick={() => mark(list.map((g) => g.day))}>كلها كاملة</button>}
      </>}
      {err && <p className="hint bad" role="alert">{err}</p>}
    </Dialog>
  );
}
