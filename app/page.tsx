import App from '@/components/App';
import { rpc, token, Unauthorized } from '@/lib/db';
import { loadAll } from '@/lib/load';
import { today } from '@/lib/today';

export const dynamic = 'force-dynamic';

// البيانات توصل مع الصفحة نفسها، فالملخص يفتح جاهز بدون شاشة انتظار
export default async function Page() {
  try {
    if (await token()) return <App first={await loadAll()} ready today={today()} />;
  } catch (e) {
    if (!(e instanceof Unauthorized)) return <App first={null} ready today={today()} down />;
  }
  const ready = await rpc<{ ready: boolean }>('rcpt_status').then((r) => r.ready).catch(() => true);
  return <App first={null} ready={ready} today={today()} />;
}
