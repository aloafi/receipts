import { my, remove, route } from '@/lib/db';
import { CATEGORIES } from '@/lib/types';

const ids = (v: unknown) => (Array.isArray(v) ? v.map(String).slice(0, 2000) : []);

export const POST = route(async (req: Request) => {
  const b = await req.json();
  return { items: await my('rcpt_items_bulk', { p_ids: ids(b.ids), p_title: String(b.title ?? '').trim() || null, p_category: CATEGORIES.includes(b.category) ? b.category : null }) };
});

export const DELETE = route(async (req: Request) => {
  const paths = await my<string[]>('rcpt_items_drop', { p_ids: ids((await req.json()).ids) });
  if (paths.length) await remove(paths).catch(() => {});
});
