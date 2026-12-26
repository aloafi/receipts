import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
    rcpt_ai_set: { p_provider: 'x', p_model: 'x', p_key: 'x' }, rcpt_ai_clear: {}, rcpt_trash_put: { p_ids: [id] }, rcpt_trash_list: {}, rcpt_trash_back: { p_ids: [id] }, rcpt_trash_purge: { p_ids: [id] }, rcpt_log: { p_item: null }, rcpt_stmt_list: {}, rcpt_stmt_send: { p_month: '2026-12', p_note: '', p_files: true, p_brief: [] }, rcpt_stmt_stop: { p_id: id }, rcpt_stmt_ack: {}, rcpt_budget: { p_budget: 5 }, rcpt_prefs: { p_prefs: {} }, rcpt_project: { p_name: 'x', p_new: '', p_budget: 5 }, rcpt_item_check: { p_id: id, p_verified: 'qr', p_vat: 1, p_review: null }, rcpt_items_bulk: { p_ids: [id], p_title: 'x', p_category: null }, rcpt_items_drop: { p_ids: [id] }, rcpt_ai_model: { p_provider: 'x', p_model: 'x' }, rcpt_share: { p_on: true }, rcpt_password: { p_old: 'a', p_new: 'b' },
  };
  const { rows } = await db.query("select distinct proname from pg_proc where proname like 'rcpt\\_%' and 'p_token' = any(proargnames)");
  assert.deepEqual(rows.map((r) => r.proname).filter((n) => n !== 'rcpt_logout').sort(), Object.keys(calls).sort());
  for (const [fn, a] of [...Object.entries(calls), ['rcpt_stmt_send', { ...calls.rcpt_stmt_send, p_answers: {} }], ['rcpt_file_new', { ...calls.rcpt_file_new, p_project: 'x' }], ['rcpt_items_bulk', { ...calls.rcpt_items_bulk, p_project: 'x' }]]) {
    for (const bad of ['', null, 'f'.repeat(64)]) await assert.rejects(rpc(db, fn, { p_token: bad, ...a }), /unauthorized/, fn);
  }
});

