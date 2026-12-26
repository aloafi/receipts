import { my, route } from '@/lib/db';
import { CATEGORIES } from '@/lib/types';

const ids = (v: unknown) => (Array.isArray(v) ? v.map(String).slice(0, 2000) : []);

export const POST = route(async (req: Request) => {
  const b = await req.json();
  return { items: await my('rcpt_items_bulk', { p_ids: ids(b.ids), p_title: String(b.title ?? '').trim() || null, p_category: CATEGORIES.includes(b.category) ? b.category : null, p_project: typeof b.project === 'string' ? b.project.trim() : null }) };
});

export const DELETE = route(async (req: Request) => {
  await my('rcpt_trash_put', { p_ids: ids((await req.json()).ids) });
});
