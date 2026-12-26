import { round } from './stats';

export type Verdict = { tone: 'good' | 'watch' | 'bad' | 'flat'; text: string };

/** وش سبب الفرق عن المعدل: عدد الفواتير أو قيمتها */
export function reason(count: number, usualCount: number, avg: number, usualAvg: number): string | null {
  if (!count || !usualCount || !usualAvg) return null;
  const v = (count - usualCount) * (avg + usualAvg) / 2, p = (avg - usualAvg) * (count + usualCount) / 2;
  if (Math.abs(v + p) < usualCount * usualAvg * 0.1) return null;
  return Math.abs(v) >= Math.abs(p) ? `السبب عدد الفواتير: ${count}، والمعدل ${round(usualCount)}.` : `السبب قيمة الفاتورة: ${round(avg)} ريال، والمعدل ${round(usualAvg)}.`;
}

/** الحكم في جملة: الميزانية أول، ثم المعدل المعتاد، ثم الفترة السابقة */
export function verdict(o: { total: number; budget: number | null; forecast: number | null; usual: number | null; change: number | null; prevLabel: string }): Verdict {
  const { total, budget, forecast, usual } = o;
  if (budget) {
    if (total > budget) return { tone: 'bad', text: `تجاوزنا الميزانية بـ ${round(total - budget)} ريال` };
    if (forecast !== null && forecast > budget) return { tone: 'watch', text: `ماشيين نتجاوز الميزانية بـ ${round(forecast - budget)} ريال` };
    return { tone: 'good', text: `ضمن الميزانية، وباقي ${round(budget - total)} ريال` };
  }
  if (usual) {
    const p = Math.round(((total - usual) / usual) * 100);
    return Math.abs(p) < 10 ? { tone: 'flat', text: 'قريب من المعدل' } : { tone: p > 0 ? 'watch' : 'good', text: `${p > 0 ? 'أعلى' : 'أقل'} من المعدل بـ ${Math.abs(p)}%` };
  }
  if (o.change !== null && Math.abs(o.change) >= 1) return { tone: o.change > 0 ? 'watch' : 'good', text: `${o.change > 0 ? 'أكثر' : 'أقل'} بـ ${Math.min(999, Math.round(Math.abs(o.change)))}% ${o.prevLabel}` };
  return { tone: 'flat', text: 'مجموع الصرف' };
}
