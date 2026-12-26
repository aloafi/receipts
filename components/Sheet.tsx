'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { CATEGORIES, type Item } from '@/lib/types';
import { money } from '@/lib/stats';
import { I, Notice } from './ui';

const toNumber = (s: string) => {
  const t = s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').replace(/[,٬\s]/g, '');
  return t === '' ? null : Number(t);
};

export default function Sheet({ item, dup, today, vendors, onClose, onSaved, onDeleted }: {
  item: Partial<Item>; dup: boolean; today: string; vendors: string[]; onClose: () => void; onSaved: (i: Item) => void; onDeleted: (id: string) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState({ title: item.title ?? '', vendor: item.vendor ?? '', category: item.category ?? 'أخرى', amount: item.amount == null ? '' : String(item.amount), spent_on: item.spent_on ?? (item.id ? '' : today), note: item.note ?? '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [img, setImg] = useState<'load' | 'ok' | 'no'>('load');
  useEffect(() => { box.current?.showModal(); }, []);
  const set = (k: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch { setErr('ما انحفظت. تأكد من الاتصال وجرّب مرة ثانية.'); setBusy(false); }
  };
  const save = (extra: Partial<Item> = {}) => {
    const amount = toNumber(d.amount);
    if (amount === null || !Number.isFinite(amount) || amount === 0) return setErr('اكتب المبلغ بالأرقام');
    if (!d.spent_on) return setErr('اختر التاريخ');
    return run(async () => {
      onSaved(await api<Item>('items', 'POST', { ...d, title: d.title.trim() || (d.vendor.trim() ? `فاتورة ${d.vendor.trim()}` : 'فاتورة'), amount, id: item.id, file_id: item.file_id, review: null, ...extra }));
    });
  };
  const del = () => run(async () => { await api('items', 'DELETE', { id: item.id }); onDeleted(item.id!); });

  return (
    <dialog ref={box} className="sheet" onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current?.close(); }}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <header><h2>{item.id ? 'تفاصيل الفاتورة' : 'فاتورة جديدة'}</h2><button type="button" className="icon" aria-label="إغلاق" onClick={() => box.current?.close()}><I.x /></button></header>
        {item.review && <Notice tone="warn">{item.review}</Notice>}
        {dup && <Notice tone="warn" action={<button type="button" className="link" disabled={busy} onClick={() => save({ dup_ok: true })}>مو مكررة</button>}>فيه فاتورة ثانية بنفس الجهة والتاريخ والمبلغ.</Notice>}
        {item.file_id && (img !== 'no'
          ? <a className="shot" href={`/api/files/${item.file_id}`} target="_blank" rel="noreferrer"><img src={`/api/files/${item.file_id}`} alt="صورة الفاتورة" onLoad={() => setImg('ok')} onError={() => setImg('no')} />{img === 'load' && <span>نجيب الصورة...</span>}</a>
          : <a className="btn quiet wide" href={`/api/files/${item.file_id}`} target="_blank" rel="noreferrer"><I.pdf />افتح ملف الفاتورة</a>)}
        <div className="two">
          <label className="field"><span>المبلغ بالريال</span><input inputMode="decimal" dir="ltr" value={d.amount} onChange={set('amount')} autoFocus={!item.id} />{item.orig_amount != null && <small>الأصلي <bdi>{money(item.orig_amount)} {item.orig_currency}</bdi></small>}</label>
          <label className="field"><span>التاريخ</span><input type="date" value={d.spent_on} onChange={set('spent_on')} /></label>
        </div>
        <label className="field"><span>الفاتورة تبع إيش</span><input value={d.title} onChange={set('title')} placeholder="فاتورة أوبر" maxLength={200} /></label>
        <div className="two">
          <label className="field"><span>الجهة</span><input value={d.vendor} onChange={set('vendor')} list="vendors" maxLength={120} /><datalist id="vendors">{vendors.map((v) => <option key={v} value={v} />)}</datalist></label>
          <label className="field"><span>النوع</span><select value={d.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        <label className="field"><span>ملاحظة</span><input value={d.note} onChange={set('note')} maxLength={500} /></label>
        {err && <p className="hint bad" role="alert">{err}</p>}
        <footer>
          <button className="btn main" disabled={busy}>حفظ</button>
          {item.id && (sure ? <button type="button" className="btn danger" disabled={busy} onClick={del}>تأكيد الحذف نهائياً</button> : <button type="button" className="btn quiet" onClick={() => setSure(true)}>حذف</button>)}
        </footer>
      </form>
    </dialog>
  );
}
