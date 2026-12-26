import type { Item } from './types';

export type Range = { from: string | null; to: string | null };
export type Preset = 'month' | 'last' | 'quarter' | 'year' | 'all' | 'custom';
export const PRESETS: [Preset, string][] = [['month', 'هذا الشهر'], ['last', 'الشهر الماضي'], ['quarter', 'آخر 3 أشهر'], ['year', 'هذه السنة'], ['all', 'الكل'], ['custom', 'فترة محددة']];

export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => iso(new Date(+utc(s) + n * 864e5));
export const daysBetween = (a: string, b: string) => Math.round((+utc(b) - +utc(a)) / 864e5) + 1;
export function addMonths(s: string, n: number) {
  const [y, m, d] = s.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
}
const monthEnd = (s: string) => addDays(addMonths(`${s.slice(0, 7)}-01`, 1), -1);

export function range(p: Preset, today: string, custom: Range): Range {
  const first = `${today.slice(0, 7)}-01`;
  if (p === 'month') return { from: first, to: monthEnd(today) };
  if (p === 'last') return { from: addMonths(first, -1), to: addDays(first, -1) };
  if (p === 'quarter') return { from: addMonths(first, -2), to: monthEnd(today) };
  if (p === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  if (p === 'custom') return custom.from && custom.to && custom.from > custom.to ? { from: custom.to, to: custom.from } : custom;
  return { from: null, to: null };
}

/** إذا الفترة شهر كامل بالضبط ترجع مفتاحه 2026-11، عشان نعامله كشهر حتى لو جاء من «فترة محددة» */
export const monthKey = (r: Range) => (r.from && r.to && r.from.endsWith('-01') && r.to === monthEnd(r.from) ? r.from.slice(0, 7) : null);

/** الفترة السابقة بنفس عدد الأيام اللي مضت، عشان ما نقارن نص شهر بشهر كامل */
export function previous(p: Preset, r: Range, today: string): { range: Range; label: string } | null {
  if (!r.from || !r.to || p === 'all') return null;
  const end = r.to < today ? r.to : today;
  if (end < r.from) return null;
  const partial = end < r.to;
  if (p === 'month') return { range: { from: addMonths(r.from, -1), to: partial ? addMonths(end, -1) : addDays(r.from, -1) }, label: partial ? 'عن نفس الأيام من الشهر الماضي' : 'عن الشهر الماضي' };
  if (p === 'last') return { range: { from: addMonths(r.from, -1), to: addDays(r.from, -1) }, label: 'عن الشهر اللي قبله' };
  if (p === 'quarter') return { range: { from: addMonths(r.from, -3), to: partial ? addMonths(end, -3) : addDays(r.from, -1) }, label: 'عن الأشهر الثلاثة اللي قبلها' };
  if (p === 'year') return { range: { from: addMonths(r.from, -12), to: addMonths(end, -12) }, label: 'عن نفس الفترة من السنة الماضية' };
  const n = daysBetween(r.from, end);
  return { range: { from: addDays(r.from, -n), to: addDays(r.from, -1) }, label: 'عن الفترة اللي قبلها' };
}

export type Counted = Item & { amount: number; spent_on: string };
export const counted = (i: Item): i is Counted => i.amount !== null && i.spent_on !== null;
export const inside = (i: Item, r: Range) => i.spent_on !== null && (!r.from || i.spent_on >= r.from) && (!r.to || i.spent_on <= r.to);

// نجمع بالهللات عشان ما تطلع كسور غريبة
export const sum = (l: { amount: number }[]) => l.reduce((a, b) => a + Math.round(b.amount * 100), 0) / 100;

export function group<T extends { amount: number }>(l: T[], key: (t: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of l) { const k = key(x); const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); }
  return [...m].map(([name, items]) => ({ name, items, count: items.length, total: sum(items) })).sort((a, b) => b.total - a.total || b.count - a.count);
}

export type Bucket = { key: string; label: string; full: string; total: number; count: number };
export type Unit = 'day' | 'week' | 'month';

