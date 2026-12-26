'use client';
import { useState, type ReactNode } from 'react';
import { receiptsWord } from '@/lib/stats';
import type { Item } from '@/lib/types';
import { summaryText, type View } from '@/lib/view';
import { Dialog, I } from './ui';

// أجزاء الموقع القديمة تختفي بعد أي نسخة جديدة، فالحل تحديث الصفحة مو إعادة المحاولة
const fail = (e: unknown) => (/chunk|dynamically imported|module script/i.test(String((e as Error)?.message ?? e)) ? 'نزلت نسخة أحدث من الموقع. حدّث الصفحة وجرّب' : 'ما قدرنا نجهز الملف، جرّب مرة ثانية');

export default function Export({ v, items, company, today, link, print, files, onClose }: { v: View; items: Item[]; company: string; today: string; link: string | null; print: () => void; files: boolean; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [pct, setPct] = useState<number | null>(null), [kind, setKind] = useState<'zip' | 'pdf'>('zip');
  const scoped = new Set(v.list.map((i) => i.id)), list = items.filter((i) => scoped.has(i.id));
  const has = list.filter((i) => i.file_id).length;
  const Option = ({ icon, title, note, go, off }: { icon: ReactNode; title: string; note: string; go: () => void; off?: boolean }) => <li><button className="option" onClick={go} disabled={off}>{icon}<span>{title}<small>{note}</small></span><I.more /></button></li>;

  if (text !== null) return (
    <Dialog title="ملخص للإرسال" onClose={onClose}>
      <textarea className="msg" value={text} onChange={(e) => setText(e.target.value)} rows={14} aria-label="نص الملخص" />
      <div className="pair">
        <a className="btn main" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><I.chat />أرسل بواتساب</a>
        <button className="btn quiet" onClick={async () => { try { await navigator.clipboard.writeText(text); setMsg('انتسخ النص'); } catch { setMsg('حدد النص وانسخه يدوياً'); } }}>نسخ النص</button>
      </div>
      {msg && <p className="hint good" role="status">{msg}</p>}
    </Dialog>
  );
  return (
    <Dialog title="تصدير ومشاركة" onClose={onClose}>
      <p className="lead">{v.label}، {receiptsWord(v.list.length)}</p>
      <ul className="options">
        <Option icon={<I.pdf />} title="تقرير PDF" note="تقرير رسمي للمدير مع كشف كل الفواتير" go={print} />
        <Option icon={<I.chat />} title="ملخص نصي" note="جاهز لواتساب أو الإيميل، وتقدر تعدله" go={() => { setMsg(''); setText(summaryText(v, company, link)); }} />
        <Option icon={<I.sheet />} title="ملف Excel" note="كل الفواتير والمتوسطات" go={async () => { setMsg(''); try { const [{ workbook }, { save }] = await Promise.all([import('@/lib/excel'), import('@/lib/zip')]); save(await workbook(list, v.r, today), `فواتير ${today}.xlsx`); } catch (e) { setMsg(fail(e)); } }} />
        {files && <Option icon={<I.pdf />} title={pct === null || kind !== 'pdf' ? 'أصول الفواتير في ملف PDF واحد' : `نجهز الملف ${pct}%`} note={has ? 'فهرس ثم كل فاتورة، ورقمها نفس رقمها في التقرير' : 'ما فيه ملفات في هذه الفترة'} off={pct !== null || !has}
          go={async () => { setKind('pdf'); setPct(0); setMsg(''); try { const r = await (await import('@/lib/bundle')).bundle(list, { company, label: v.label, today }, setPct); setMsg(r.missing ? `انحفظ ${r.files} ملف، و${r.missing} ما قدرنا نضيفها` : 'انحفظ الملف'); } catch (e) { console.warn(e); setMsg(fail(e)); } setPct(null); }} />}
        {files && <Option icon={<I.zip />} title={pct === null || kind !== 'zip' ? 'أصول الفواتير ZIP' : `نجهز الملفات ${pct}%`} note={has ? `${receiptsWord(has)} بأسماء مرتبة، ومعها Excel` : 'ما فيه ملفات في هذه الفترة'} off={pct !== null || !has}
          go={async () => { setKind('zip'); setPct(0); setMsg(''); try { const r = await (await import('@/lib/zip')).exportZip(list, v.r, today, setPct); setMsg(r.missing ? `انحفظ ${r.files} ملف، و${r.missing} ما قدرنا نجيبها` : 'انحفظ الملف'); } catch (e) { setMsg(fail(e)); } setPct(null); }} />}
      </ul>
      {pct !== null && <progress max={100} value={pct} />}
      {msg && <p className="hint" role="status">{msg}</p>}
    </Dialog>
  );
}
