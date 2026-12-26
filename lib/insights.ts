import { addDays, addMonths, counted, dateText, DAYS, daysBetween, daysWord, group, inside, monthKey, MONTHS, receiptsWord, round, sum, weekday, type Counted, type Range } from './stats';
import type { Item } from './types';

/** كل جملة هنا محسوبة بمعادلة من الفواتير نفسها، مو من الذكاء الاصطناعي */
export type Insight = { id: string; tone: 'up' | 'down' | 'watch' | 'fact'; text: string; ids?: string[] };

export const median = (l: number[]) => { const a = [...l].sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : 0; };
const riyal = (n: number) => `${round(n)} ريال`;
const isWeekend = (d: string) => weekday(d) === 5 || weekday(d) === 6;

/** الفرق بين فترتين = فرق سببه عدد الفواتير + فرق سببه متوسط الفاتورة. المجموع يطابق الفرق بالضبط */
export function drivers(now: Counted[], before: Counted[]) {
  const a = sum(now), b = sum(before), na = now.length, nb = before.length;
  if (!na || !nb) return null;
  const pa = a / na, pb = b / nb;
  return { diff: a - b, volume: (na - nb) * ((pa + pb) / 2), price: (pa - pb) * ((na + nb) / 2), na, nb, pa, pb };
}

/** توقع نهاية الشهر: لكل يوم باقي نحط متوسط نفس اليوم من آخر 8 أسابيع، لأن الجمعة غير الأحد */
export function forecast(all: Counted[], today: string): number | null {
  const first = `${today.slice(0, 7)}-01`, end = addDays(addMonths(first, 1), -1);
  const month = all.filter((i) => i.spent_on >= first && i.spent_on <= today);
  if (today >= end) return null;
  const past = all.filter((i) => i.spent_on <= today);
  if (!past.length) return null;
  const oldest = past.reduce((m, i) => (i.spent_on < m ? i.spent_on : m), today);
  const from = addDays(today, -55) > oldest ? addDays(today, -55) : oldest;
  const span = daysBetween(from, today);
  if (span < 14 || past.filter((i) => i.spent_on >= from).length < 5) return null;
  const by = Array(7).fill(0), n = Array(7).fill(0);
  for (let d = from; d <= today; d = addDays(d, 1)) n[weekday(d)]++;
  for (const i of past) if (i.spent_on >= from) by[weekday(i.spent_on)] += i.amount;
  let rest = 0;
  for (let d = addDays(today, 1); d <= end; d = addDays(d, 1)) rest += n[weekday(d)] ? by[weekday(d)] / n[weekday(d)] : 0;
  return sum(month) + rest;
}

/** فاتورة غريبة = أعلى من ضعف المعتاد لنفس الجهة، بشرط يكون عندنا 8 فواتير منها على الأقل */
export function unusual(list: Counted[], all: Counted[]) {
  const med = new Map<string, number>();
  for (const g of group(all, (i) => i.vendor)) if (g.count >= 8) med.set(g.name, median(g.items.map((i) => i.amount)));
  return list.filter((i) => (med.get(i.vendor) ?? 0) > 0 && i.amount >= 2 * med.get(i.vendor)!).map((i) => ({ i, usual: med.get(i.vendor)!, times: i.amount / med.get(i.vendor)! })).sort((a, b) => b.times - a.times);
}

/** اشتراك = فاتورة وحدة كل شهر من نفس الجهة بمبلغ شبه ثابت لثلاثة أشهر أو أكثر */
export function fixed(all: Counted[]) {
  return group(all, (i) => i.vendor).filter((g) => g.name).flatMap((g) => {
    const m = group(g.items, (i) => i.spent_on.slice(0, 7));
    if (m.length < 3 || m.some((x) => x.count > 1)) return [];
    const mid = median(g.items.map((i) => i.amount));
    return g.items.every((i) => Math.abs(i.amount - mid) <= mid * 0.05) ? [{ name: g.name, amount: mid, months: m.length }] : [];
  });
}

