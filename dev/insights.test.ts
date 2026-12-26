import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, bands, drivers, fixed, forecast, insights, pace, unusual, usual, type Question } from '../lib/insights';
import { baseline, monthly, side, whatIf } from '../lib/plan';
import { addDays, sum, weekday, type Counted } from '../lib/stats';

const T = '2026-12-26';
let k = 0;
const it = (spent_on: string, amount: number, vendor = 'أوبر'): Counted => ({ id: `i${++k}`, title: '', vendor, category: 'مواصلات', amount, spent_on, review: null });

test('الشهر الماضي الشاذ: المقارنة بالمعدل، وما تطلع إذا كان عادي', () => {
  const mk = (m: string, a: number): Counted[] => [1, 2, 3, 4].map((d) => ({ id: `${m}${d}`, title: 'x', vendor: 'v', category: 'c', amount: a / 4, spent_on: `${m}-0${d}`, review: null }));
  const l = [...mk('2026-08', 100), ...mk('2026-09', 100), ...mk('2026-10', 100), ...mk('2026-11', 10), ...mk('2026-12', 124)], r = { from: '2026-12-01', to: '2026-12-31' };
  assert.equal(usual(l, r, '2026-12-20')!.total, 77.5);
  const say = (x: Counted[]) => insights({ list: x.filter((i) => i.spent_on >= '2026-12'), before: x.filter((i) => i.spent_on.startsWith('2026-11')), all: x, r, today: '2026-12-20', budget: null, current: true, prevLabel: '' }).find((i) => i.id === 'usual')?.text;
  assert.match(say(l)!, /أقل من المعتاد.*أغسطس إلى نوفمبر.*أكثر منه بـ 60%/);
  assert.equal(say([...l.filter((i) => !i.spent_on.startsWith('2026-11')), ...mk('2026-11', 100)]), undefined);
});

