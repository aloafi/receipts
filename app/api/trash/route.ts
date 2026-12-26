import { my, remove, route } from '@/lib/db';

const ids = (v: unknown) => (Array.isArray(v) ? v.map(String).slice(0, 2000) : []);

// يعرض السلة، وينظف اللي تجاوز 30 يوم
export const GET = route(async () => {
  const old = await my<string[]>('rcpt_trash_purge', { p_ids: null });
  if (old.length) await remove(old).catch(() => {});
  return { items: await my('rcpt_trash_list') };
});

export const POST = route(async (req: Request) => ({ items: await my('rcpt_trash_back', { p_ids: ids((await req.json()).ids) }) }));

export const DELETE = route(async (req: Request) => {
  const paths = await my<string[]>('rcpt_trash_purge', { p_ids: ids((await req.json()).ids) });
  if (paths.length) await remove(paths).catch(() => {});
});
