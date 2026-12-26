import { detect, envKey } from './ai';
import { my } from './db';
import type { All, Statement } from './types';

/** كل بيانات المالك. ترمي Unauthorized إذا ما فيه جلسة صحيحة */
export async function loadAll(): Promise<All> {
  const [d, statements] = await Promise.all([my<All>('rcpt_all'), my<Statement[]>('rcpt_stmt_list')]), key = envKey();
  return { ...d, statements, account: { ...d.account, ai: Boolean(key), provider: key ? detect(key) : null } };
}
