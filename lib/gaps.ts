import { median } from './insights';
import { group, sum, type Counted } from './stats';

export type Gap = { day: string; vendor: string; count: number; usual: number; amount: number; guess: number };

/** أيام فيها فواتير أقل من المعتاد لنفس الجهة: غالباً مشوار رجعة ما انرفعت فاتورته.
 *  ما نتكلم إلا إذا النمط واضح: 20 فاتورة أو أكثر، و60% من الأيام فيها العدد المعتاد أو أكثر */
export function gaps(all: Counted[], today: string, full: string[] = []): Gap[] {
  const skip = new Set(full), out: Gap[] = [];
  for (const v of group(all, (i) => i.vendor)) {
    if (!v.name || v.count < 20) continue;
    const days = group(v.items, (i) => i.spent_on), n = new Map<number, number>();
    for (const d of days) n.set(d.count, (n.get(d.count) ?? 0) + 1);
    const usual = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
    if (usual < 2 || days.length < 10 || days.filter((d) => d.count >= usual).length / days.length < 0.6) continue;
    const one = median(v.items.map((i) => i.amount));
    for (const d of days) if (d.count < usual && d.name < today && !skip.has(d.name)) out.push({ day: d.name, vendor: v.name, count: d.count, usual, amount: sum(d.items), guess: one * (usual - d.count) });
  }
  return out.sort((a, b) => b.day.localeCompare(a.day));
}
