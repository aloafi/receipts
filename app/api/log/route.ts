import { my, route } from '@/lib/db';

export const GET = route(async (req: Request) => {
  const id = new URL(req.url).searchParams.get('item');
  return { log: await my('rcpt_log', { p_item: id && /^[0-9a-f-]{36}$/.test(id) ? id : null }) };
});
