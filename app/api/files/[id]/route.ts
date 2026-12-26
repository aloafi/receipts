import { my, remove, route, signView } from '@/lib/db';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_: Request, { params }: Ctx) => {
  const f = await my<{ path: string } | null>('rcpt_file_get', { p_id: (await params).id });
  if (!f) return Response.json({ error: 'missing' }, { status: 404 });
  return Response.redirect(await signView(f.path), 302);
});

// الملف وصل للتخزين وصار جاهز للقراءة
export const PATCH = route(async (_: Request, { params }: Ctx) => {
  await my('rcpt_file_set', { p_id: (await params).id, p_status: 'pending', p_error: null });
});

export const DELETE = route(async (_: Request, { params }: Ctx) => {
  const p = await my<string | null>('rcpt_file_delete', { p_id: (await params).id });
  if (p) await remove(p).catch(() => {});
});
