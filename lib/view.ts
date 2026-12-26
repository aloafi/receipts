import { forecast, insights, pace, unusual, usual } from './insights';
import { monthly as byMonth } from './plan';
import { reason, verdict } from './verdict';
import { addDays, addMonths, averages, counted, dateText, DAYS, daysBetween, group, inside, money, monthKey, MONTHS, previous, range, receiptsWord, round, sum, trend, weekday, type Bucket, type Counted, type Preset, type Range } from './stats';
import type { Item } from './types';

export type Filter = { preset: Preset; custom: Range; category: string | null; vendor: string | null; project: string | null };
export const matches = (i: Item, f: Filter) => (f.category === null || i.category === f.category) && (f.vendor === null || i.vendor === f.vendor) && (f.project === null || (i.project ?? '') === f.project);

/** ينقل الفلتر لشهر معيّن، ويرجع لـ«هذا الشهر» و«الشهر الماضي» إذا كان واحد منهم */
export function toMonth(f: Filter, key: string, today: string): Filter {
  const now = today.slice(0, 7), last = addMonths(`${now}-01`, -1).slice(0, 7);
  if (key === now) return { ...f, preset: 'month' };
  if (key === last) return { ...f, preset: 'last' };
  return { ...f, preset: 'custom', custom: { from: `${key}-01`, to: addDays(addMonths(`${key}-01`, 1), -1) } };
}

export function periodLabel(f: Filter, r: Range, today: string, list: Counted[]) {
  if (monthKey(r) && r.from) return `${MONTHS[+r.from.slice(5, 7) - 1]} ${r.from.slice(0, 4)}`;
  if (f.preset === 'year') return `سنة ${today.slice(0, 4)}`;
  if (r.from && r.to) return r.from === r.to ? dateText(r.from) : `${dateText(r.from)} إلى ${dateText(r.to)}`;
  if (!list.length) return 'كل الفترات';
  const d = list.map((i) => i.spent_on).sort();
  return `${dateText(d[0])} إلى ${dateText(d[d.length - 1])}`;
}

/** مؤشر مع مرجعه: المعدل إذا عندنا أشهر كافية، وإلا الفترة السابقة */
export type Kpi = { id: string; name: string; now: number; ref: number | null; refName: string; money: boolean; trail: number[] };

export type Dim = { id: 'project' | 'category' | 'vendor' | 'month' | 'week'; name: string; rows: { key: string; name: string; total: number; count: number }[] };