test('تفسير الفرق يطابق الفرق بالضبط', () => {
  const now = [it(T, 30), it(T, 40), it(T, 35.5)], was = [it(T, 20), it(T, 25)];
  const d = drivers(now, was)!;
  assert.ok(Math.abs(d.volume + d.price - d.diff) < 1e-9);
  assert.equal(d.diff, 60.5);
  assert.equal(drivers(now, []), null);
});
test('التوقع: أيام الدوام فقط', () => {
  const l: Counted[] = [];
  for (let d = '2026-10-20'; d <= T; d = addDays(d, 1)) if (weekday(d) < 5) l.push(it(d, 10));
  // باقي من ديسمبر 27 إلى 31: الأحد إلى الخميس = 5 أيام دوام
  const month = sum(l.filter((i) => i.spent_on >= '2026-12-01'));
  assert.equal(forecast(l, T), month + 50);
  assert.equal(forecast(l, '2026-12-31'), null);
  assert.equal(forecast([it(T, 5)], T), null);
});
test('الغريب يحتاج 8 فواتير على الأقل', () => {
  const l = Array.from({ length: 9 }, () => it(T, 30));
  const odd = it(T, 77.1);
  assert.deepEqual(unusual([odd], [...l, odd]).map((x) => x.i.id), [odd.id]);
  assert.equal(unusual([odd], [...l.slice(0, 3), odd]).length, 0);
});
test('المصاريف الثابتة', () => {
  const l = ['2026-10-03', '2026-11-03', '2026-12-03'].map((d) => it(d, 230, 'STC'));
  assert.deepEqual(fixed(l), [{ name: 'STC', amount: 230, months: 3 }]);
  assert.equal(fixed([...l, it('2026-12-09', 230, 'STC')]).length, 0);
});
test('الخلاصة: السبب الصح، وبدون جمل إذا ما فيه بيانات', () => {
  const now = Array.from({ length: 32 }, (_, i) => it(addDays('2026-12-01', i % 24), 31)), was = Array.from({ length: 9 }, (_, i) => it(addDays('2026-11-01', i), 23.8));
  const out = insights({ list: now, before: was, all: [...now, ...was], r: { from: '2026-12-01', to: '2026-12-31' }, today: T, budget: 500, current: true, prevLabel: 'عن نفس الأيام من الشهر الماضي' });
  assert.match(out[0].text, /زاد 778 ريال.*عدد الفواتير زاد من 9 إلى 32، وكمان متوسط الفاتورة ارتفع من 23.8 إلى 31 ريال/);
  assert.match(out.find((x) => x.id === 'over')!.text, /492 ريال/);
  assert.deepEqual(insights({ list: [], before: was, all: was, r: { from: null, to: null }, today: T, budget: null, current: true, prevLabel: '' }), []);
});
test('المسار التراكمي والشرائح', () => {
  assert.deepEqual(pace([it('2026-12-01', 0.1), it('2026-12-03', 0.2)], '2026-12-01', '2026-12-04'), [0.1, 0.1, 0.3, 0.3]);
  const l = Array.from({ length: 40 }, (_, i) => it(T, 10 + i)), b = bands([...l, it(T, 500)])!;
  assert.equal(b.reduce((a, x) => a + x.count, 0), 41);
  assert.equal(b.at(-1)!.hi, Infinity);
  assert.ok(b[0].count > 0);
  assert.equal(bands(l.slice(0, 5)), null);
});
test('جواب السؤال ينحسب من الفواتير', () => {
  const l = [it('2026-11-02', 10), it('2026-11-05', 20), it('2026-12-01', 40), it('2026-11-06', 99, 'كريم')];
  const q: Question = { metric: 'total', from: '2026-11-01', to: '2026-11-30', vendor: 'أوبر', category: null, weekdays: [], min: null, max: null, group: 'none' };
  assert.equal(answer(q, l).value, 30);
  assert.equal(answer({ ...q, metric: 'average', vendor: null }, l).value, 43);
  assert.equal(answer({ ...q, metric: 'count', from: null, to: null, weekdays: [5, 6], vendor: null }, l).value, 1);
  assert.equal(answer({ ...q, metric: 'min', from: null, to: null }, l).value, 10);
  assert.deepEqual(answer({ ...q, from: null, to: null, vendor: null, group: 'month' }, l).parts.map((p) => [p.key, p.value]), [['2026-11', 129], ['2026-12', 40]]);
  assert.equal(answer({ ...q, vendor: 'زز', metric: 'max' }, l).value, 0);
});

test('خط السير الشهري يشمل الأشهر الفاضية ويعلّم الشهر الناقص', () => {
  const m = monthly([it('2026-09-10', 10), it('2026-11-02', 20), it('2026-11-05', 40)], T, 6);
  assert.deepEqual(m.map((p) => [p.key, p.total, p.count, p.partial]), [['2026-09', 10, 1, false], ['2026-10', 0, 0, false], ['2026-11', 60, 2, false], ['2026-12', 0, 0, true]]);
});
test('ماذا لو', () => {
  const l = [it('2026-08-20', 999), it('2026-09-10', 30), it('2026-09-11', 30), it('2026-10-10', 30), it('2026-11-02', 30), it('2026-12-02', 500)];
  const b = baseline(l, T)!; // أغسطس بدأ متأخر فما ينحسب، وديسمبر ما اكتمل
  assert.deepEqual([b.month, b.avg, b.names], [40, 30, ['سبتمبر', 'أكتوبر', 'نوفمبر']]);
  assert.equal(whatIf(b, 0, 0, null, []).month, 0);
  assert.ok(Math.abs(whatIf(b, -25, 0, null, []).year - 120) < 1e-9);
  assert.ok(Math.abs(whatIf({ count: 2, avg: 50 }, 0, 0, 40, [20, 80]).now - 60) < 1e-9);
  assert.equal(baseline([], T), null);
});
test('مقارنة شهرين', () => {
  const s = side([it('2026-11-02', 10), it('2026-11-02', 20), it('2026-12-01', 5)], '2026-11', T);
  assert.deepEqual([s.total, s.count, s.avg, s.active, s.days, s.top], [30, 2, 15, 1, 30, 20]);
  assert.equal(side([it('2026-12-01', 5)], '2026-12', T).days, 26);
});
