import { my, route } from '@/lib/db';

export const POST = route(async (req: Request) => {
  const b = await req.json(), n = Number(b.budget);
  return my('rcpt_project', { p_name: String(b.name ?? ''), p_new: String(b.rename ?? '').trim(), p_budget: b.budget != null && Number.isFinite(n) && n > 0 && n < 1e10 ? n : null });
});