/** كل أرقام الملخص من مكان واحد، عشان الشاشة وتقرير PDF ونص واتساب يطلعون نفس الأرقام دائماً */
export function analyze(items: Item[], f: Filter, today: string, budget: number | null) {
  const all = items.filter(counted).filter((i) => matches(i, f));
  const r = range(f.preset, today, f.custom), list = all.filter((i) => inside(i, r));
  const month = monthKey(r), kind = month ? (month === today.slice(0, 7) ? 'month' : 'last') : f.preset;
  const prev = previous(kind, r, today), before = prev ? all.filter((i) => inside(i, prev.range)) : [];
  const total = sum(list), was = sum(before), plain = f.category === null && f.vendor === null && f.project === null;
  const current = kind === 'month' && plain, monthly = plain && month !== null;
  const wd = group(list, (i) => String(weekday(i.spent_on)));
  const months = group(list, (i) => i.spent_on.slice(0, 7)).sort((a, b) => b.name.localeCompare(a.name));
  const weeks = group(list, (i) => addDays(i.spent_on, -weekday(i.spent_on))).sort((a, b) => b.name.localeCompare(a.name));

  const dims: Dim[] = [
    { id: 'project' as const, name: 'المشروع', rows: group(list, (i) => i.project ?? '').map((g) => ({ ...g, key: g.name, name: g.name || 'بدون مشروع' })) },
    { id: 'category' as const, name: 'النوع', rows: group(list, (i) => i.category).map((g) => ({ ...g, key: g.name })) },
    { id: 'vendor' as const, name: 'الجهة', rows: group(list, (i) => i.vendor).map((g) => ({ ...g, key: g.name, name: g.name || 'بدون جهة' })) },
    { id: 'month' as const, name: 'الشهر', rows: months.map((g) => ({ ...g, key: g.name, name: `${MONTHS[+g.name.slice(5) - 1]} ${g.name.slice(0, 4)}` })) },
    { id: 'week' as const, name: 'الأسبوع', rows: months.length > 2 ? [] : weeks.map((g) => ({ ...g, key: g.name, name: weekName(g.name, r) })) },
  ].filter((d) => d.rows.length > 1);

  const std = usual(all, r, today), run = byMonth(all, today, 6), next = plain ? forecast(all, today) : null;
  let line: { now: number[]; was: number[]; days: number; from: string; wasFrom: string; name: string } | null = null;
  if (r.from && r.to && list.length && prev?.range.from) {
    const end = r.to < today ? r.to : today, wasTo = addDays(r.from, -1);
    if (daysBetween(r.from, r.to) >= 7 && end >= r.from) {
      const w = all.filter((i) => inside(i, { from: prev.range.from, to: wasTo }));
      line = { now: pace(list.filter((i) => i.spent_on <= end), r.from, end), was: w.length ? pace(w, prev.range.from!, wasTo) : [], days: Math.max(daysBetween(r.from, r.to), w.length ? daysBetween(prev.range.from!, wasTo) : 0), from: r.from, wasFrom: prev.range.from!, name: month ? MONTHS[+addMonths(`${month}-01`, -1).slice(5, 7) - 1] : 'السابقة' };
      // خط المعدل: متوسط المسار اليومي لنفس الأشهر اللي ينحسب منها المعدل
      if (std && month) {
        const paths = std.months.map((m) => pace(all.filter((i) => i.spent_on.startsWith(m.key)), `${m.key}-01`, addDays(addMonths(`${m.key}-01`, 1), -1))), n = daysBetween(r.from, r.to);
        line = { ...line, days: n, name: 'المعدل', was: Array.from({ length: n }, (_, d) => paths.reduce((a, p) => a + p[Math.min(d, p.length - 1)], 0) / paths.length) };
      }
    }
  }
  const days = (l: Counted[]) => new Set(l.map((i) => i.spent_on)).size, many = std?.months.length ?? 0;
  const old = std ? std.months.flatMap((m) => m.list) : before, div = std ? many : 1, refName = std ? 'المعدل' : 'السابق', oldDays = std ? std.months.reduce((a, m) => a + days(m.list), 0) : days(before), has = old.length > 0;
  const kpis: Kpi[] = [
    { id: 'count', name: 'الفواتير', now: list.length, ref: has ? old.length / div : null, money: false, trail: run.map((p) => p.count) },
    { id: 'receipt', name: 'متوسط الفاتورة', now: list.length ? total / list.length : 0, ref: has ? sum(old) / old.length : null, money: true, trail: run.map((p) => p.avg) },
    { id: 'days', name: 'أيام فيها صرف', now: days(list), ref: has ? oldDays / div : null, money: false, trail: run.map((p) => p.days) },
    { id: 'active', name: 'متوسط يوم الصرف', now: list.length ? total / days(list) : 0, ref: has ? sum(old) / oldDays : null, money: true, trail: run.map((p) => (p.days ? p.total / p.days : 0)) },
  ].map((k) => ({ ...k, refName }));
  const withVat = list.filter((i) => i.vat);
  const soon = current ? forecast(all, today) : null;
  return {
    why: std && list.length ? reason(list.length, old.length / div, total / list.length, old.length ? sum(old) / old.length : 0) : null,
    usual: std, run, next, kpis, verdict: verdict({ total, budget: monthly ? budget : null, forecast: soon, usual: std?.total ?? null, change: was > 0 ? ((total - was) / was) * 100 : null, prevLabel: prev?.label ?? '' }),
    month, plain, r, list, all, prev, before, total, was, change: was > 0 ? ((total - was) / was) * 100 : null, label: periodLabel(f, r, today, list),
    avg: averages(list, r, today), prevAvg: before.length ? was / before.length : null,
    dims, vendors: group(list, (i) => i.vendor), months, t: trend(list, r, today), line,
    week: DAYS.map((d, i): Bucket => { const g = wd.find((x) => x.name === String(i)); return { key: String(i), label: d.replace('ال', ''), full: d, total: g?.total ?? 0, count: g?.count ?? 0 }; }),
    top: [...list].sort((a, b) => b.amount - a.amount).slice(0, 5), odd: new Set(unusual(list, all).map((x) => x.i.id)),
    budget: monthly ? budget : null, forecast: soon,
    vat: { total: sum(withVat.map((i) => ({ amount: i.vat! }))), count: withVat.length },
    verified: list.filter((i) => i.verified).length,
    // الحكم والسبب يغنون عن جملة المقارنة بالشهر اللي قبله
    insights: insights({ list, before, all, r, today, budget: monthly ? budget : null, current, prevLabel: prev?.label ?? '' }).filter((x) => !std || (x.id !== 'why' && x.id !== 'usual')),
  };
}
export type View = ReturnType<typeof analyze>;

function weekName(start: string, r: Range) {
  const a = r.from && r.from > start ? r.from : start, end = addDays(start, 6), b = r.to && r.to < end ? r.to : end;
  const [, ma, da] = a.split('-').map(Number), [, mb, db] = b.split('-').map(Number);
  return ma === mb ? `${da} إلى ${db} ${MONTHS[mb - 1]}` : `${da} ${MONTHS[ma - 1]} إلى ${db} ${MONTHS[mb - 1]}`;
}

export function summaryText(v: View, company: string, link: string | null) {
  const l = [
    `*ملخص الصرف${company ? ` | ${company}` : ''}*`, v.label, '',
    `المجموع: *${money(v.total)} ريال*`,
    v.verdict.text === 'مجموع الصرف' ? '' : `${v.verdict.text}${v.why ? `. ${v.why}` : ''}`,
    `الفواتير: ${v.list.length}، والمتوسط ${round(v.avg.receipt)} ريال`,
    v.budget ? `الميزانية: ${money(v.budget)} ريال، ${v.total <= v.budget ? `والمتبقي ${money(Math.round((v.budget - v.total) * 100) / 100)}` : `والتجاوز ${money(Math.round((v.total - v.budget) * 100) / 100)}`}` : '',
    v.forecast ? `المتوقع نهاية الشهر: ${round(v.forecast)} ريال تقريباً` : '',
    v.insights.length ? '\nأهم الملاحظات:' : '', ...v.insights.slice(0, 4).map((i) => `• ${i.text}`),
    link ? `\nالتفاصيل: ${link}` : '',
  ];
  return l.filter((x, i) => x !== '' || i === 2).join('\n');
}
export { receiptsWord };
