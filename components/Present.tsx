'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { round } from '@/lib/stats';
import type { View } from '@/lib/view';
import { Pace } from './charts';
import { I, Riyal } from './ui';

/** وضع العرض: شرائح ملء الشاشة بأرقام كبيرة للاجتماع. كل الأرقام من نفس مصدر الملخص */
export default function Present({ v, company, onClose }: { v: View; company: string; onClose: () => void }) {
  const [n, setN] = useState(0), box = useRef<HTMLDivElement>(null), x0 = useRef<number | null>(null);
  const d = v.dims[0], big = Math.max(...(d?.rows.map((r) => r.total) ?? [1]), 1), bars = v.t.buckets.length > 1 && v.t.buckets.length <= 16 ? v.t.buckets : null, top = Math.max(...(bars?.map((b) => b.total) ?? [1]), 1);
  const slides: { id: string; el: ReactNode }[] = [
    { id: 'total', el: <><p className="s-kick">{company ? `${company}، ` : ''}{v.label}</p><p className="s-total"><Riyal n={v.total} /></p><p className={`s-line ${v.verdict.tone === 'good' ? 'less' : v.verdict.tone === 'flat' ? '' : 'more'}`}>{v.verdict.text}</p>{v.why && <p className="s-kick">{v.why}</p>}</> },
{ id: 'kpi', el: <><h2>بالأرقام</h2><dl className="s-kpi">{v.kpis.map((k) => <div key={k.id}><dt>{k.name}</dt><dd>{k.money ? <Riyal n={k.now} /> : <bdi>{round(k.now)}</bdi>}</dd>{k.ref !== null && <dd className="s-ref">{k.refName} <bdi>{round(k.ref)}</bdi></dd>}</div>)}</dl></> },
    ...(v.line ? [{ id: 'pace', el: <><h2>مسار الصرف</h2><Pace line={v.line} forecast={v.forecast} nowName="الحالي" wasName={v.line.name} /></> }] : []),
    ...(bars ? [{ id: 'bars', el: <><h2>{v.t.unit === 'day' ? 'الصرف كل يوم' : v.t.unit === 'week' ? 'الصرف كل أسبوع' : 'الصرف كل شهر'}</h2><div className="hero-bars s-bars">{bars.map((b) => <div key={b.key}><span><i style={{ height: `${(b.total / top) * 100}%` }} /><b style={{ bottom: `${(b.total / top) * 100}%` }}><bdi>{round(b.total)}</bdi></b></span><small>{b.label}</small></div>)}</div></> }] : []),
    ...(v.month && v.run.length > 1 ? [{ id: 'months', el: <><h2>آخر {v.run.length} أشهر</h2><div className="hero-bars s-bars">{v.run.map((p) => { const h = `${(p.total / Math.max(...v.run.map((x) => x.total), 1)) * 100}%`; return <div key={p.key}><span><i className={p.key === v.month ? '' : 'dim'} style={{ height: h }} /><b style={{ bottom: h }}><bdi>{round(p.total)}</bdi></b></span><small>{p.name.split(' ')[0]}</small></div>; })}</div></> }] : []),
    ...(d ? [{ id: 'dim', el: <><h2>حسب {d.name}</h2><ol className="s-rank">{d.rows.slice(0, 6).map((r) => <li key={r.key}><span>{r.name}</span><b><Riyal n={r.total} /></b><i style={{ width: `${(r.total / big) * 100}%` }} /></li>)}</ol></> }] : []),
    ...(v.insights.length ? [{ id: 'why', el: <><h2>الخلاصة</h2><ul className="s-brief">{v.insights.slice(0, 4).map((i) => <li key={i.id}>{i.text}</li>)}</ul></> }] : []),
    ...(v.budget || v.forecast !== null ? [{ id: 'next', el: <><h2>{v.forecast !== null ? 'المتوقع نهاية الشهر' : 'الميزانية'}</h2><p className="s-total"><Riyal n={v.forecast ?? v.budget!} /></p>{v.budget && <p className={`s-line ${(v.forecast ?? v.total) > v.budget ? 'more' : 'less'}`}>{(v.forecast ?? v.total) > v.budget ? `فوق الميزانية بـ ${round((v.forecast ?? v.total) - v.budget)} ريال` : `ضمن ميزانية ${round(v.budget)} ريال`}</p>}</> }] : []),
  ];
  const go = useCallback((k: number) => setN((c) => Math.max(0, Math.min(slides.length - 1, c + k))), [slides.length]);
  useEffect(() => {
    const el = box.current!, key = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(1); } else if (e.key === 'ArrowRight' || e.key === 'PageUp') go(-1); else if (e.key === 'Escape') onClose(); };
    const full = () => { if (!document.fullscreenElement) onClose(); };
    let entered = false;
    el.focus();
    el.requestFullscreen?.().then(() => { entered = true; document.addEventListener('fullscreenchange', full); }).catch(() => {});
    document.body.style.overflow = 'hidden';
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', full); document.body.style.overflow = ''; if (entered && document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, [go, onClose]);
  return (
    <div ref={box} className="present" role="dialog" aria-label="عرض الملخص" tabIndex={-1} onPointerDown={(e) => { x0.current = e.clientX; }}
      onPointerUp={(e) => { if ((e.target as HTMLElement).closest('button')) return; const dx = x0.current === null ? 0 : e.clientX - x0.current; x0.current = null; if (Math.abs(dx) > 40) go(dx > 0 ? 1 : -1); else if (!(e.target as HTMLElement).closest('.pace-plot')) go(e.clientX < innerWidth / 3 * 2 ? 1 : -1); }}>
      <div className="s-top"><div className="s-steps">{slides.map((s, i) => <button key={s.id} aria-label={`شريحة ${i + 1} من ${slides.length}`} aria-current={i === n} onClick={() => setN(i)} />)}</div><button className="icon" aria-label="إنهاء العرض" onClick={onClose}><I.x /></button></div>
      <section key={slides[n].id} className="slide" data-slide={slides[n].id}>{slides[n].el}</section>
      <p className="s-foot">{n + 1} من {slides.length}</p>
    </div>
  );
}
