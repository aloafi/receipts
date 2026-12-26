import { cookies } from 'next/headers';

// المفتاح هذا عام (publishable) ومصمم إنه يكون مكشوف. الحماية في قاعدة البيانات نفسها:
// الجداول مقفلة، وكل دالة تطلب رمز جلسة صحيح.
const URL_ = process.env.SUPABASE_URL ?? 'https://kolvgnjtcaqullcconef.supabase.co';
const KEY = process.env.SUPABASE_KEY ?? 'sb_publishable_qSEXQcAI2ZUm53bwX-r8QA_mYOAdrqn';
const BUCKET = 'receipts';

export const COOKIE = 'rcpt';
export const token = async () => (await cookies()).get(COOKIE)?.value ?? '';

export class Unauthorized extends Error {}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: KEY, 'content-type': 'application/json' },
    body: JSON.stringify(args),
    cache: 'no-store',
  });
  const text = await r.text();
  if (!r.ok) {
    if (text.includes('"28000"') || text.includes('unauthorized')) throw new Unauthorized();
    console.error('rpc', fn, r.status, text.slice(0, 300));
    throw new Error('db');
  }
  return (text ? JSON.parse(text) : null) as T;
}

/** نداء بصلاحية الجلسة الحالية */
export async function my<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const t = await token();
  if (!t) throw new Unauthorized();
  return rpc<T>(fn, { p_token: t, ...args });
}

async function storage(path: string, init: RequestInit) {
  const r = await fetch(`${URL_}/storage/v1${path}`, {
    ...init,
    headers: { apikey: KEY, 'x-rcpt-token': await token(), ...init.headers },
    cache: 'no-store',
  });
  if (!r.ok) {
    console.error('storage', init.method, r.status, (await r.text()).slice(0, 300));
    throw new Error('storage');
  }
  return r;
}

const json = { 'content-type': 'application/json' };

export async function signUpload(path: string) {
  const r = await storage(`/object/upload/sign/${BUCKET}/${path}`, { method: 'POST', headers: json, body: '{}' });
  return `${URL_}/storage/v1${(await r.json()).url}`;
}
export async function signView(path: string, share?: string) {
  const r = await storage(`/object/sign/${BUCKET}/${path}`, { method: 'POST', headers: { ...json, ...(share ? { 'x-rcpt-stmt': share } : {}) }, body: '{"expiresIn":600}' });
  return `${URL_}/storage/v1${(await r.json()).signedURL}`;
}
export async function download(path: string) {
  const r = await storage(`/object/authenticated/${BUCKET}/${path}`, { method: 'GET' });
  return Buffer.from(await r.arrayBuffer());
}
export async function remove(path: string | string[]) {
  await storage(`/object/${BUCKET}`, { method: 'DELETE', headers: json, body: JSON.stringify({ prefixes: [path].flat() }) });
}

/** يغلّف المسارات: يحوّل الأخطاء لردود مفهومة */
export function route<A extends unknown[]>(fn: (...a: A) => Promise<unknown>) {
  return async (...a: A) => {
    try {
      const out = await fn(...a);
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof Unauthorized) return Response.json({ error: 'unauthorized' }, { status: 401 });
      console.error(e);
      return Response.json({ error: 'server' }, { status: 500 });
    }
  };
}
