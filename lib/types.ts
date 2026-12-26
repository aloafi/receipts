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
export type All = { items: Item[]; files: PendingFile[]; account: Account };

export const CATEGORIES = [
  'مواصلات', 'وقود', 'أكل وضيافة', 'سكن وفنادق', 'طيران', 'اتصالات وإنترنت', 'اشتراكات وبرامج',
  'مشتريات ومكتب', 'صيانة', 'سحب نقدي', 'رسوم وخدمات', 'أخرى',
] as const;
