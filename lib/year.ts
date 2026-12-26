import { forecast, unusual } from './insights';
import { baseline } from './plan';
import { addDays, addMonths, averages, dateText, group, inside, money, MONTHS, round, sum, type Bucket, type Counted } from './stats';

const Q = ['الربع الأول', 'الربع الثاني', 'الربع الثالث', 'الربع الرابع'];
const riyal = (n: number) => `${round(n)} ريال`;
export const years = (all: Counted[]) => [...new Set(all.map((i) => i.spent_on.slice(0, 4)))].sort();

/** أرقام سنة كاملة: الأشهر والأرباع والمتوقع والمقارنة. الشاشة وتقرير PDF يقرون من هنا */
export function yearly(all: Counted[], year: string, today: string, budget: number | null) {
  const r = { from: `${year}-01-01`, to: `${year}-12-31` }, list = all.filter((i) => inside(i, r)), total = sum(list), now = today.slice(0, 7), live = year === today.slice(0, 4);
  const first = all.reduce((a, i) => (i.spent_on < a ? i.spent_on : a), '9999').slice(0, 7), by = new Map(group(list, (i) => i.spent_on.slice(0, 7)).map((g) => [g.name, g]));
  const months = MONTHS.map((name, k) => {
    const key = `${year}-${String(k + 1).padStart(2, '0')}`, g = by.get(key), end = addDays(addMonths(`${key}-01`, 1), -1);
    return { key, name, total: g?.total ?? 0, count: g?.count ?? 0, state: key < first ? 'before' as const : key === now && end !== today ? 'now' as const : key > now ? 'next' as const : 'done' as const };
  });
  const quarters = Q.map((name, k) => { const m = months.slice(k * 3, k * 3 + 3); return { name, months: m, total: sum(m.map((x) => ({ amount: x.total }))), count: m.reduce((a, x) => a + x.count, 0), whole: m.every((x) => x.state === 'done') }; });
  // شهر البداية إذا بدأ بعد يوم 5 ناقص، والشهر الحالي ناقص: يصلح يكون الأعلى إذا تجاوز الكل، وما يصلح يكون الأقل
  const begun = all.reduce((a, i) => (i.spent_on < a ? i.spent_on : a), '9999'), done = months.filter((m) => m.state === 'done' && m.count > 0 && !(m.key === first && +begun.slice(8) > 5)), high = done.length > 1 ? months.reduce((a, b) => (b.total > a.total ? b : a)) : null, low = done.length > 1 ? done.reduce((a, b) => (b.total < a.total ? b : a)) : null;

  // المتوقع لنهاية السنة: اللي انصرف + باقي هذا الشهر + معدل آخر الأشهر المكتملة لكل شهر باقي
  const base = baseline(all, today), left = live ? 12 - +today.slice(5, 7) : 0, month = live ? forecast(all, today) : null, spent = months.find((m) => m.key === now)?.total ?? 0;
  const guess = live && base && (left > 0 || month !== null) ? total + (month !== null ? Math.max(0, month - spent) : 0) + left * base.month : null;

  // للتخطيط: كم تكلف 12 شهر كاملة على معدل آخر الأشهر المكتملة
  const fresh = +year === +today.slice(0, 4) - 1 && today.slice(5, 7) <= '03', ahead = (live || fresh) && base ? { total: base.month * 12, months: base.names.length > 1 ? `${base.names[0]} إلى ${base.names[base.names.length - 1]}` : base.names[0], next: fresh || today.slice(5, 7) >= '10' ? +year + 1 : null } : null;

  const last = String(+year - 1), had = all.filter((i) => inside(i, { from: `${last}-01-01`, to: live ? addMonths(today, -12) : `${last}-12-31` })), was = sum(had);
  // ما نقارن بسنة ما بدأ تسجيلها إلا في نصها
  const fair = first <= `${last}-01`, change = fair && was > 0 ? ((total - was) / was) * 100 : null;
  const over = budget ? months.filter((m) => m.total > budget) : [], vendors = group(list, (i) => i.vendor), projects = group(list, (i) => i.project ?? ''), cats = group(list, (i) => i.category);

  const facts: string[] = [];
  if (high && low && high !== low) facts.push(`أعلى شهر ${high.name}${high.state === 'now' ? ' لين اليوم' : ''} بـ ${riyal(high.total)}، وأقل شهر ${low.name} بـ ${riyal(low.total)}.`);
  const full = quarters.filter((q) => q.whole), a = full[full.length - 1], b = full[full.length - 2];
  if (a && b && b.total > 0 && Math.abs(a.total - b.total) / b.total >= 0.05) facts.push(`${a.name} ${a.total > b.total ? 'أكثر' : 'أقل'} من ${b.name} بـ ${Math.round((Math.abs(a.total - b.total) / b.total) * 100)}%.`);
  if (budget) facts.push(over.length ? `تجاوزنا الميزانية الشهرية (${money(budget)}) في ${over.map((m) => m.name).join(' و')}.` : `كل الأشهر ضمن الميزانية الشهرية (${money(budget)}).`);
  if (vendors.length > 1 && vendors[0].name && total > 0) facts.push(`${Math.round((vendors[0].total / total) * 100)}% من صرف السنة على ${vendors[0].name}.`);
  if (projects.length > 1) { const p = projects.find((x) => x.name); if (p) facts.push(`أكبر مشروع ${p.name} بـ ${riyal(p.total)}.`); }
  const odd = unusual(list, all).length; if (odd > 0) facts.push(`${odd === 1 ? 'فاتورة واحدة' : odd === 2 ? 'فاتورتين' : odd <= 10 ? `${odd} فواتير` : `${odd} فاتورة`} أعلى من ضعف المعتاد.`);
  const start = list.reduce((x, i) => (i.spent_on < x ? i.spent_on : x), '9999');
  if (list.length && first === start.slice(0, 7) && start > `${year}-01-31`) facts.push(`أول فاتورة مسجلة ${dateText(start)}، فأرقام السنة تبدأ من هناك.`);

  const avg = averages(list, r, today);
  return { year, live, list, total, count: list.length, months, quarters, high, low, guess, ahead, change, was, over, vendors, projects, cats, facts, avg, verified: list.filter((i) => i.verified).length,
    top: [...list].sort((x, y) => y.amount - x.amount).slice(0, 10), peak: Math.max(...months.map((m) => m.total), 1),
    bars: months.filter((m) => m.state !== 'before').map((m): Bucket => ({ key: m.key, label: m.name, full: `${m.name} ${year}`, total: m.total, count: m.count })) };
}
export type Year = ReturnType<typeof yearly>;
