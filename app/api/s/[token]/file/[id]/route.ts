import { route, rpc, signView } from '@/lib/db';

export const GET = route(async (_: Request, { params }: { params: Promise<{ token: string; id: string }> }) => {
  const { token, id } = await params;
  const path = /^[0-9a-f-]{36}$/.test(id) ? await rpc<string | null>('rcpt_stmt_file', { p_share: token, p_file: id }) : null;
  if (!path) return Response.json({ error: 'missing' }, { status: 404 });
  return Response.redirect(await signView(path, token), 302);
});
