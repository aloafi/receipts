import { cookies } from 'next/headers';
import { COOKIE, my, route, rpc, token } from '@/lib/db';

type R = { token?: string; error?: string };

async function open(r: R) {
  if (!r.token) return { error: r.error ?? 'server' };
  (await cookies()).set(COOKIE, r.token, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production' && !process.env.INSECURE_COOKIE, sameSite: 'lax', path: '/', maxAge: 90 * 86400,
  });
  return { ok: true };
}

export const GET = route(async () => rpc('rcpt_status'));

export const POST = route(async (req: Request) => {
  const b = await req.json();
  if (b.action === 'setup') return open(await rpc<R>('rcpt_setup', { p_code: String(b.code ?? ''), p_password: String(b.password ?? '') }));
  if (b.action === 'login') return open(await rpc<R>('rcpt_login', { p_password: String(b.password ?? '') }));
  if (b.action === 'password') return my('rcpt_password', { p_old: String(b.old ?? ''), p_new: String(b.password ?? '') });
  if (b.action === 'logout') {
    await rpc('rcpt_logout', { p_token: await token() });
    (await cookies()).delete(COOKIE);
  }
  return { ok: true };
});
