import { median } from './insights';
import { addDays, addMonths, daysBetween, group, inside, MONTHS, sum, type Counted } from './stats';

export type Point = { key: string; name: string; total: number; count: number; avg: number; days: number; partial: boolean };

/** آخر n شهر متتالية (الشهر الفاضي يطلع صفر)، عشان خط السير ما يقفز فوق الأشهر الفاضية */
export function monthly(all: Counted[], today: string, n = 6): Point[] {
  if (!all.length) return [];
  const by = new Map(group(all, (i) => i.spent_on.slice(0, 7)).map((g) => [g.name, g]));
  const first = [...by.keys()].sort()[0], now = today.slice(0, 7), out: Point[] = [];
  for (let k = 0; k < n; k++) {
    const key = addMonths(`${now}-01`, -k).slice(0, 7);
    if (key < first) break;
    const g = by.get(key), total = g?.total ?? 0, count = g?.count ?? 0;
    out.unshift({ key, name: `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}`, total, count, avg: count ? total / count : 0, days: new Set(g?.items.map((i) => i.spent_on)).size, partial: key === now && addDays(addMonths(`${key}-01`, 1), -1) !== today });
  }
  return out;
}

/** أساس حسبة «ماذا لو»: معدل الأشهر المكتملة الأخيرة (حتى 3). الشهر الأول غالباً ناقص فنتجاهله إذا بدأ بعد يوم 5 */
export function baseline(all: Counted[], today: string) {
  const m = monthly(all, today, 13).filter((p) => !p.partial);
  if (m.length && all.length) {
    const first = all.reduce((a, i) => (i.spent_on < a ? i.spent_on : a), today);
    if (m.length > 1 && m[0].key === first.slice(0, 7) && +first.slice(8) > 5) m.shift();
  }
  const use = m.slice(-3);
  if (!use.length) return null;
  const total = use.reduce((a, p) => a + p.total, 0), count = use.reduce((a, p) => a + p.count, 0);
  return count ? { count: count / use.length, avg: total / count, month: total / use.length, names: use.map((p) => p.name.split(' ')[0]) } : null;
}

export function whatIf(b: { count: number; avg: number }, dCount: number, dAvg: number, cap: number | null, sample: number[]) {
  const was = b.count * b.avg, capped = cap === null || !sample.length ? 1 : sample.reduce((a, x) => a + Math.min(x, cap), 0) / sample.reduce((a, x) => a + x, 0);
  const now = b.count * (1 + dCount / 100) * b.avg * (1 + dAvg / 100) * capped;
  return { was, now, month: was - now, year: (was - now) * 12 };
}

export function side(all: Counted[], key: string, today: string) {
  const from = `${key}-01`, to = addDays(addMonths(from, 1), -1), l = all.filter((i) => inside(i, { from, to }));
  const end = to < today ? to : today, days = end >= from ? daysBetween(from, end) : 0, active = new Set(l.map((i) => i.spent_on)).size;
  return { key, name: `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}`, from, to: end, total: sum(l), count: l.length, avg: l.length ? sum(l) / l.length : 0, median: median(l.map((i) => i.amount)), top: Math.max(0, ...l.map((i) => i.amount)), days, active, list: l };
}
