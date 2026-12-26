import assert from 'node:assert/strict';
import test from 'node:test';
import type { Counted } from '../lib/stats';
import { reason, verdict } from '../lib/verdict';
import { analyze } from '../lib/view';

const o = { total: 900, budget: null, forecast: null, usual: null, change: null, prevLabel: 'عن الشهر الماضي' };
test('الحكم: الميزانية أول، ثم المعدل، ثم الفترة السابقة', () => {
  assert.deepEqual(verdict({ ...o, budget: 800, usual: 2000 }), { tone: 'bad', text: 'تجاوزنا الميزانية بـ 100 ريال' });
  assert.equal(verdict({ ...o, budget: 1000, forecast: 1100 }).tone, 'watch');
  assert.equal(verdict({ ...o, budget: 1000, forecast: 950 }).tone, 'good');
  assert.equal(verdict({ ...o, usual: 600, change: 490 }).text, 'أعلى من المعدل بـ 50%');
  assert.equal(verdict({ ...o, usual: 940 }).tone, 'flat');
  assert.equal(verdict({ ...o, change: -20 }).tone, 'good');
  assert.equal(verdict(o).text, 'مجموع الصرف');
});

test('السبب: العدد أو القيمة، وما يطلع إذا الفرق بسيط', () => {
  assert.match(reason(32, 21, 31, 28)!, /عدد الفواتير: 32/);
  assert.match(reason(20, 20, 60, 30)!, /قيمة الفاتورة: 60/);
  assert.equal(reason(20, 20, 30, 30), null);
});

test('المؤشرات مقابل المعدل محسوبة من نفس الأيام', () => {
  let n = 0;
  const l: Counted[] = [];
  const add = (m: string, k: number, a: number) => { for (let d = 1; d <= k; d++) l.push({ id: String(++n), title: 'x', vendor: 'v', category: 'c', amount: a, spent_on: `2026-${m}-${String(d).padStart(2, '0')}`, review: null }); };
  add('09', 20, 10); add('10', 20, 10); add('11', 20, 10); add('12', 15, 20);
  const v = analyze(l, { preset: 'month', custom: { from: null, to: null }, category: null, vendor: null, project: null }, '2026-12-15', null), k = Object.fromEntries(v.kpis.map((x) => [x.id, [x.now, x.ref]]));
  assert.deepEqual(k, { count: [15, 15], receipt: [20, 10], days: [15, 15], active: [20, 10] });
  assert.equal(v.usual!.total, 150);
  assert.equal(v.line!.name, 'المعدل'); assert.equal(v.line!.was[14], 150); assert.equal(v.line!.was[30], 200);
  assert.match(v.why!, /قيمة الفاتورة/);
});
