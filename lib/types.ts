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

export type Account = { company: string; share: string | null; provider: string | null; model: string | null; ai: boolean; budget: number | null };
export type Statement = {
  id: string; month: string; token: string | null; active: boolean; status: 'sent' | 'approved' | 'returned'; note: string; show_files: boolean; total: number; count: number;
  reply: string; reply_name: string; acked: boolean; sent_at: string; seen_at: string | null; decided_at: string | null; changed: boolean;
};
export type OpenStatement = {
  month: string; company: string; note: string; brief: string[]; show_files: boolean; total: number; count: number; budget: number | null; prev_total: number | null;
  status: Statement['status']; reply: string; reply_name: string; sent_at: string; decided_at: string | null; items: Item[];
};
export type All = { items: Item[]; files: PendingFile[]; account: Account; statements: Statement[] };

export const CATEGORIES = [
  'مواصلات', 'وقود', 'أكل وضيافة', 'سكن وفنادق', 'طيران', 'اتصالات وإنترنت', 'اشتراكات وبرامج',
  'مشتريات ومكتب', 'صيانة', 'سحب نقدي', 'رسوم وخدمات', 'أخرى',
] as const;
