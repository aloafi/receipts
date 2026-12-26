import assert from 'node:assert/strict';
import test from 'node:test';
import { gaps } from '../lib/gaps';
import { addDays, type Counted } from '../lib/stats';

let n = 0;
const it = (spent_on: string, amount = 30, vendor = 'أوبر'): Counted => ({ id: String(++n), title: 'x', vendor, category: 'مواصلات', amount, spent_on, review: null });
const days = (k: number, per: (i: number) => number, vendor = 'أوبر') => Array.from({ length: k }, (_, i) => Array.from({ length: per(i) }, () => it(addDays('2026-10-01', i), 30, vendor))).flat();

test('يوم بفاتورة وحدة والمعتاد ثنتين يطلع ناقص، واليوم الحالي والمؤكد ما يطلعون', () => {
  const l = days(20, (i) => (i === 4 || i === 9 || i === 19 ? 1 : i === 7 ? 3 : 2));
  const g = gaps(l, '2026-10-20', ['2026-10-05']);
  assert.deepEqual(g.map((x) => [x.day, x.count, x.usual, x.guess]), [['2026-10-10', 1, 2, 30]]);
});

test('بدون نمط واضح ما ننبه', () => {
  assert.equal(gaps(days(30, () => 1), '2026-12-01').length, 0);
  assert.equal(gaps(days(24, (i) => (i % 2 ? 2 : 1)), '2026-12-01').length, 0);
  assert.equal(gaps(days(6, (i) => (i ? 2 : 1)), '2026-12-01').length, 0);
});