/** معدل نفس الأيام في آخر الأشهر المكتملة (حتى 6)، بدون شهر البداية الناقص */
export function usual(all: Counted[], r: Range, today: string) {
  const key = monthKey(r);
  if (!key) return null;
  const begun = all.reduce((a, i) => (i.spent_on < a ? i.spent_on : a), '9999'), day = +(r.to! < today ? r.to! : today).slice(8), l: { key: string; total: number; list: Counted[] }[] = [];
  for (let k = 1; k <= 6; k++) {
    const m = addMonths(`${key}-01`, -k).slice(0, 7);
    if (m < begun.slice(0, 7) || (m === begun.slice(0, 7) && +begun.slice(8) > 5)) break;
    const list = all.filter((i) => i.spent_on.startsWith(m) && +i.spent_on.slice(8) <= day);
    l.push({ key: m, total: sum(list), list });
  }
  if (l.length < 3) return null;
  const total = l.reduce((a, x) => a + x.total, 0) / l.length, nm = (k: string) => MONTHS[+k.slice(5) - 1];
  return total > 0 ? { total, months: l, names: `${nm(l[l.length - 1].key)} إلى ${nm(l[0].key)}` } : null;
}

export function insights(o: { list: Counted[]; before: Counted[]; all: Counted[]; r: Range; today: string; budget: number | null; current: boolean; prevLabel: string }): Insight[] {
  const { list, before, all, today, budget } = o, out: Insight[] = [];
  const n = list.length, total = sum(list);
  if (!n) return out;

  const d = drivers(list, before);
  if (d && nonTrivial(d.diff, sum(before)) && before.length >= 3) {
    const more = d.diff > 0, vol = Math.abs(d.volume) >= Math.abs(d.price);
    const same = Math.sign(d.volume) === Math.sign(d.price);
    const count = `عدد الفواتير ${d.na > d.nb ? 'زاد' : 'نزل'} من ${d.nb} إلى ${d.na}`, price = `متوسط الفاتورة ${d.pa > d.pb ? 'ارتفع' : 'نزل'} من ${round(d.pb)} إلى ${round(d.pa)} ريال`;
    const main = vol ? count : price, side = vol ? price : count;
    const minor = Math.min(Math.abs(d.volume), Math.abs(d.price)) < Math.abs(d.diff) * 0.1;
    out.push({ id: 'why', tone: more ? 'up' : 'down', text: `الصرف ${more ? 'زاد' : 'نزل'} ${riyal(Math.abs(d.diff))} ${o.prevLabel}. السبب الأكبر إن ${main}${minor ? '' : same ? `، وكمان ${side}` : `، مع إن ${side}`}.` });
  }

  // الشهر الماضي غير معتاد؟ النسبة عنه تخدع، فنعطي المقارنة بالمعدل
  const u = usual(all, o.r, today);
  if (u && before.length && Math.abs(sum(before) - u.total) > u.total * 0.35) {
    const p = Math.round(((total - u.total) / u.total) * 100);
    out.push({ id: 'usual', tone: 'watch', text: `انتبه، الشهر اللي قبله كان ${sum(before) < u.total ? 'أقل' : 'أعلى'} من المعتاد. معدل ${u.names} لنفس الأيام ${riyal(u.total)}، والصرف الحين ${Math.abs(p) < 5 ? 'قريب منه' : `${p > 0 ? 'أكثر' : 'أقل'} منه بـ ${Math.abs(p)}%`}.` });
  }

  if (o.current && budget) {
    const f = forecast(all, today);
    if (total > budget) out.push({ id: 'over', tone: 'up', text: `تجاوزنا الميزانية بـ ${riyal(total - budget)}.` });
    else if (f && f > budget) out.push({ id: 'risk', tone: 'watch', text: `إذا استمر الصرف كذا، نتجاوز الميزانية بحوالي ${riyal(f - budget)} نهاية الشهر.` });
  }

  const odd = unusual(list, all);
  if (odd.length === 1) out.push({ id: 'odd', tone: 'watch', ids: [odd[0].i.id], text: `فاتورة ${riyal(odd[0].i.amount)} يوم ${dateText(odd[0].i.spent_on)} أعلى من المعتاد بـ ${odd[0].times.toFixed(1)} مرة. المعتاد ${riyal(odd[0].usual)}.` });
  else if (odd.length > 1) out.push({ id: 'odd', tone: 'watch', ids: odd.map((x) => x.i.id), text: `${receiptsWord(odd.length)} أعلى من ضعف المعتاد، أكبرها ${riyal(odd[0].i.amount)} يوم ${dateText(odd[0].i.spent_on)}.` });

  const we = list.filter((i) => isWeekend(i.spent_on));
  if (n >= 10 && we.length && we.length / n < 0.2) out.push({ id: 'weekend', tone: 'watch', ids: we.map((i) => i.id), text: `${receiptsWord(we.length)} في الجمعة والسبت بمجموع ${riyal(sum(we))}، والباقي في أيام الدوام.` });

  const days = group(list, (i) => i.spent_on).sort((a, b) => b.count - a.count);
  if (days[0].count >= 4 && days[0].count >= 2 * (n / days.length)) out.push({ id: 'busy', tone: 'watch', ids: days[0].items.map((i) => i.id), text: `${receiptsWord(days[0].count)} في يوم واحد: ${dateText(days[0].name)}، بمجموع ${riyal(days[0].total)}.` });

  const end = o.r.to && o.r.to < today ? o.r.to : today, from = o.r.from ?? days.reduce((a, x) => (x.name < a ? x.name : a), today), span = daysBetween(from, end);
  if (n >= 10 && span >= 14 && days.length < span * 0.8 && n / days.length >= 1.3) out.push({ id: 'active', tone: 'fact', text: `الصرف في ${daysWord(days.length)} من ${span}، بمتوسط ${riyal(total / days.length)} لليوم اللي فيه صرف.` });

  const vendors = group(list, (i) => i.vendor).filter((g) => g.name);
  if (vendors.length > 1 && total > 0 && vendors[0].total / total >= 0.4) out.push({ id: 'lead', tone: 'fact', text: `${Math.round((vendors[0].total / total) * 100)}% من الصرف على ${vendors[0].name}.` });
  if (o.r.from) {
    const old = new Set(all.filter((i) => i.spent_on < o.r.from!).map((i) => i.vendor));
    const fresh = vendors.filter((g) => !old.has(g.name));
    if (old.size && fresh.length) out.push({ id: 'new', tone: 'fact', ids: fresh.flatMap((g) => g.items.map((i) => i.id)), text: `${fresh.length === 1 ? 'جهة جديدة' : `${fresh.length} جهات جديدة`} أول مرة نصرف عليها: ${fresh.slice(0, 3).map((g) => g.name).join('، ')}${fresh.length > 3 ? ' وغيرها' : ''}.` });
  }

  const fx = fixed(all);
  if (fx.length) out.push({ id: 'fixed', tone: 'fact', text: `مصاريف ثابتة كل شهر: ${fx.slice(0, 3).map((x) => `${x.name} ${riyal(x.amount)}`).join('، ')}.` });

  const months = group(list, (i) => i.spent_on.slice(0, 7));
  if (months.length >= 3) {
    const lo = months[months.length - 1], nm = (k: string) => MONTHS[+k.slice(5) - 1];
    out.push({ id: 'range', tone: 'fact', text: `أعلى شهر ${nm(months[0].name)} (${riyal(months[0].total)}) وأقل شهر ${nm(lo.name)} (${riyal(lo.total)}).` });
  }
  if (n >= 10) {
    const wd = group(list, (i) => String(weekday(i.spent_on)));
    out.push({ id: 'day', tone: 'fact', text: `يوم ${DAYS[+wd[0].name]} هو الأعلى صرفاً: ${riyal(wd[0].total)} من ${receiptsWord(wd[0].count)}.` });
  }
  return out.slice(0, 6);
}
const nonTrivial = (diff: number, base: number) => Math.abs(diff) >= Math.max(1, base * 0.03);

