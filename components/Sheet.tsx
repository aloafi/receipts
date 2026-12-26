'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { CATEGORIES, type Item } from '@/lib/types';
import { money } from '@/lib/stats';
import { ItemLog } from './History';
import { ProjectField } from './Projects';
import { I, Notice, VERIFIED } from './ui';

const toNumber = (s: string) => {
  const t = s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').replace(/[,٬\s]/g, '');
  return t === '' ? null : Number(t);
};

export default function Sheet({ item, ask, near = [], go, dup, today, vendors, projects, onClose, onSaved, onDeleted }: {
  item: Partial<Item>; ask?: string; near?: Item[]; go?: (i: Item) => void; dup: boolean; today: string; vendors: string[]; projects: string[]; onClose: () => void; onSaved: (i: Item) => void; onDeleted: (id: string) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState({ title: item.title ?? '', vendor: item.vendor ?? '', category: item.category ?? 'أخرى', amount: item.amount == null ? '' : String(item.amount), spent_on: item.spent_on ?? (item.id ? '' : today), note: item.note ?? '', project: item.project ?? '', vat: item.vat == null ? '' : String(item.vat) });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [img, setImg] = useState<string | null | undefined>(undefined);
  useEffect(() => { box.current?.showModal(); }, []);
  useEffect(() => {
    if (!item.file_id) return;
    let off = false, url = '';
    (async () => {
      try {
        const r = await fetch(`/api/files/${item.file_id}`);
        if (!r.ok) throw new Error();
        const b = await r.blob();
        url = b.type === 'application/pdf' ? await (await import('@/lib/verify')).drawPdf(await b.arrayBuffer(), 900) : URL.createObjectURL(b);
        if (!off) setImg(url);
      } catch { if (!off) setImg(null); }
    })();
    return () => { off = true; if (url.startsWith('blob:')) URL.revokeObjectURL(url); };
  }, [item.file_id]);
  const at = near.findIndex((i) => i.id === item.id), start = useRef(JSON.stringify(d)), dirty = JSON.stringify(d) !== start.current;
  const set = (k: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch { setErr('ما انحفظت. تأكد من الاتصال وجرّب مرة ثانية.'); setBusy(false); }
  };
  const save = (extra: Partial<Item> = {}) => {
    const amount = toNumber(d.amount);
    if (amount === null || !Number.isFinite(amount) || amount === 0) return setErr('اكتب المبلغ بالأرقام');
    if (!d.spent_on) return setErr('اختر التاريخ');
    const vat = toNumber(d.vat);
    if (vat !== null && (!Number.isFinite(vat) || vat < 0 || vat >= Math.abs(amount))) return setErr('الضريبة لازم تكون أقل من المبلغ');
    return run(async () => {
      onSaved(await api<Item>('items', 'POST', { ...d, title: d.title.trim() || (d.vendor.trim() ? `فاتورة ${d.vendor.trim()}` : 'فاتورة'), amount, vat, id: item.id, file_id: item.file_id, review: null, ...extra }));
    });
  };
  const del = () => run(async () => { await api('items', 'DELETE', { id: item.id }); onDeleted(item.id!); });

  return (
    <dialog ref={box} className="sheet" onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current?.close(); }}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <header><h2>{item.id ? 'تفاصيل الفاتورة' : 'فاتورة جديدة'}</h2><button type="button" className="icon" aria-label="إغلاق" onClick={() => box.current?.close()}><I.x /></button></header>
        {go && near.length > 1 && at >= 0 && <div className="walk"><button type="button" className="icon" aria-label="الفاتورة السابقة" disabled={at === 0 || dirty} onClick={() => go(near[at - 1])}><I.more className="flip" /></button><span>{dirty ? 'احفظ التعديل عشان تنتقل' : <>{at + 1} من {near.length}</>}</span><button type="button" className="icon" aria-label="الفاتورة التالية" disabled={at === near.length - 1 || dirty} onClick={() => go(near[at + 1])}><I.more /></button></div>}
        {ask && <Notice tone="warn">{ask}</Notice>}
        {item.review && <Notice tone="warn">{item.review}</Notice>}
        {dup && <Notice tone="warn" action={<button type="button" className="link" disabled={busy} onClick={() => save({ dup_ok: true })}>مو مكررة</button>}>فيه فاتورة ثانية بنفس الجهة والتاريخ والمبلغ.</Notice>}
        {item.verified && <p className="trust"><I.seal width={18} height={18} />{VERIFIED[item.verified]}</p>}
        {item.file_id && (img !== null
          ? <a className="shot" href={`/api/files/${item.file_id}`} target="_blank" rel="noreferrer">{img ? <img src={img} alt="صورة الفاتورة" onError={() => setImg(null)} /> : <span>نجيب الفاتورة...</span>}</a>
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
        <div className="two">
          <label className="field"><span>منها ضريبة</span><input inputMode="decimal" dir="ltr" value={d.vat} onChange={set('vat')} placeholder="اختياري" /></label>
          <label className="field"><span>ملاحظة</span><input value={d.note} onChange={set('note')} maxLength={500} /></label>
        </div>
        <ProjectField value={d.project} set={(project) => setD({ ...d, project })} names={projects} />
        {item.id && <ItemLog id={item.id} />}
        {err && <p className="hint bad" role="alert">{err}</p>}
        <footer>
          <button className="btn main" disabled={busy}>حفظ</button>
          {item.id && <button type="button" className="btn quiet" disabled={busy} onClick={del}>حذف</button>}
        </footer>
      </form>
    </dialog>
  );
}