export function trend(l: Counted[], r: Range, today: string): { unit: Unit; buckets: Bucket[] } {
  if (!l.length) return { unit: 'day', buckets: [] };
  const dates = l.map((i) => i.spent_on).sort();
  const full = r.from ?? dates[0];
  let to = r.to ?? dates[dates.length - 1];
  if (to > today) to = dates[dates.length - 1] > today ? dates[dates.length - 1] : today;
  const span = daysBetween(full, to);
  // الفترات الطويلة تبدأ من أول فاتورة، عشان الأشهر الفاضية قبلها ما تنزّل المتوسط
  const from = span > 31 && full < dates[0] ? dates[0] : full;
  const unit: Unit = span <= 31 ? 'day' : span <= 100 ? 'week' : 'month';
  const start = (d: string) => unit === 'day' ? d : unit === 'week' ? addDays(d, -utc(d).getUTCDay()) : `${d.slice(0, 7)}-01`;
  const next = (d: string) => unit === 'day' ? addDays(d, 1) : unit === 'week' ? addDays(d, 7) : addMonths(d, 1);
  const buckets: Bucket[] = [];
  const at = new Map<string, Counted[]>();
  for (const i of l) { const k = start(i.spent_on); (at.get(k) ?? at.set(k, []).get(k)!).push(i); }
  const years = from.slice(0, 4) !== to.slice(0, 4);
  for (let d = start(from); d <= to && buckets.length < 400; d = next(d)) {
    const x = at.get(d) ?? [], [y, m, day] = d.split('-').map(Number);
    buckets.push({
      key: d, total: sum(x), count: x.length,
      label: unit === 'month' ? MONTHS[m - 1] : unit === 'week' ? `${day}/${m}` : String(day),
      full: unit === 'month' ? `${MONTHS[m - 1]} ${y}` : unit === 'week' ? `أسبوع ${day} ${MONTHS[m - 1]}${years ? ` ${y}` : ''}` : `${DAYS[utc(d).getUTCDay()]} ${day} ${MONTHS[m - 1]}`,
    });
  }
  return { unit, buckets };
}

export function averages(l: Counted[], r: Range, today: string) {
  if (!l.length) return { receipt: 0, day: 0, month: 0, months: 0 };
  const dates = l.map((i) => i.spent_on).sort();
  const last = dates[dates.length - 1], end = r.to ?? last;
  const to = end > today ? (last > today ? last : today) : end;
  const full = r.from ?? dates[0];
  const from = daysBetween(full, to) > 31 && full < dates[0] ? dates[0] : full;
  const total = sum(l);
  const months = (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + +to.slice(5, 7) - +from.slice(5, 7) + 1;
  return { receipt: total / l.length, day: total / Math.max(1, daysBetween(from, to)), month: total / months, months };
}

export const weekday = (d: string) => utc(d).getUTCDay();

/** يلقى الفواتير اللي تشبه بعضها: نفس الجهة والتاريخ والمبلغ، أو نفس رقم الفاتورة */
export function duplicates(items: Item[]): Set<string> {
  const seen = new Map<string, Item>(), out = new Set<string>();
  for (const i of [...items].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''))) {
    if (!counted(i)) continue;
    const keys = [`${i.vendor}|${i.spent_on}|${i.amount}`];
    if (i.receipt_no) keys.push(`#${i.vendor}|${i.receipt_no}|${i.amount}`);
    let hit = false;
    for (const k of keys) {
      const o = seen.get(k);
      // وقتين مختلفين = رحلتين مختلفات (مثلاً مشوار الروحة والرجعة)
      if (o && !(k[0] !== '#' && o.spent_time && i.spent_time && o.spent_time !== i.spent_time)
          && !(k[0] !== '#' && o.receipt_no && i.receipt_no && o.receipt_no !== i.receipt_no)) hit = true;
      if (!o) seen.set(k, i);
    }
    if (hit && !i.dup_ok) out.add(i.id);
  }
  return out;
}

export const money = (n: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
export const fixed2 = (n: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
export const round = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: n !== 0 && Math.abs(n) < 100 ? 1 : 0 }).format(n);
export const compact = (n: number) => (Math.abs(n) >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e4 ? `${+(n / 1e3).toFixed(1)}K` : round(n));
export const receiptsWord = (n: number) => (n === 1 ? 'فاتورة واحدة' : n === 2 ? 'فاتورتين' : n % 100 >= 3 && n % 100 <= 10 ? `${n} فواتير` : `${n} فاتورة`);
export const daysWord = (n: number) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n % 100 >= 3 && n % 100 <= 10 ? `${n} أيام` : `${n} يوم`);
export const notesWord = (n: number) => (n === 1 ? 'ملاحظة واحدة' : n === 2 ? 'ملاحظتين' : n % 100 >= 3 && n % 100 <= 10 ? `${n} ملاحظات` : `${n} ملاحظة`);
export const dateText = (d: string) => { const [y, m, day] = d.split('-').map(Number); return `${day} ${MONTHS[m - 1]} ${y}`; };
