'use client';
import { useEffect, useRef, useState, type ReactNode, type SVGProps } from 'react';
import { dateText, money, round } from '@/lib/stats';
import type { Item } from '@/lib/types';

export const Riyal = ({ n, exact }: { n: number; exact?: boolean }) => <span className="riyal"><bdi>{exact ? money(n) : round(n)}</bdi> <small>ريال</small></span>;

const P = (d: string) => function Icon(p: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}><path d={d} /></svg>;
};
export const I = {
  chart: P('M4 20V11M10 20V4M16 20v-7M21 20H3'),
  list: P('M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h5'),
  gear: P('M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5'),
  up: P('M12 16V4M7 9l5-5 5 5M4 16v4h16v-4'),
  cam: P('M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7'),
  x: P('M6 6l12 12M18 6L6 18'),
  ok: P('M5 12.5l4.5 4.5L19 7'),
  warn: P('M12 4l9 16H3zM12 10v4M12 17v.1'),
  pdf: P('M7 3h7l4 4v14H7zM14 3v4h4'),
  print: P('M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z'),
  sheet: P('M4 4h16v16H4zM4 10h16M4 15h16M10 4v16'),
  share: P('M12 15V3M8 7l4-4 4 4M5 12v8h14v-8'),
  search: P('M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13M15.5 15.5L20 20'),
  zip: P('M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10'),
  chat: P('M4 5h16v11H9l-5 4z'),
  arrow: P('M12 19V5M6 11l6-6 6 6'),
  edit: P('M4 20l4.2-1L19.5 7.7a2 2 0 0 0-2.8-2.8L5 16.2 4 20z'),
  bin: P('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5'),
  play: P('M4 5h16v11H4zM12 16v4M8 20h8'),
  more: P('M14 7l-5 5 5 5'),
  rise: P('M4 17l6-6 4 4 6-8M15 7h5v5'),
  fall: P('M4 7l6 6 4-4 6 8M15 17h5v-5'),
  eye: P('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5'),
  note: P('M5 12h14M5 7h14M5 17h9'),
  seal: P('M12 3l7 3v5.5c0 4.500-3 7.700-7 9.500-4-1.800-7-5-7-9.500V6zM8.800 12l2.200 2.200 4.200-4.400'),
};

export function Notice({ tone, children, action }: { tone: 'warn' | 'info'; children: ReactNode; action?: ReactNode }) {
  return <div className={`notice ${tone}`}><I.warn /><p>{children}</p>{action}</div>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog ref={box} className="sheet" onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current?.close(); }}>
      <div className="sheet-in">
        <header><h2>{title}</h2><button type="button" className="icon" aria-label="إغلاق" onClick={() => box.current?.close()}><I.x /></button></header>
        {children}
      </div>
    </dialog>
  );
}

export const VERIFIED = { qr: 'المبلغ مطابق لرمز الفاتورة الضريبية', text: 'المبلغ مطابق للمكتوب في الملف' };

export function Row({ i, onItem, flag, check }: { i: Item; onItem?: (i: Item) => void; flag?: string | null; check?: { on: boolean; set: () => void } }) {
  const body = <>
    {check && <span className={`tick${check.on ? ' on' : ''}`}>{check.on && <I.ok width={16} height={16} />}</span>}
    <span className="who">{i.title}{i.verified && <I.seal className="seal" width={16} height={16} aria-label={VERIFIED[i.verified]} />}<small>{[i.project, i.vendor && !i.title.includes(i.vendor) ? i.vendor : '', i.spent_on ? dateText(i.spent_on) : 'بدون تاريخ'].filter(Boolean).join('، ')}</small>{flag && <em><I.warn width={14} height={14} />{flag}</em>}</span>
    <span className="sum">{i.amount === null ? 'بدون مبلغ' : <Riyal n={i.amount} exact />}</span>
  </>;
  if (check) return <li><button className="row" role="checkbox" aria-checked={check.on} onClick={check.set}>{body}</button></li>;
  return <li>{onItem ? <button className="row" onClick={() => onItem(i)}>{body}</button> : <div className="row">{body}</div>}</li>;
}

/** الرقم يتحرك لما تتغير الفترة. أول تحميل يطلع جاهز على طول */
export function useCount(n: number) {
  const [v, setV] = useState(n), last = useRef(n);
  useEffect(() => {
    const from = last.current;
    last.current = n;
    if (from === n || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return setV(n);
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 450), e = 1 - (1 - p) ** 3; setV(p < 1 ? Math.round(from + (n - from) * e) : n); if (p < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    const safe = setTimeout(() => setV(n), 700);
    return () => { cancelAnimationFrame(id); clearTimeout(safe); };
  }, [n]);
  return v;
}
