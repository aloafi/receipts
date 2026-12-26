'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, NoSession } from '@/lib/api';
import { duplicates, range, receiptsWord } from '@/lib/stats';
import { today as now } from '@/lib/today';
import type { Account, All, Item, PendingFile } from '@/lib/types';
import Dashboard, { type Filter } from './Dashboard';
import Gate from './Gate';
import List from './List';
import { firstFilter } from './Manager';
import Settings from './Settings';
import Sheet from './Sheet';
import { I, Notice } from './ui';
import Upload from './Upload';
import { LIVE, useUploads } from './uploads';

type Tab = 'home' | 'upload' | 'list' | 'settings';
const TABS: [Tab, string, keyof typeof I][] = [['home', 'الملخص', 'chart'], ['upload', 'رفع', 'up'], ['list', 'الفواتير', 'list'], ['settings', 'الإعدادات', 'gear']];
const isTab = (s: string): s is Tab => TABS.some(([t]) => t === s);

export default function App() {
  const [today] = useState(now);
  const [data, setData] = useState<All | null>(null);
  const [state, setState] = useState<'load' | 'gate' | 'in' | 'down'>('load');
  const [tab, setTab] = useState<Tab>('home');
  const [f, setF] = useState<Filter | null>(null);
  const [sheet, setSheet] = useState<Partial<Item> | null>(null);

  const go = useCallback((t: Tab) => { setTab(t); history.replaceState(null, '', t === 'home' ? '/' : `#${t}`); scrollTo(0, 0); }, []);

  const load = useCallback(async () => {
    try {
      const d = await api<All>('data');
      setData(d); setState('in');
      return d;
    } catch (e) { setState((s) => (e instanceof NoSession ? 'gate' : s === 'in' ? s : 'down')); return null; }
  }, []);

  const addItems = useCallback((l: Item[]) => setData((d) => d && { ...d, items: [...l, ...d.items.filter((x) => !l.some((y) => y.id === x.id))] }), []);
  const up = useUploads(data?.account.ai ?? false, addItems, () => setState('gate'), load);
  const { resume } = up;

  const boot = useCallback(async () => {
    const d = await load();
    if (!d) return;
    setF((o) => o ?? firstFilter(d.items, now()));
    if (d.account.ai) resume(d.files.filter((x) => x.status === 'pending' || x.status === 'reading'));
  }, [load, resume]);

  useEffect(() => {
    const h = location.hash.slice(1);
    if (isTab(h)) setTab(h);
    boot();
  }, [boot]);

  const dups = useMemo(() => duplicates(data?.items ?? []), [data?.items]);
  const vendors = useMemo(() => [...new Set((data?.items ?? []).map((i) => i.vendor).filter(Boolean))], [data?.items]);

  if (state === 'load') return <main className="gate"><p className="none">لحظة...</p></main>;
  if (state === 'down') return <main className="gate"><div className="paper gate-paper"><h1>ما وصلنا للقاعدة</h1><p>تأكد من الاتصال وجرّب مرة ثانية.</p><button className="btn main wide" onClick={boot}>جرّب مرة ثانية</button></div></main>;
  if (state === 'gate' || !data || !f) return <Gate onIn={boot} />;

  const { items, account } = data;
  const live = up.jobs.filter((j) => LIVE.includes(j.step)).length;
  const liveIds = new Set(up.jobs.filter((j) => LIVE.includes(j.step)).map((j) => j.id));
  const stuck = data.files.filter((x) => x.status !== 'uploading' && !liveIds.has(x.id));
  const review = items.filter((i) => i.review || i.amount === null || !i.spent_on || dups.has(i.id)).length + stuck.length;
  const setAccount = (p: Partial<Account>) => setData((d) => d && { ...d, account: { ...d.account, ...p } });
  const retry = (l: PendingFile[]) => { resume(l); go('upload'); };
  const title = { home: 'الملخص', upload: 'رفع الفواتير', list: 'الفواتير', settings: 'الإعدادات' }[tab];

  return (
    <main className="page">
      <header className="top">
        <h1>{title}</h1>
        {tab === 'home' && items.length > 0 && <div className="tools">
          <button className="btn quiet" onClick={() => window.print()}><I.print /><span>PDF</span></button>
          <button className="btn quiet" onClick={async () => (await import('@/lib/excel')).exportExcel(items, range(f.preset, today, f.custom), today)}><I.sheet /><span>Excel</span></button>
        </div>}
      </header>

      {tab !== 'settings' && !account.ai && <Notice tone="info" action={<button className="link" onClick={() => go('settings')}>حط المفتاح</button>}>الذكاء الاصطناعي ينتظر مفتاحك عشان يقرأ الفواتير عنك.</Notice>}
      {tab === 'home' && review > 0 && live === 0 && <Notice tone="warn" action={<button className="link" onClick={() => go('list')}>راجعها</button>}>{receiptsWord(review)} تحتاج نظرة منك.</Notice>}

      {tab === 'home' && (items.length ? <Dashboard items={items} today={today} company={account.company} f={f} set={setF} onItem={setSheet} onList={() => go('list')} />
        : <div className="paper start"><h2>هنا يطلع ملخص الصرف</h2><p>ارفع أول فاتورة، والأرقام والمتوسطات تطلع لحالها.</p><button className="btn main" onClick={() => go('upload')}><I.up />ارفع فواتير</button></div>)}
      {tab === 'upload' && <Upload jobs={up.jobs} run={up.run} sending={up.sending} ai={account.ai} start={up.add} retry={up.retry} clear={up.clear} go={go} manual={() => setSheet({})} reviewCount={review} />}
      {tab === 'list' && <List items={items} files={stuck} dups={dups} today={today} f={f} set={setF} onItem={setSheet} ai={account.ai}
        onManual={(x) => setSheet({ file_id: x.id, title: x.note })} onRetry={retry} onFileGone={(id) => setData({ ...data, files: data.files.filter((x) => x.id !== id) })} />}
      {tab === 'settings' && <Settings a={account} set={setAccount} onAi={() => resume(data.files.filter((x) => x.status !== 'uploading'))}
        onLogout={async () => { await api('auth', 'POST', { action: 'logout' }).catch(() => {}); setData(null); setF(null); go('home'); setState('gate'); }} />}

      <nav className="tabs">
        {TABS.map(([t, label, icon]) => {
          const Icon = I[icon], n = t === 'upload' ? (live ? `${up.pct}%` : '') : t === 'list' && review ? String(review) : '';
          return <button key={t} className={t === 'upload' ? 'up' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => go(t)}><Icon /><span>{label}</span>{n && <b><bdi>{n}</bdi></b>}</button>;
        })}
      </nav>

      {sheet && <Sheet key={sheet.id ?? sheet.file_id ?? 'new'} item={sheet} dup={!!sheet.id && dups.has(sheet.id)} today={today} vendors={vendors} onClose={() => setSheet(null)}
        onSaved={(i) => { setData((d) => d && { ...d, items: d.items.some((x) => x.id === i.id) ? d.items.map((x) => (x.id === i.id ? i : x)) : [i, ...d.items], files: d.files.filter((x) => x.id !== i.file_id) }); setSheet(null); }}
        onDeleted={(id) => { setData((d) => d && { ...d, items: d.items.filter((x) => x.id !== id) }); setSheet(null); }} />}
    </main>
  );
}