/** المجموع التراكمي يوم بيوم، للمقارنة بين فترتين على نفس المحور */
export function pace(l: Counted[], from: string, to: string) {
  const at = new Map<string, number>();
  for (const i of l) at.set(i.spent_on, (at.get(i.spent_on) ?? 0) + Math.round(i.amount * 100));
  const out: number[] = [];
  let t = 0;
  for (let d = from; d <= to && out.length < 800; d = addDays(d, 1)) out.push((t += at.get(d) ?? 0) / 100);
  return out;
}

/** توزيع الفواتير على شرائح سعرية بأرقام مدوّرة */
export function bands(l: Counted[]) {
  const a = l.map((i) => i.amount).filter((x) => x > 0).sort((x, y) => x - y);
  if (a.length < 8) return null;
  const hi = a[Math.floor(a.length * 0.95)], raw = hi / 6, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  const k = Math.max(2, Math.ceil(hi / step));
  const b = Array.from({ length: k + 1 }, (_, i) => ({ lo: i * step, hi: i === k ? Infinity : (i + 1) * step, count: 0, total: 0 }));
  for (const x of a) { const i = Math.min(k, Math.floor(x / step)); b[i].count++; b[i].total += Math.round(x * 100); }
  const first = b.findIndex((x) => x.count);
  return b.filter((x, i) => i >= first && (i < k || x.count)).map((x) => ({ ...x, total: x.total / 100 }));
}

