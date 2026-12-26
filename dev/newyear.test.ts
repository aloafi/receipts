import assert from 'node:assert/strict';
import test from 'node:test';
import { gaps } from '../lib/gaps';
import { addDays, weekday, type Counted } from '../lib/stats';
import { analyze, type Filter } from '../lib/view';
import { yearly, years } from '../lib/year';

// مشوارين كل يوم دوام من أغسطس لين آخر ديسمبر، ثم أول أيام السنة الجديدة
const l: Counted[] = []; let n = 0;
for (let d = '2026-08-11'; d <= '2026-12-31'; d = addDays(d, 1)) if (weekday(d) < 5) for (let k = 0; k < 2; k++) l.push({ id: String(++n), title: 'فاتورة أوبر', vendor: 'أوبر', category: 'مواصلات', amount: 30, spent_on: d, review: null });
const f = (preset: Filter['preset']): Filter => ({ preset, custom: { from: null, to: null }, category: null, vendor: null, project: null });
const finite = (o: unknown): void => { if (typeof o === 'number') assert.ok(Number.isFinite(o), 'رقم غير صالح'); else if (o && typeof o === 'object' && !(o instanceof Set)) Object.values(o).forEach(finite); };

test('أول يناير: كل الفترات تطلع بأرقام سليمة والشهر الماضي هو ديسمبر', () => {
  for (const day of ['2027-01-01', '2027-01-03', '2027-01-31', '2027-02-01']) for (const p of ['month', 'last', 'quarter', 'year', 'all'] as const) finite(analyze(l, f(p), day, 700));
  const v = analyze(l, f('last'), '2027-01-01', null);
  assert.equal(v.month, '2026-12'); assert.equal(v.label, 'ديسمبر 2026');
  assert.equal(v.usual!.names, 'سبتمبر إلى نوفمبر');
  assert.equal(v.run[v.run.length - 1].key, '2027-01');
});

test('السنة الجديدة: 2026 تقفل كاملة، و2027 تبدأ من الصفر بدون مقارنة ناقصة', () => {
  const old = yearly(l, '2026', '2027-01-02', null);
  assert.deepEqual([old.live, old.guess, old.ahead!.next], [false, null, 2027]); assert.ok(old.months.every((m) => m.state === 'before' || m.state === 'done'));
  const all = [...l, { ...l[0], id: 'x', spent_on: '2027-01-03' }], y = yearly(all, '2027', '2027-01-03', null);
  assert.deepEqual(years(all), ['2026', '2027']); finite(y);
  assert.equal(y.total, 30); assert.equal(y.change, null);
  assert.ok(y.ahead!.total > 0); assert.equal(y.ahead!.months, 'أكتوبر إلى ديسمبر'); assert.equal(y.ahead!.next, null);
  assert.equal(yearly(l, '2026', '2026-12-26', null).ahead!.next, 2027);
  assert.equal(gaps(all, '2027-01-04').length, 1);
});
