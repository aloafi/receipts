import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, rpc } from './mock-supabase.mjs';

const db = await makeDb('CODE');
const T = {};

test('الإعداد لمرة وحدة وبالرمز الصحيح فقط', async () => {
  assert.equal((await rpc(db, 'rcpt_status')).ready, false);
  assert.equal((await rpc(db, 'rcpt_setup', { p_code: 'x', p_password: 'longenough' })).error, 'bad_code');
  assert.equal((await rpc(db, 'rcpt_setup', { p_code: 'CODE', p_password: 'short' })).error, 'short');
  T.t = (await rpc(db, 'rcpt_setup', { p_code: 'CODE', p_password: 'longenough' })).token;
  assert.ok(T.t);
  assert.equal((await rpc(db, 'rcpt_setup', { p_code: 'CODE', p_password: 'attacker00' })).error, 'bad_code');
  assert.equal((await rpc(db, 'rcpt_status')).ready, true);
});

test('كل دالة بيانات ترفض الرمز الخاطئ', async () => {
  const id = '00000000-0000-0000-0000-000000000000';
  const calls = {
    rcpt_all: {}, rcpt_file_new: { p_name: 'a', p_mime: 'image/png', p_size: 1, p_sha: 's', p_note: '' }, rcpt_file_get: { p_id: id },
    rcpt_file_set: { p_id: id, p_status: 'pending', p_error: null }, rcpt_file_claim: { p_id: id }, rcpt_file_done: { p_id: id, p_items: [] },
    rcpt_file_delete: { p_id: id }, rcpt_item_save: { p_id: null, p_data: {} }, rcpt_item_delete: { p_id: id }, rcpt_company: { p_name: 'x' },
    rcpt_ai_set: { p_provider: 'x', p_model: 'x', p_key: 'x' }, rcpt_ai_clear: {}, rcpt_budget: { p_budget: 5 }, rcpt_item_check: { p_id: id, p_verified: 'qr', p_vat: 1, p_review: null }, rcpt_items_bulk: { p_ids: [id], p_title: 'x', p_category: null }, rcpt_items_drop: { p_ids: [id] }, rcpt_ai_model: { p_provider: 'x', p_model: 'x' }, rcpt_share: { p_on: true }, rcpt_password: { p_old: 'a', p_new: 'b' },
  };
  const { rows } = await db.query("select proname from pg_proc where proname like 'rcpt\\_%' and 'p_token' = any(proargnames)");
  assert.deepEqual(rows.map((r) => r.proname).filter((n) => n !== 'rcpt_logout').sort(), Object.keys(calls).sort());
  for (const [fn, a] of Object.entries(calls)) {
    for (const bad of ['', null, 'f'.repeat(64)]) await assert.rejects(rpc(db, fn, { p_token: bad, ...a }), /unauthorized/, fn);
  }
});

test('anon ما يوصل للجداول ولا للدوال الداخلية', async () => {
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from receipts.items'), /permission denied/);
  await assert.rejects(db.query('select receipts.new_session()'), /permission denied/);
  assert.equal((await db.query('select public.rcpt_header_ok() as k')).rows[0].k, false);
  await db.exec('reset role');
});

