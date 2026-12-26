import Manager from '@/components/Manager';
import { rpc } from '@/lib/db';
import type { Item, Prefs, Project } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const d = await rpc<{ company: string; budget: number | null; items: Item[]; projects?: Project[]; prefs?: Prefs } | null>('rcpt_shared', { p_share: (await params).token }).catch(() => null);
  if (!d) return <main className="gate"><div className="paper gate-paper"><h1>الرابط غير فعّال</h1><p>اطلب رابط جديد من الشخص اللي أرسله لك.</p></div></main>;
  return <Manager company={d.company} budget={d.budget} items={d.items} projects={d.projects ?? []} look={d.prefs?.look} />;
}
