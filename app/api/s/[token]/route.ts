import { route, rpc } from '@/lib/db';

const texts = (v: unknown) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).slice(0, 500).map(([k, t]) => [k, String(t).slice(0, 300)]));

export const POST = route(async (req: Request, { params }: { params: Promise<{ token: string }> }) => {
  const p_share = (await params).token, b = await req.json();
  if (b.action === 'seen') return rpc('rcpt_stmt_seen', { p_share });
  if (b.action === 'decide') return rpc('rcpt_stmt_decide', { p_share, p_ok: b.ok === true, p_name: String(b.name ?? ''), p_reply: String(b.reply ?? ''), p_marks: texts(b.marks) });
  return { error: 'bad' };
});
