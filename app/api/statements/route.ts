import { my, route } from '@/lib/db';
import type { Statement } from '@/lib/types';

export const POST = route(async (req: Request) => {
  const b = await req.json();
  let sent: (Statement & { error?: string }) | null = null;
  if (b.action === 'send') {
    sent = await my('rcpt_stmt_send', { p_month: String(b.month ?? ''), p_note: String(b.note ?? '').trim(), p_files: Boolean(b.files), p_brief: Array.isArray(b.brief) ? b.brief.map(String) : [], p_answers: b.answers && typeof b.answers === 'object' && !Array.isArray(b.answers) ? b.answers : {} });
    if (sent?.error) return { error: sent.error };
  } else if (b.action === 'stop') await my('rcpt_stmt_stop', { p_id: b.id });
  else if (b.action === 'ack') await my('rcpt_stmt_ack');
  else return { error: 'bad' };
  return { sent, list: await my('rcpt_stmt_list') };
});
