import { detect, envKey } from './ai';
import { my } from './db';
import type { All } from './types';

/** كل بيانات المالك. ترمي Unauthorized إذا ما فيه جلسة صحيحة */
export async function loadAll(): Promise<All> {
  const d = await my<All>('rcpt_all'), key = envKey();
  return { ...d, account: { ...d.account, ai: Boolean(key), provider: key ? detect(key) : null } };
}