test('دورة ملف كاملة: تكرار، حجز، حفظ، حذف', async () => {
  const p_token = T.t;
  const mk = (sha) => rpc(db, 'rcpt_file_new', { p_token, p_name: 'uber.jpg', p_mime: 'image/jpeg', p_size: 10, p_sha: sha, p_note: '' });
  const f = await mk('a');
  assert.match(f.path, /^\d{4}-\d\d\/[\w-]+\.jpg$/);
  assert.equal((await mk('a')).id, f.id);
  await rpc(db, 'rcpt_file_set', { p_token, p_id: f.id, p_status: 'pending', p_error: null });
  assert.equal((await mk('a')).error, 'duplicate');
  await rpc(db, 'rcpt_ai_model', { p_token, p_provider: 'gemini', p_model: 'm' });
  assert.equal((await rpc(db, 'rcpt_file_claim', { p_token, p_id: f.id })).model, 'm');
  assert.equal((await rpc(db, 'rcpt_file_claim', { p_token, p_id: f.id })).error, 'busy');
  const it = { title: 'فاتورة أوبر', vendor: 'أوبر', category: 'مواصلات', amount: 24.5, spent_on: '2026-12-01' };
  assert.equal((await rpc(db, 'rcpt_file_done', { p_token, p_id: f.id, p_items: [it, it] })).length, 2);
  assert.equal((await rpc(db, 'rcpt_file_done', { p_token, p_id: f.id, p_items: [it] })).length, 2);
  const all = await rpc(db, 'rcpt_all', { p_token });
  assert.equal(all.files.length, 0);
  const s = await rpc(db, 'rcpt_item_save', { p_token, p_id: all.items[0].id, p_data: { amount: 30, note: 'x' } });
  assert.equal(s.amount, 30);
  assert.equal(s.vendor, 'أوبر');
  assert.equal(s.spent_on, '2026-12-01');
  assert.equal(await rpc(db, 'rcpt_item_delete', { p_token, p_id: all.items[0].id }), null);
  assert.equal(await rpc(db, 'rcpt_item_delete', { p_token, p_id: all.items[1].id }), f.path);
});

test('التحقق والميزانية والتعديل الجماعي', async () => {
  const p_token = T.t;
  const add = (amount) => rpc(db, 'rcpt_item_save', { p_token, p_id: null, p_data: { title: 'x', vendor: 'أوبر', amount, spent_on: '2026-12-02' } });
  const a = await add(10), b = await add(20);
  let r = await rpc(db, 'rcpt_item_check', { p_token, p_id: a.id, p_verified: 'qr', p_vat: 1.3, p_review: null });
  assert.deepEqual([r.verified, r.vat, r.amount, r.review], ['qr', 1.3, 10, null]);
  r = await rpc(db, 'rcpt_item_save', { p_token, p_id: a.id, p_data: { note: 'n' } });
  assert.equal(r.verified, 'qr');
  r = await rpc(db, 'rcpt_item_save', { p_token, p_id: a.id, p_data: { amount: 11 } });
  assert.equal(r.verified, null);
  r = await rpc(db, 'rcpt_item_check', { p_token, p_id: b.id, p_verified: null, p_vat: null, p_review: 'يختلف' });
  assert.deepEqual([r.amount, r.review], [20, 'يختلف']);
  const l = await rpc(db, 'rcpt_items_bulk', { p_token, p_ids: [a.id, b.id], p_title: 'مشاوير', p_category: null });
  assert.ok(l.length === 2 && l.every((x) => x.title === 'مشاوير' && x.category === 'أخرى'));
  await rpc(db, 'rcpt_budget', { p_token, p_budget: 1500 });
  assert.equal((await rpc(db, 'rcpt_all', { p_token })).account.budget, 1500);
  assert.deepEqual(await rpc(db, 'rcpt_items_drop', { p_token, p_ids: [a.id, b.id] }), []);
  assert.equal((await rpc(db, 'rcpt_all', { p_token })).items.length, 0);
});

test('رابط المدير يشتغل وينقفل', async () => {
  const p_token = T.t;
  await rpc(db, 'rcpt_item_save', { p_token, p_id: null, p_data: { title: 'a', amount: 5, spent_on: '2026-12-02', note: 'سري' } });
  const s = await rpc(db, 'rcpt_share', { p_token, p_on: true });
  const v = await rpc(db, 'rcpt_shared', { p_share: s });
  assert.equal(v.items.length, 1);
  assert.ok(!JSON.stringify(v).includes('سري'));
  await rpc(db, 'rcpt_share', { p_token, p_on: false });
  assert.equal(await rpc(db, 'rcpt_shared', { p_share: s }), null);
  assert.equal(await rpc(db, 'rcpt_shared', { p_share: '' }), null);
});

test('قفل بعد 8 محاولات خاطئة', async () => {
  for (let i = 0; i < 8; i++) assert.equal((await rpc(db, 'rcpt_login', { p_password: 'no' })).error, 'bad_password');
  assert.equal((await rpc(db, 'rcpt_login', { p_password: 'longenough' })).error, 'locked');
});
