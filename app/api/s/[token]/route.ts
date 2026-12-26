import { route, rpc } from '@/lib/db';

export const POST = route(async (req: Request, { params }: { params: Promise<{ token: string }> }) => {
  const p_share = (await params).token, b = await req.json();
  if (b.action === 'seen') return rpc('rcpt_stmt_seen', { p_share });
  if (b.action === 'decide') return rpc('rcpt_stmt_decide', { p_share, p_ok: b.ok === true, p_name: String(b.name ?? ''), p_reply: String(b.reply ?? '') });
  return { error: 'bad' };
});
