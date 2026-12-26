'use client';
import type { ReactNode, SVGProps } from 'react';
import { money, round } from '@/lib/stats';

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
};

export function Notice({ tone, children, action }: { tone: 'warn' | 'info'; children: ReactNode; action?: ReactNode }) {
  return <div className={`notice ${tone}`}><I.warn /><p>{children}</p>{action}</div>;
}
