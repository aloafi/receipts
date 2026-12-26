import { averages, counted, group, inside, sum, type Range } from './stats';
import type { Item } from './types';

export async function workbook(items: Item[], r: Range, today: string): Promise<Blob> {
  const { default: write } = await import('write-excel-file/browser');
  const list = items.filter(counted).filter((i) => inside(i, r)).sort((a, b) => a.spent_on.localeCompare(b.spent_on));
  const H = (value: string) => ({ value, fontWeight: 'bold' as const, backgroundColor: '#14204a', textColor: '#ffffff', align: 'right' as const });
  const S = (value: string) => ({ value, type: String, align: 'right' as const });
  const N = (value: number) => ({ value, type: Number, format: '#,##0.00' });
  const D = (d: string) => ({ value: new Date(`${d}T00:00:00Z`), type: Date, format: 'yyyy-mm-dd' });
  const avg = averages(list, r, today);
  const block = (title: string, key: (i: Item) => string) => [
    [H(title), H('العدد'), H('المجموع'), H('المتوسط')],
    ...group(list, key).map((g) => [S(g.name || 'بدون جهة'), { value: g.count, type: Number }, N(g.total), N(g.total / g.count)]),
    [],
  ];
  return write([
    {
      sheet: 'الفواتير', rightToLeft: true, stickyRowsCount: 1,
      columns: [{ width: 13 }, { width: 30 }, { width: 20 }, { width: 18 }, { width: 20 }, { width: 14 }, { width: 14 }, { width: 16 }, { width: 34 }],
      data: [
        ['التاريخ', 'الفاتورة', 'الجهة', 'النوع', 'المشروع', 'المبلغ (ريال)', 'منها ضريبة', 'مطابقة الملف', 'ملاحظة'].map(H),
        ...list.map((i) => [D(i.spent_on), S(i.title), S(i.vendor), S(i.category), S(i.project ?? ''), N(i.amount), i.vat ? N(i.vat) : null, S(i.verified === 'qr' ? 'رمز الفاتورة' : i.verified === 'text' ? 'نص الملف' : ''), S(i.note ?? '')]),
        [H('المجموع'), null, null, null, null, { ...N(sum(list)), fontWeight: 'bold' as const }, null, null, null],
      ],
    },
    {
      sheet: 'الملخص', rightToLeft: true, columns: [{ width: 26 }, { width: 12 }, { width: 16 }, { width: 16 }],
      data: [
        [H('إجمالي الصرف'), N(sum(list))], [H('عدد الفواتير'), { value: list.length, type: Number }],
        [H('متوسط الفاتورة'), N(avg.receipt)], [H('المتوسط اليومي'), N(avg.day)], [H('المتوسط الشهري'), N(avg.month)], [],
        ...block('الشهر', (i) => i.spent_on!.slice(0, 7)), ...(list.some((i) => i.project) ? block('المشروع', (i) => i.project || 'بدون مشروع') : []), ...block('النوع', (i) => i.category), ...block('الجهة', (i) => i.vendor),
      ],
    },
  ]).toBlob();
}
