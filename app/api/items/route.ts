import { validDate } from '@/lib/ai';
import { my, remove, route } from '@/lib/db';
import { CATEGORIES } from '@/lib/types';

export const POST = route(async (req: Request) => {
  const b = await req.json();
  const d: Record<string, unknown> = {};
  for (const k of ['title', 'vendor', 'note']) if (k in b) d[k] = String(b[k] ?? '').trim();
  if (CATEGORIES.includes(b.category)) d.category = b.category;
  if ('amount' in b) {
    const n = b.amount === null || b.amount === '' ? null : Number(b.amount);
    if (n !== null && (!Number.isFinite(n) || Math.abs(n) >= 1e9)) return Response.json({ error: 'amount' }, { status: 400 });
    d.amount = n;
  }
  if ('vat' in b) {
    const n = b.vat === null || b.vat === '' ? null : Number(b.vat);
    d.vat = n !== null && Number.isFinite(n) && n >= 0 && n < 1e9 ? n : null;
  }
  if ('spent_on' in b) d.spent_on = validDate(b.spent_on);
  if ('dup_ok' in b) d.dup_ok = Boolean(b.dup_ok);
  if ('review' in b && b.review === null) d.review = null;
  if (!b.id && b.file_id) d.file_id = b.file_id;
  return my('rcpt_item_save', { p_id: b.id ?? null, p_data: d });
});

export const PATCH = route(async (req: Request) => {
  const b = await req.json(), v = Number(b.vat);
  return my('rcpt_item_check', {
    p_id: b.id, p_verified: b.verified === 'qr' || b.verified === 'text' ? b.verified : null,
    p_vat: b.vat != null && Number.isFinite(v) && v >= 0 && v < 1e9 ? v : null, p_review: typeof b.review === 'string' ? b.review : null,
  });
});

export const DELETE = route(async (req: Request) => {
  const p = await my<string | null>('rcpt_item_delete', { p_id: (await req.json()).id });
  if (p) await remove(p).catch(() => {});
});