export type Question = {
  metric: 'total' | 'count' | 'average' | 'max' | 'min' | 'vat' | 'unknown'; from: string | null; to: string | null; vendor: string | null; category: string | null; project?: string | null;
  weekdays: number[]; min: number | null; max: number | null; group: 'none' | 'day' | 'week' | 'month' | 'vendor' | 'category' | 'project' | 'weekday';
};

/** الذكاء يفهم السؤال فقط، والجواب ينحسب هنا من الفواتير */
export function answer(q: Question, items: Item[]) {
  const l = items.filter(counted).filter((i) => inside(i, q) && (!q.vendor || i.vendor === q.vendor) && (!q.category || i.category === q.category) && (!q.project || i.project === q.project)
    && (!q.weekdays.length || q.weekdays.includes(weekday(i.spent_on))) && (q.min === null || i.amount >= q.min) && (q.max === null || i.amount <= q.max));
  const sorted = [...l].sort((a, b) => b.amount - a.amount), total = sum(l);
  const of = (x: Counted[]) => q.metric === 'count' ? x.length : q.metric === 'average' ? (x.length ? sum(x) / x.length : 0) : q.metric === 'max' ? Math.max(0, ...x.map((i) => i.amount)) : q.metric === 'min' ? Math.min(...x.map((i) => i.amount))
    : q.metric === 'vat' ? sum(x.filter((i) => i.vat).map((i) => ({ amount: i.vat! }))) : sum(x);
  const start = (d: string) => addDays(d, -weekday(d));
  const key: Record<string, (i: Counted) => string> = { day: (i) => i.spent_on, week: (i) => start(i.spent_on), month: (i) => i.spent_on.slice(0, 7), vendor: (i) => i.vendor || 'بدون جهة', category: (i) => i.category, project: (i) => i.project || 'بدون مشروع', weekday: (i) => String(weekday(i.spent_on)) };
  const name = (k: string) => q.group === 'month' ? `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}` : q.group === 'weekday' ? DAYS[+k] : q.group === 'week' ? `أسبوع ${dateText(k)}` : q.group === 'day' ? dateText(k) : k;
  const parts = q.group === 'none' ? [] : group(l, key[q.group]).map((g) => ({ key: g.name, name: name(g.name), value: of(g.items), count: g.count }))
    .sort((a, b) => (q.group === 'month' || q.group === 'week' || q.group === 'day' ? a.key.localeCompare(b.key) : b.value - a.value));
  const M = { total: 'مجموع الصرف', count: 'عدد الفواتير', average: 'متوسط الفاتورة', max: 'أعلى فاتورة', min: 'أقل فاتورة', vat: 'الضريبة المكتوبة في الفواتير', unknown: '' }[q.metric];
  const scope = [
    q.project ? `مشروع ${q.project}` : '', q.vendor, q.category, q.weekdays.length ? `أيام ${q.weekdays.map((d) => DAYS[d]).join(' و')}` : '',
    q.min !== null && q.max !== null ? `بين ${round(q.min)} و${round(q.max)} ريال` : q.min !== null ? `من ${round(q.min)} ريال وفوق` : q.max !== null ? `${round(q.max)} ريال وأقل` : '',
    q.from && q.to ? (q.from === q.to ? dateText(q.from) : `${dateText(q.from)} إلى ${dateText(q.to)}`) : q.from ? `من ${dateText(q.from)}` : q.to ? `إلى ${dateText(q.to)}` : 'كل الفترات',
  ].filter(Boolean).join('، ');
  return { label: M, scope, value: l.length ? of(l) : 0, money: q.metric !== 'count', count: l.length, total, parts, list: q.metric === 'min' ? sorted.reverse() : sorted };
}
