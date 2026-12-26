import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, detect, fromHijri, validDate } from '../lib/ai';
import { averages, duplicates, previous, range, sum, trend, type Counted } from '../lib/stats';
import { leftText, progress, type Job } from '../components/uploads';
import { judge, numbersIn, parseZatca } from '../lib/verify';
import type { Item } from '../lib/types';

const T = '2026-12-26';
const one = (r: object, note = '') => clean({ receipts: [r] }, note, T)[0];
const it = (p: Partial<Item>): Counted => ({ id: Math.random().toString(), title: '', vendor: 'أوبر', category: 'مواصلات', amount: 10, spent_on: T, review: null, ...p }) as Counted;

test('المبالغ', () => {
  assert.equal(one({ amount: 24.499, currency: 'SAR', date: '2026-12-01' }).amount, 24.5);
  assert.equal(one({ amount: '١٬٢٣٤٫٥٠', date: '2026-12-01' }).amount, 1234.5);
  assert.equal(one({ amount: '1,234.50', date: '2026-12-01' }).amount, 1234.5);
  for (const a of [null, '', 'abc', 0]) assert.match(one({ amount: a, date: '2026-12-01' }).review!, /المبلغ/);
});
test('العملة الأجنبية ما تنجمع مع الريال', () => {
  const r = one({ amount: 20, currency: 'usd', date: '2026-12-01' });
  assert.deepEqual([r.amount, r.orig_amount, r.orig_currency], [null, 20, 'USD']);
  assert.match(r.review!, /USD/);
});
test('التواريخ', () => {
  assert.equal(validDate('2026-02-30'), null);
  assert.equal(validDate('٢٠٢٦-١٢-٠١'), '2026-12-01');
  assert.match(one({ amount: 5, date: '2027-01-01' }).review!, /المستقبل/);
  assert.match(one({ amount: 5, date: null }).review!, /التاريخ/);
  assert.equal(fromHijri('1446-09-01'), '2025-03-01');
  assert.equal(fromHijri('1448-01-01'), '2026-06-16');
  assert.equal(one({ amount: 5, date: null, hijri_date: '1446-09-01' }).spent_on, '2025-03-01');
});
test('الملاحظة تصير هي الاسم، وبدونها اسم الذكاء', () => {
  assert.equal(one({ amount: 5, date: T, title: 'فاتورة أوبر', vendor: 'أوبر' }).title, 'فاتورة أوبر');
  assert.equal(one({ amount: 5, date: T, title: 'فاتورة أوبر' }, 'مشوار العميل').title, 'مشوار العميل');
  assert.equal(one({ amount: 5, date: T, vendor: 'أوبر' }).title, 'فاتورة أوبر');
  assert.equal(one({ amount: 5, date: T, category: 'hack' }).category, 'أخرى');
});
test('نوع المفتاح', () => {
  assert.deepEqual(['sk-ant-a', 'sk-or-v1', 'vck_x', 'sk-proj-x', 'AIzaX', 'AQ.x'].map(detect), ['anthropic', 'openrouter', 'gateway', 'openai', 'gemini', 'gemini']);
});
test('الفترات والمقارنة العادلة', () => {
  const c = { from: null, to: null };
  assert.deepEqual(range('month', T, c), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(range('last', '2026-03-31', c), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(previous('month', range('month', T, c), T)!.range, { from: '2026-11-01', to: '2026-11-26' });
  assert.deepEqual(previous('month', range('month', '2026-03-31', c), '2026-03-31')!.range, { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(previous('last', range('last', T, c), T)!.range, { from: '2026-10-01', to: '2026-10-31' });
  assert.deepEqual(previous('quarter', range('quarter', T, c), T)!.range, { from: '2026-07-01', to: '2026-09-26' });
  assert.equal(previous('all', range('all', T, c), T), null);
});
test('المجموع والمتوسطات', () => {
  const l = [it({ amount: 0.1, spent_on: '2026-12-01' }), it({ amount: 0.2, spent_on: '2026-12-10' }), it({ amount: 25.7, spent_on: '2026-12-26' })];
  assert.equal(sum(l), 26);
  const a = averages(l, { from: '2026-12-01', to: '2026-12-31' }, T);
  assert.equal(a.day, 1);
  assert.equal(a.receipt, 26 / 3);
  const b = averages([it({ amount: 100, spent_on: '2026-10-05' }), it({ amount: 50, spent_on: '2026-12-05' })], { from: null, to: null }, T);
  assert.equal(b.month, 50);
  const y = [it({ amount: 90, spent_on: '2026-10-05' })], r = range('year', T, { from: null, to: null });
  assert.equal(averages(y, r, T).month, 30);
  assert.equal(trend(y, r, T).buckets.length, 3);
});
test('الأعمدة تجمع نفس المجموع مهما كانت الفترة', () => {
  const l = Array.from({ length: 200 }, (_, i) => it({ amount: i + 0.35, spent_on: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10) }));
  for (const [r, u] of [[{ from: null, to: null }, 'month'], [{ from: '2026-01-01', to: '2026-01-31' }, 'day'], [{ from: '2026-01-01', to: '2026-03-31' }, 'week']] as const) {
    const x = l.filter((i) => (!r.from || i.spent_on >= r.from) && (!r.to || i.spent_on <= r.to));
    const t = trend(x, r, T);
    assert.equal(t.unit, u);
    assert.equal(sum(t.buckets.map((b) => ({ amount: b.total }))), sum(x));
  }
});
test('المكررات', () => {
  assert.equal(duplicates([it({}), it({})]).size, 1);
  assert.equal(duplicates([it({ spent_time: '08:00' }), it({ spent_time: '17:00' })]).size, 0);
  assert.equal(duplicates([it({}), it({ dup_ok: true })]).size, 0);
  assert.equal(duplicates([it({}), it({ amount: 11 })]).size, 0);
});

test('نسبة الإنجاز', () => {
  const mk = (n: number, step: Job['step']) => Array.from({ length: n }, () => ({ step }) as Job);
  const p = progress([...mk(50, 'ok'), ...mk(2, 'dup'), ...mk(1, 'fail'), ...mk(40, 'wait'), ...mk(3, 'read'), ...mk(24, 'queue')], { at: 0, base: 0 }, 53_000);
  assert.deepEqual([p.total, p.done, p.left, p.sent, p.pct, p.secs], [120, 53, 67, 96, 44, 67]);
  assert.equal(progress([...mk(299, 'ok'), ...mk(1, 'read')], { at: 0, base: 0 }).pct, 99);
  assert.equal(progress(mk(3, 'ok'), { at: 0, base: 0 }).pct, 100);
  const h = progress([...mk(5, 'ok'), ...mk(1, 'fail'), ...mk(4, 'hold')], { at: 0, base: 0 });
  assert.deepEqual([h.pct, h.left, h.written, h.failed], [60, 4, 5, 1]);
  assert.equal(progress([], { at: 0, base: 0 }).pct, 0);
  assert.equal(progress([...mk(2, 'ok'), ...mk(9, 'wait')], { at: 0, base: 0 }, 9000).secs, null);
  assert.deepEqual([10, 55, 119, 400, 1200].map(leftText), ['باقي أقل من دقيقة', 'باقي تقريباً دقيقة', 'باقي تقريباً دقيقتين', 'باقي تقريباً 7 دقايق', 'باقي تقريباً 20 دقيقة']);
});

test('رمز الفاتورة الضريبية', () => {
  const tlv = (l: [number, string][]) => Buffer.concat(l.map(([t, v]) => { const b = Buffer.from(v); return Buffer.concat([Buffer.from([t, b.length]), b]); })).toString('base64');
  const q = parseZatca(tlv([[1, 'أوبر السعودية'], [2, '300000000000003'], [3, '2026-12-01T10:00:00Z'], [4, '34.50'], [5, '4.50']]))!;
  assert.deepEqual([q.seller, q.total, q.vat], ['أوبر السعودية', 34.5, 4.5]);
  for (const bad of ['https://uber.com', '', 'AAAA', tlv([[1, 'x'], [4, 'abc'], [5, '1']]), tlv([[1, 'x'], [4, '5'], [5, '9']])]) assert.equal(parseZatca(bad), null);
});
test('المطابقة ما تغيّر المبلغ، تأكده أو تطلب مراجعة', () => {
  const i = it({ amount: 34.5 }), qr = { seller: 'x', total: 34.5, vat: 4.5, at: '' }, none = new Set<number>();
  assert.deepEqual(judge(i, { qr, numbers: none }, true), { verified: 'qr', vat: 4.5, review: null });
  assert.match(judge(i, { qr: { ...qr, total: 43.5 }, numbers: none }, true).review!, /43.5/);
  assert.equal(judge(i, { qr: null, numbers: numbersIn('المجموع ٣٤٫٥٠ ر.س ضريبة 4.50') }, true).verified, 'text');
  assert.equal(judge(i, { qr: null, numbers: numbersIn('Total SAR 1,234.50 VAT 5.00 no 99') }, true).verified, null);
  assert.match(judge(i, { qr: null, numbers: numbersIn('Total SAR 1,234.50 VAT 5.00 no 99') }, true).review!, /مو موجود/);
  assert.deepEqual(judge(i, { qr: null, numbers: none }, true), { verified: null, vat: null, review: null });
  assert.ok(numbersIn('1,234.50').has(1234.5) && numbersIn('29,41').has(29.41));
});
