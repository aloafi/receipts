// خادم محلي يقلّد Supabase للتجربة: يشغّل نفس ملف قاعدة البيانات على PGlite بدون لمس القاعدة الحقيقية.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

export async function makeDb(setupCode = 'dev-setup-code') {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated;
    create schema extensions; create extension pgcrypto schema extensions;
    create schema storage; create schema vault;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text);
    create view vault.decrypted_secrets as select id, secret as decrypted_secret from vault.secrets;
    create function vault.create_secret(s text, n text, d text) returns uuid language sql as $$ insert into vault.secrets(secret) values (s) returning id $$;
    create function vault.update_secret(i uuid, s text) returns void language sql as $$ update vault.secrets set secret = s where id = i $$;
  `);
  for (const f of ['001_receipts.sql', '002_key_in_vercel.sql', '003_executive.sql', '004_statements.sql', '005_trash_and_log.sql', '006_statement_marks.sql', '007_projects.sql', '008_prefs.sql', '009_prefs_size.sql', '010_least_privilege.sql']) await db.exec(readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'));
  await db.query('update receipts.account set setup_hash = $1 where id = 1', [createHash('sha256').update(setupCode).digest('hex')]);
  return db;
}

export async function rpc(db, fn, args = {}) {
  const keys = Object.keys(args);
  const sql = `select to_jsonb(public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})) as r`;
  const vals = keys.map((k) => (Array.isArray(args[k]) && k === 'p_ids' ? args[k] : args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
  return (await db.query(sql, vals)).rows[0].r;
}

export async function start(port = 54321, setupCode) {
  const db = await makeDb(setupCode);
  const objects = new Map();
  const signed = new Map();
  const srv = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://x');
    const send = (code, data, type = 'application/json') => {
      res.writeHead(code, { 'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    if (req.method === 'OPTIONS') return send(200, {});
    try {
      if (url.pathname.startsWith('/rest/v1/rpc/')) {
        return send(200, await rpc(db, url.pathname.split('/').pop(), body.length ? JSON.parse(body) : {}));
      }
      const allowed = async (path) => {
        if ((await db.query('select receipts.ok($1) as ok', [req.headers['x-rcpt-token'] ?? ''])).rows[0].ok) return true;
        if (!path || !req.headers['x-rcpt-stmt']) return false;
        return db.transaction(async (t) => { await t.query("select set_config('request.headers', $1, true)", [JSON.stringify({ 'x-rcpt-stmt': req.headers['x-rcpt-stmt'] })]); return (await t.query('select public.rcpt_stmt_can($1) as ok', [path])).rows[0].ok; });
      };
      const S = '/storage/v1/object';
      if (url.pathname.startsWith(`${S}/upload/sign/receipts/`)) {
        const path = url.pathname.slice(`${S}/upload/sign/receipts/`.length);
        if (req.method === 'POST') {
          if (!(await allowed())) return send(400, { error: 'rls' });
          const t = randomBytes(8).toString('hex');
          signed.set(t, path);
          return send(200, { url: `/object/upload/sign/receipts/${path}?token=${t}` });
        }
        if (signed.get(url.searchParams.get('token')) !== path) return send(400, { error: 'bad token' });
        objects.set(path, { body, type: req.headers['content-type'] });
        return send(200, { Key: path });
      }
      if (url.pathname.startsWith(`${S}/sign/receipts/`)) {
        const path = url.pathname.slice(`${S}/sign/receipts/`.length);
        if (req.method === 'POST') {
          if (!(await allowed(path)) || !objects.has(path)) return send(400, { error: 'rls' });
          return send(200, { signedURL: `/object/sign/receipts/${path}?token=x` });
        }
        const o = objects.get(path);
        return o ? send(200, o.body, o.type) : send(404, {});
      }
      if (url.pathname.startsWith(`${S}/authenticated/receipts/`)) {
        const o = objects.get(url.pathname.slice(`${S}/authenticated/receipts/`.length));
        return o && (await allowed()) ? send(200, o.body, o.type) : send(400, { error: 'rls' });
      }
      if (req.method === 'DELETE') {
        if (!(await allowed())) return send(400, {});
        for (const p of JSON.parse(body).prefixes) objects.delete(p);
        return send(200, []);
      }
      send(404, {});
    } catch (e) {
      send(e.code === '28000' ? 403 : 400, { code: e.code, message: e.message });
    }
  });
  await new Promise((r) => srv.listen(port, r));
  return { db, srv, objects };
}

if (process.argv[1]?.endsWith('mock-supabase.mjs')) {
  await start(Number(process.env.PORT ?? 54321));
  console.log('mock supabase on', process.env.PORT ?? 54321);
}
