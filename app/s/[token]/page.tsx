import type { Metadata } from 'next';
import StatementView from '@/components/StatementView';
import { rpc } from '@/lib/db';
import type { OpenStatement } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'كشف مصاريف للاعتماد', description: 'افتح الكشف وراجعه واعتمده' };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, d = await rpc<OpenStatement | null>('rcpt_stmt_open', { p_share: token }).catch(() => null);
  if (!d) return <main className="gate"><div className="paper gate-paper"><h1>الكشف غير متاح</h1><p>يمكن انرسلت منه نسخة أحدث أو توقف الرابط. اطلب الرابط الجديد من الشخص اللي أرسله لك.</p></div></main>;
  return <StatementView token={token} first={d} />;
}
