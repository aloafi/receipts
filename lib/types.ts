export type Item = {
  id: string;
  file_id?: string | null;
  title: string;
  vendor: string;
  category: string;
  amount: number | null;
  orig_amount?: number | null;
  orig_currency?: string | null;
  spent_on: string | null;
  spent_time?: string | null;
  receipt_no?: string | null;
  note?: string;
  project?: string;
  by_ai?: boolean;
  review: string | null;
  dup_ok?: boolean;
  vat?: number | null;
  verified?: 'qr' | 'text' | null;
  checked_at?: string | null;
  created_at?: string;
};

export type PendingFile = {
  id: string;
  name: string;
  mime: string;
  note: string;
  status: 'uploading' | 'pending' | 'reading' | 'failed';
  error: string | null;
};

export const BLOCKS = { months: 'مقارنة الأشهر', ask: 'اسأل عن الصرف', brief: 'الخلاصة', detail: 'تفصيل الصرف', top: 'أعلى الفواتير', trend: 'الصرف مع الوقت', calendar: 'تقويم الصرف', budget: 'الميزانية', projects: 'المشاريع' } as const;
export type Block = keyof typeof BLOCKS;
export const LOOK: Block[] = ['months', 'detail', 'brief', 'top', 'ask'];
export type Prefs = { look?: string[]; full?: string[]; saved?: string };
export const lookOf = (p?: Prefs | null): Block[] => { const l = [...new Set(p?.look ?? [])].filter((b): b is Block => b in BLOCKS); return l.length ? l : LOOK; };

export type Account = { company: string; share: string | null; provider: string | null; model: string | null; ai: boolean; budget: number | null; prefs?: Prefs };
export type Statement = {
  id: string; month: string; token: string | null; active: boolean; status: 'sent' | 'approved' | 'returned'; note: string; show_files: boolean; total: number; count: number;
  reply: string; reply_name: string; acked: boolean; sent_at: string; seen_at: string | null; decided_at: string | null; changed: boolean; again: boolean;
  marks: { id: string; text: string; title: string; amount: number; spent_on: string }[];
};
/** اللي تغيّر بين النسخة المرجّعة والنسخة الجديدة */
export type Followup = { total: number; reply: string; reply_name: string; rows: { id: string; title: string; mark: string | null; answer: string | null; was: number | null; now: number | null; was_on: string | null; now_on: string | null }[] };
export type OpenStatement = {
  month: string; company: string; note: string; brief: string[]; show_files: boolean; total: number; count: number; budget: number | null; prev_total: number | null;
  status: Statement['status']; reply: string; reply_name: string; sent_at: string; decided_at: string | null; items: Item[]; marks: Record<string, string>; followup: Followup | null;
};
export type Project = { name: string; budget: number | null };
export type All = { build?: string; projects: Project[]; items: Item[]; files: PendingFile[]; account: Account; statements: Statement[] };

export const CATEGORIES = [
  'مواصلات', 'وقود', 'أكل وضيافة', 'سكن وفنادق', 'طيران', 'اتصالات وإنترنت', 'اشتراكات وبرامج',
  'مشتريات ومكتب', 'صيانة', 'سحب نقدي', 'رسوم وخدمات', 'أخرى',
] as const;
