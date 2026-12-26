// فحص حي بعد النشر: node dev/live.mjs <رابط الموقع> <رمز جلسة مؤقتة>
const [, , site, tok] = process.argv;
const SB = 'https://kolvgnjtcaqullcconef.supabase.co', KEY = 'sb_publishable_qSEXQcAI2ZUm53bwX-r8QA_mYOAdrqn';
const ok = (n, c, x = '') => console.log(c ? 'PASS' : 'FAIL', n, x);
const S = (p, o = {}, auth = true) => fetch(`${site}${p}`, { redirect: 'manual', ...o, headers: { ...(auth ? { cookie: `rcpt=${tok}` } : {}), ...(o.body ? { 'content-type': 'application/json' } : {}) } });
const J = async (...a) => { const r = await S(...a); return { s: r.status, ...(await r.json().catch(() => ({}))) }; };
const post = (b, m = 'POST') => ({ method: m, body: JSON.stringify(b) });
const rpc = async (f, b) => { const r = await fetch(`${SB}/rest/v1/rpc/${f}`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify(b) }); return r.json().catch(() => null); };

ok('home', (await S('/')).status === 200);
ok('no session = 401', (await J('/api/data', {}, false)).s === 401);
ok('data', (await J('/api/data')).s === 200);
const jpg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64');
const f = await J('/api/files', post({ name: 'live-test.jpg', mime: 'image/jpeg', size: jpg.length, sha: `live-${Date.now()}`, note: 'فحص' }));
ok('file row + signed upload', !!f.url, f.error ?? '');
if (f.url) {
  const pre = await fetch(f.url, { method: 'OPTIONS', headers: { origin: site, 'access-control-request-method': 'PUT', 'access-control-request-headers': 'content-type' } });
  ok('browser may upload (CORS)', pre.ok && !!pre.headers.get('access-control-allow-origin'));
  const up = await fetch(f.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: jpg });
  ok('upload', up.ok, up.ok ? '' : await up.text());
  ok('ready', (await J(`/api/files/${f.id}`, { method: 'PATCH' })).s === 200);
  const v = await S(`/api/files/${f.id}`), img = v.status === 302 ? await fetch(v.headers.get('location')) : null;
  ok('view', img?.status === 200 && Buffer.from(await img.arrayBuffer()).equals(jpg), v.status);
  ok('view needs session', (await S(`/api/files/${f.id}`, {}, false)).status === 401);
  const path = new URL(f.url).pathname.split('/receipts/')[1];
  for (const h of [{ apikey: KEY }, { apikey: KEY, 'x-rcpt-token': 'f'.repeat(64) }]) {
    ok('direct storage blocked', !(await fetch(`${SB}/storage/v1/object/authenticated/receipts/${path}`, { headers: h })).ok);
    const l = await fetch(`${SB}/storage/v1/object/list/receipts`, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: '{"prefix":""}' }).then((r) => r.json());
    ok('listing empty', !Array.isArray(l) || l.length === 0);
  }
  ok('public url blocked', !(await fetch(`${SB}/storage/v1/object/public/receipts/${path}`)).ok);
  ok('no key yet', (await J(`/api/files/${f.id}/read`, { method: 'POST' })).error === 'no_ai');
  const bad = await J('/api/settings', post({ action: 'ai', key: 'AIzaThisIsNotARealKey000000000000000000' }));
  ok('wrong key refused', !!bad.error, bad.error);
  await rpc('rcpt_ai_set', { p_token: tok, p_provider: 'gemini', p_model: 'gemini-flash-latest', p_key: 'AIzaThisIsNotARealKey000000000000000000' });
  const rd = await J(`/api/files/${f.id}/read`, { method: 'POST' });
  ok('vault + download + gemini reached', rd.error === 'stop', JSON.stringify(rd));
  await rpc('rcpt_ai_clear', { p_token: tok });
  const it = await J('/api/items', post({ file_id: f.id, title: 'فحص', amount: 12.5, spent_on: '2026-12-01', vendor: 'فحص' }));
  ok('save', it.amount === 12.5);
  ok('edit', (await J('/api/items', post({ id: it.id, amount: 13 }))).amount === 13);
  ok('delete', (await J('/api/items', post({ id: it.id }, 'DELETE'))).s === 200);
  ok('stored file removed', !(await fetch(`${SB}/storage/v1/object/authenticated/receipts/${path}`, { headers: { apikey: KEY, 'x-rcpt-token': tok } })).ok);
}
const d = await J('/api/data');
ok('left clean', d.items?.length === 0 && d.files?.length === 0 && d.account?.ai === false);