test('anon ما يوصل للجداول ولا للدوال الداخلية', async () => {
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from receipts.items'), /permission denied/);
  await assert.rejects(db.query('select receipts.new_session()'), /permission denied/);
  assert.equal((await db.query('select public.rcpt_header_ok() as k')).rows[0].k, false);
  // الحذف المباشر بدون سلة مقفل من برا حتى مع جلسة صحيحة
  await assert.rejects(db.query("select public.rcpt_item_delete('x', '00000000-0000-0000-0000-000000000000')"), /permission denied/);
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

test('الكشف: نسخة ثابتة، اعتماد مرة وحدة، وتنبيه إذا تغيّر', async () => {
  const p_token = T.t, add = (amount, spent_on) => rpc(db, 'rcpt_item_save', { p_token, p_id: null, p_data: { title: 'x', vendor: 'أوبر', amount, spent_on, note: 'سري' } });
  const a = await add(10, '2026-10-02'), b = await add(20.5, '2026-10-31'), c = await add(7, '2026-09-30');
  const send = (p_files = false) => rpc(db, 'rcpt_stmt_send', { p_token, p_month: '2026-10', p_note: 'تفضل', p_files, p_brief: ['جملة', 'x'.repeat(999)] });
  assert.equal((await rpc(db, 'rcpt_stmt_send', { p_token, p_month: '2020-01', p_note: '', p_files: false, p_brief: [] })).error, 'empty');
  assert.equal((await rpc(db, 'rcpt_stmt_send', { p_token, p_month: '2026-13', p_note: '', p_files: false, p_brief: [] })).error, 'month');
  const s = await send(), old = s.token;
  assert.deepEqual([s.total, s.count, s.status, s.changed], [30.5, 2, 'sent', false]);
  let o = await rpc(db, 'rcpt_stmt_open', { p_share: old });
  assert.deepEqual([o.total, o.prev_total, o.items.length, o.brief[1].length], [30.5, 7, 2, 300]);
  assert.ok(!JSON.stringify(o).includes('سري') && !JSON.stringify(o).includes('file_id'));
  for (const bad of ['', null, 'a', 'f'.repeat(36)]) assert.equal(await rpc(db, 'rcpt_stmt_open', { p_share: bad }), null);
  // تعديل بعد الإرسال: الكشف المرسل ثابت، والمالك يتنبه
  await rpc(db, 'rcpt_item_save', { p_token, p_id: a.id, p_data: { amount: 99 } });
  assert.equal((await rpc(db, 'rcpt_stmt_open', { p_share: old })).total, 30.5);
  assert.equal((await rpc(db, 'rcpt_stmt_list', { p_token }))[0].changed, true);
  // تعديل الملاحظة ما يعتبر تغيير
  await rpc(db, 'rcpt_item_save', { p_token, p_id: a.id, p_data: { amount: 10, note: 'غير مهم' } });
  assert.equal((await rpc(db, 'rcpt_stmt_list', { p_token }))[0].changed, false);
  const say = (share, p_ok, p_name, p_reply) => rpc(db, 'rcpt_stmt_decide', { p_share: share, p_ok, p_name, p_reply });
  assert.equal((await say(old, true, ' ', '')).error, 'name');
  assert.equal((await say(old, false, 'مدير', '')).error, 'reply');
  assert.equal((await say(old, false, 'مدير', 'ليش زاد')).status, 'returned');
  assert.equal((await say(old, true, 'مدير', '')).error, 'decided');
  // إرسال جديد يقفل الرابط القديم
  const n = await send(true);
  assert.equal(await rpc(db, 'rcpt_stmt_open', { p_share: old }), null);
  assert.equal((await say(old, true, 'مدير', '')).error, 'closed');
  o = await say(n.token, true, 'مدير', '');
  assert.deepEqual([o.status, o.reply_name], ['approved', 'مدير']);
  const l = await rpc(db, 'rcpt_stmt_list', { p_token });
  assert.deepEqual(l.map((x) => [x.active, x.status, x.acked]), [[true, 'approved', false], [false, 'returned', false]]);
  assert.equal(l[1].token, null);
  await rpc(db, 'rcpt_stmt_ack', { p_token });
  assert.ok((await rpc(db, 'rcpt_stmt_list', { p_token })).every((x) => x.acked));
  await rpc(db, 'rcpt_stmt_stop', { p_token, p_id: n.id });
  assert.equal(await rpc(db, 'rcpt_stmt_open', { p_share: n.token }), null);
  for (const i of [a, b, c]) await rpc(db, 'rcpt_item_delete', { p_token, p_id: i.id });
});

test('الكشف: ملاحظات على فواتير محددة، وردود، وفرق النسخة الجديدة', async () => {
  const p_token = T.t, add = (title, amount, day) => rpc(db, 'rcpt_item_save', { p_token, p_id: null, p_data: { title, amount, spent_on: `2026-05-${day}` } });
  const a = await add('أ', 10, '02'), b = await add('ب', 20, '03'), c = await add('ج', 30, '04'), send = (p_answers = {}) => rpc(db, 'rcpt_stmt_send', { p_token, p_month: '2026-05', p_note: '', p_files: false, p_brief: [], p_answers });
  const say = (p_share, p_ok, p_marks, p_reply = '') => rpc(db, 'rcpt_stmt_decide', { p_share, p_ok, p_name: 'مدير', p_reply, p_marks });
  const s = await send(); assert.equal(s.again, false);
  assert.equal((await say(s.token, false, {})).error, 'reply');
  assert.equal((await say(s.token, false, { غريب: 'x', [a.id]: '   ' })).error, 'reply');
  const o = await say(s.token, false, { [a.id]: ' ليش؟ ', [b.id]: 'ي'.repeat(999), [randomUUID()]: 'مو من الكشف' });
  assert.deepEqual([o.status, o.marks[a.id], o.marks[b.id].length, Object.keys(o.marks).length], ['returned', 'ليش؟', 300, 2]);
  assert.deepEqual((await rpc(db, 'rcpt_stmt_list', { p_token })).find((x) => x.id === s.id).marks.map((m) => [m.title, m.amount]), [['أ', 10], ['ب', 20]]);
  await rpc(db, 'rcpt_item_save', { p_token, p_id: a.id, p_data: { amount: 12 } }); await rpc(db, 'rcpt_trash_put', { p_token, p_ids: [c.id] }); const e = await add('د', 5, '09');
  // نسخة جديدة مع رد، ثم نسخة ثانية قبل ما يرد المدير: الرد ما يضيع
  await send({ [a.id]: 'صححتها' }); const n = await send();
  assert.equal(n.again, true);
  const f = (await rpc(db, 'rcpt_stmt_open', { p_share: n.token })).followup;
  assert.deepEqual(f.rows.map((r) => [r.title, r.was, r.now, r.answer]), [['أ', 10, 12, 'صححتها'], ['ب', 20, 20, null], ['ج', 30, null, null], ['د', null, 5, null]]);
  assert.equal(f.total, 60);
  assert.equal((await say(n.token, true, { [b.id]: 'تمام' })).marks[b.id], 'تمام');
  assert.equal((await send()).again, false);
  for (const i of [a, b, e]) await rpc(db, 'rcpt_item_delete', { p_token, p_id: i.id });
  await rpc(db, 'rcpt_trash_purge', { p_token, p_ids: [c.id] });
});

test('الكشف: أصول الفواتير بإذن المالك وللكشف نفسه فقط', async () => {
  const p_token = T.t, mk = async (sha, d) => {
    const f = await rpc(db, 'rcpt_file_new', { p_token, p_name: 'a', p_mime: 'image/png', p_size: 1, p_sha: sha, p_note: '' });
    await rpc(db, 'rcpt_file_done', { p_token, p_id: f.id, p_items: [{ title: 't', vendor: 'v', category: 'أخرى', amount: 5, spent_on: d }] });
    return f;
  };
  const inn = await mk('s1', '2026-10-02'), out = await mk('s2', '2026-11-02');
  const can = async (token, path) => db.transaction(async (t) => { await t.query("select set_config('request.headers', $1, true)", [JSON.stringify({ 'x-rcpt-stmt': token })]); await t.exec('set local role anon'); return (await t.query('select public.rcpt_stmt_can($1) k', [path])).rows[0].k; });
  const send = (p_files) => rpc(db, 'rcpt_stmt_send', { p_token, p_month: '2026-10', p_note: '', p_files, p_brief: [] });
  const no = await send(false);
  assert.equal(await rpc(db, 'rcpt_stmt_file', { p_share: no.token, p_file: inn.id }), null);
  assert.equal(await can(no.token, inn.path), false);
  const yes = await send(true);
  assert.equal(await rpc(db, 'rcpt_stmt_file', { p_share: yes.token, p_file: inn.id }), inn.path);
  assert.equal(await rpc(db, 'rcpt_stmt_file', { p_share: yes.token, p_file: out.id }), null);
  assert.deepEqual([await can(yes.token, inn.path), await can(yes.token, out.path), await can('', inn.path)], [true, false, false]);
  await rpc(db, 'rcpt_stmt_stop', { p_token, p_id: yes.id });
  assert.equal(await can(yes.token, inn.path), false);
  for (const i of (await rpc(db, 'rcpt_all', { p_token })).items) await rpc(db, 'rcpt_item_delete', { p_token, p_id: i.id });
});

test('السلة: حذف ثم استرجاع بنفس البيانات، والملف ما ينحذف إلا مع آخر فاتورة', async () => {
  const p_token = T.t, all = () => rpc(db, 'rcpt_all', { p_token }), mk = (sha) => rpc(db, 'rcpt_file_new', { p_token, p_name: 'a', p_mime: 'image/png', p_size: 1, p_sha: sha, p_note: '' });
  const f = await mk('t1'), it = { title: 'فاتورة أوبر', vendor: 'أوبر', category: 'مواصلات', amount: 24.5, vat: 3.2, spent_on: '2026-12-01', receipt_no: 'N1' };
  await rpc(db, 'rcpt_file_done', { p_token, p_id: f.id, p_items: [it, { ...it, amount: 9 }] });
  const [a, b] = (await all()).items;
  assert.equal(await rpc(db, 'rcpt_trash_put', { p_token, p_ids: [a.id] }), 1);
  assert.equal((await all()).items.length, 1);
  assert.equal((await mk('t1')).trashed, false);
  assert.deepEqual(await rpc(db, 'rcpt_trash_purge', { p_token, p_ids: null }), []);
  assert.equal((await rpc(db, 'rcpt_trash_list', { p_token })).length, 1);
  const [back] = await rpc(db, 'rcpt_trash_back', { p_token, p_ids: [a.id] });
  assert.deepEqual(back, a);
  assert.equal((await rpc(db, 'rcpt_trash_back', { p_token, p_ids: [a.id] })).length, 1);
  assert.equal((await all()).items.length, 2);
  await rpc(db, 'rcpt_trash_put', { p_token, p_ids: [a.id, b.id] });
  assert.equal((await mk('t1')).trashed, true);
  assert.deepEqual(await rpc(db, 'rcpt_trash_purge', { p_token, p_ids: [a.id] }), []);
  assert.deepEqual(await rpc(db, 'rcpt_trash_purge', { p_token, p_ids: [b.id] }), [f.path]);
  // ملف في كشف مرسل يبقى بعد الحذف النهائي، ورفعه من جديد ما ينرفض
  const k = await mk('t2');
  const [ki] = (await rpc(db, 'rcpt_file_done', { p_token, p_id: k.id, p_items: [{ ...it, spent_on: '2026-10-03' }] })).items ?? (await all()).items.filter((x) => x.file_id === k.id);
  await rpc(db, 'rcpt_stmt_send', { p_token, p_month: '2026-10', p_note: '', p_files: true, p_brief: [] });
  await rpc(db, 'rcpt_trash_put', { p_token, p_ids: [ki.id] });
  assert.deepEqual(await rpc(db, 'rcpt_trash_purge', { p_token, p_ids: [ki.id] }), []);
  assert.equal((await db.query('select count(*)::int n from receipts.files where id = $1', [k.id])).rows[0].n, 1);
  assert.ok((await mk('t2')).path);
  // القديم ينظف لحاله
  const c = await rpc(db, 'rcpt_item_save', { p_token, p_id: null, p_data: { title: 'x', amount: 1, spent_on: '2026-12-01' } });
  await rpc(db, 'rcpt_trash_put', { p_token, p_ids: [c.id] });
  await db.query("update receipts.trash set deleted_at = now() - interval '31 days' where id = $1", [c.id]);
  await rpc(db, 'rcpt_trash_purge', { p_token, p_ids: null });
  assert.equal((await rpc(db, 'rcpt_trash_list', { p_token })).length, 0);
});

test('المشاريع: من الرفع للفاتورة، تعديل جماعي، ميزانية، تغيير اسم ودمج', async () => {
  const p_token = T.t, all = () => rpc(db, 'rcpt_all', { p_token }), n0 = (await all()).items.length;
  const f = await rpc(db, 'rcpt_file_new', { p_token, p_name: 'a', p_mime: 'image/png', p_size: 1, p_sha: 'pr1', p_note: '', p_project: ' مول ' });
  const [a] = await rpc(db, 'rcpt_file_done', { p_token, p_id: f.id, p_items: [{ title: 'x', vendor: 'v', category: 'أخرى', amount: 5, spent_on: '2026-12-01' }] });
  assert.equal(a.project, 'مول');
  const b = await rpc(db, 'rcpt_item_save', { p_token, p_id: null, p_data: { title: 'y', amount: 7, spent_on: '2026-12-02', project: 'برج' } });
  await rpc(db, 'rcpt_item_save', { p_token, p_id: b.id, p_data: { amount: 8 } });
  assert.deepEqual((await all()).projects, [{ name: 'برج', budget: null }, { name: 'مول', budget: null }]);
  await rpc(db, 'rcpt_project', { p_token, p_name: 'مول', p_new: '', p_budget: 100 });
  const r = await rpc(db, 'rcpt_project', { p_token, p_name: 'برج', p_new: 'مول', p_budget: 250 });
  assert.deepEqual(r.projects, [{ name: 'مول', budget: 250 }]);
  let [x] = await rpc(db, 'rcpt_items_bulk', { p_token, p_ids: [a.id], p_title: 'z', p_category: null, p_project: null }); assert.deepEqual([x.title, x.project], ['z', 'مول']);
  [x] = await rpc(db, 'rcpt_items_bulk', { p_token, p_ids: [a.id], p_title: null, p_category: null, p_project: '' }); assert.deepEqual([x.title, x.project], ['z', '']);
  // فاتورة انحذفت قبل ميزة المشاريع ترجع عادي
  await rpc(db, 'rcpt_trash_put', { p_token, p_ids: [a.id, b.id] });
  await db.query("update receipts.trash set item = item - 'project' where id = $1", [a.id]);
  assert.equal((await rpc(db, 'rcpt_trash_back', { p_token, p_ids: [a.id] }))[0].project, '');
  await rpc(db, 'rcpt_trash_put', { p_token, p_ids: [a.id] }); await rpc(db, 'rcpt_trash_purge', { p_token, p_ids: [a.id, b.id] });
  await db.query('delete from receipts.projects');
  assert.equal((await all()).items.length, n0);
});

test('السجل يكتب التعديل الفعلي فقط', async () => {
  const p_token = T.t, i = await rpc(db, 'rcpt_item_save', { p_token, p_id: null, p_data: { title: 'x', vendor: 'v', amount: 10, spent_on: '2026-12-01' } });
  await rpc(db, 'rcpt_item_check', { p_token, p_id: i.id, p_verified: 'qr', p_vat: 1, p_review: null });
  await rpc(db, 'rcpt_item_save', { p_token, p_id: i.id, p_data: { note: 'n' } });
  assert.equal((await rpc(db, 'rcpt_log', { p_token, p_item: i.id })).length, 0);
  await rpc(db, 'rcpt_item_save', { p_token, p_id: i.id, p_data: { amount: 12, title: 'y' } });
  const [l] = await rpc(db, 'rcpt_log', { p_token, p_item: i.id });
  assert.deepEqual([l.detail.amount, l.detail.title, l.detail.vendor], [[10, 12], ['x', 'y'], undefined]);
  await rpc(db, 'rcpt_trash_put', { p_token, p_ids: [i.id] }); await rpc(db, 'rcpt_trash_purge', { p_token, p_ids: [i.id] });
  const acts = (await rpc(db, 'rcpt_log', { p_token, p_item: null })).map((x) => x.action);
  for (const a of ['edit', 'trash', 'back', 'purge', 'sent', 'approved', 'returned', 'budget']) assert.ok(acts.includes(a), a);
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
