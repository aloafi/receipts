import assert from 'node:assert/strict';
import test from 'node:test';
import type { Counted } from '../lib/stats';
import { yearly, years } from '../lib/year';

let n = 0;
const it = (spent_on: string, amount: number, vendor = 'أوبر'): Counted => ({ id: String(++n), title: 'x', vendor, category: 'مواصلات', amount, spent_on, review: null });

test('السنة: الأرباع تساوي المجموع، والأشهر قبل أول فاتورة مو أصفار', () => {
  const l = [it('2026-08-11', 100), it('2026-09-05', 200), it('2026-10-01', 50.55), it('2026-11-30', 49.45), it('2026-12-20', 10), it('2025-12-31', 999)];
  assert.deepEqual(years(l), ['2025', '2026']);
  const y = yearly(l.slice(0, 5), '2026', '2026-12-26', 150);
  assert.equal(y.total, 410);
  assert.equal(y.quarters.reduce((a, q) => a + q.total, 0), 410);
  assert.deepEqual(y.months.map((m) => m.state).slice(5), ['before', 'before', 'done', 'done', 'done', 'done', 'now']);
  assert.equal(y.high!.name, 'سبتمبر'); assert.equal(y.low!.name, 'نوفمبر');
  assert.deepEqual(y.over.map((m) => m.name), ['سبتمبر']);
  assert.equal(y.bars.length, 5);
  assert.equal(y.change, null);
  assert.equal(yearly([...l, it('2026-12-21', 900)], '2026', '2026-12-26', null).high!.name, 'ديسمبر');
  assert.ok(y.facts.some((f) => f.includes('11 أغسطس')));
});

test('السنة: المتوقع يزيد عن المصروف، وينعدم للسنة المنتهية', () => {
  const l: Counted[] = [];
  for (let m = 1; m <= 9; m++) for (let d = 1; d <= 28; d += 3) l.push(it(`2026-0${m}-${String(d).padStart(2, '0')}`, 10));
  const y = yearly(l, '2026', '2026-10-01', null);
  assert.ok(Math.abs(y.guess! - 1200) < 60, String(y.guess));
  assert.equal(yearly(l, '2026', '2027-02-01', null).guess, null);
});

test('السنة: المقارنة بنفس الأيام، وفقط إذا السنة الماضية مسجلة من أولها', () => {
  const a = [it('2025-01-03', 100), it('2025-12-01', 500), it('2026-01-10', 150)];
  assert.equal(yearly(a, '2026', '2026-03-01', null).change, 50);
  assert.equal(yearly(a.slice(1), '2026', '2026-03-01', null).change, null);
});
