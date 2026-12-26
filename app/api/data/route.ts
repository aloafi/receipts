import { detect, envKey } from '@/lib/ai';
import { my, route } from '@/lib/db';
import type { All } from '@/lib/types';

export const GET = route(async () => {
  const d = await my<All>('rcpt_all');
  const key = envKey();
  return { ...d, account: { ...d.account, ai: Boolean(key), provider: key ? detect(key) : null } };
});
