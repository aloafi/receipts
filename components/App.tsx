'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, NoSession } from '@/lib/api';
import { gaps } from '@/lib/gaps';
import { forecast } from '@/lib/insights';
import { addMonths, counted, daysWord, duplicates, inside, notesWord, range, receiptsWord, round, sum } from '@/lib/stats';
import { today as now } from '@/lib/today';
import type { Account, All, Item, PendingFile, Prefs, Project, Statement } from '@/lib/types';
import { analyze, matches, type Filter } from '@/lib/view';
import { yearly } from '@/lib/year';
import Ask from './Ask';
import Dashboard, { firstFilter } from './Dashboard';
import Export from './Export';
import type { Action } from './Exec';
import { Gaps } from './Gaps';
import Gate from './Gate';
import { Log, Toast, Trash, type Note } from './History';
import List from './List';
import Present from './Present';
import { Report, usePrint } from './Report';
import Settings from './Settings';
import Sheet from './Sheet';
import Statements from './Statements';
import { monthName } from './StatementView';
import { I, Notice } from './ui';
import { YearReport } from './Year';
import Upload from './Upload';
import { LIVE, useUploads, useVerify } from './uploads';

type Tab = 'home' | 'upload' | 'list' | 'settings';
const TABS: [Tab, string, keyof typeof I][] = [['home', 'الملخص', 'chart'], ['upload', 'رفع', 'up'], ['list', 'الفواتير', 'list'], ['settings', 'الإعدادات', 'gear']];
const isTab = (s: string): s is Tab => TABS.some(([t]) => t === s);

export default function App({ first, ready, today: day, down }: { first: All | null; ready: boolean; today: string; down?: boolean }) {
  const [today, setToday] = useState(day);
  const [data, setData] = useState<All | null>(first);
  const [state, setState] = useState<'gate' | 'in' | 'down'>(first ? 'in' : down ? 'down' : 'gate');
  const [offline, setOffline] = useState(false), [stale, setStale] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [f, setF] = useState<Filter | null>(() => (first ? firstFilter(first.items, day) : null));
  const [sheet, setSheet] = useState<Partial<Item> | null>(null);
  const [out, setOut] = useState(false);
  const [show, setShow] = useState(false);
  const [box, setBox] = useState<'trash' | 'log' | 'gaps' | null>(null), [toast, setToast] = useState<Note | null>(null);
  const [stmt, setStmt] = useState<string | null>(null);
  const hush = useCallback(() => setToast(null), []);
  const endShow = useCallback(() => setShow(false), []);
  const p = usePrint();

  const go = useCallback((t: Tab) => { setTab(t); history.replaceState(null, '', t === 'home' ? '/' : `#${t}`); scrollTo(0, 0); }, []);

  const load = useCallback(async () => {
    try {
      const d = await api<All>('data');
      setStale(!!d.build && d.build !== process.env.BUILD);
      setData(d); setState('in');
      return d;
    } catch (e) { setState((s) => (e instanceof NoSession ? 'gate' : s === 'in' ? s : 'down')); return null; }
  }, []);

  // مشروع جديد انكتب على فاتورة: ينضاف للقائمة على طول بدون تحميل
  const withNew = (d: All, l: Item[]): All['projects'] => { const n = [...new Set(l.map((i) => i.project ?? '').filter((p) => p && !d.projects.some((x) => x.name === p)))]; return n.length ? [...d.projects, ...n.map((name) => ({ name, budget: null }))] : d.projects; };
  const addItems = useCallback((l: Item[]) => setData((d) => d && { ...d, projects: withNew(d, l), items: [...l, ...d.items.filter((x) => !l.some((y) => y.id === x.id))] }), []);
  const up = useUploads(data?.account.ai ?? false, addItems, () => setState('gate'), load);
  const { resume } = up;
  const check = useVerify(data?.items ?? [], addItems);

  const boot = useCallback(async (got?: All | null) => {
    const d = got ?? (await load());
    if (!d) return;
    setF((o) => o ?? firstFilter(d.items, now()));
    if (d.account.ai) resume(d.files.filter((x) => x.status === 'pending' || x.status === 'reading'));
  }, [load, resume]);

  useEffect(() => {
    const h = location.hash.slice(1);
    if (isTab(h)) setTab(h);
    if (first) boot(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // يحدّث الأرقام لما ترجع للموقع بعد غياب، ويمسك انقطاع النت وتغيّر اليوم
  useEffect(() => {
    let left = 0;
    const seen = () => {
      if (document.hidden) { left = Date.now(); return; }
      setToday(now());
      if (left && Date.now() - left > 60_000 && state === 'in') load();
    };
    const net = () => { setOffline(!navigator.onLine); if (navigator.onLine && state === 'in') load(); };
    setOffline(!navigator.onLine);
    document.addEventListener('visibilitychange', seen);
    addEventListener('online', net); addEventListener('offline', net);
    return () => { document.removeEventListener('visibilitychange', seen); removeEventListener('online', net); removeEventListener('offline', net); };
  }, [load, state]);

  // نزلت نسخة أحدث والصفحة مفتوحة: نحدّثها لحالها إذا ما فيه رفع ولا نافذة ولا كتابة، وإلا نترك الزر للمالك
  const running = up.jobs.some((j) => LIVE.includes(j.step));
  useEffect(() => {
    if (!stale || running || !navigator.onLine) return;
    const a = document.activeElement;
    if (!document.querySelector('dialog[open], .present, .picks') && !(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) location.reload();
  }, [stale, running]);

  const dups = useMemo(() => duplicates(data?.items ?? []), [data?.items]);
  const holes = useMemo(() => gaps((data?.items ?? []).filter(counted), today, data?.account.prefs?.full), [data?.items, data?.account.prefs?.full, today]);
  const vendors = useMemo(() => [...new Set((data?.items ?? []).map((i) => i.vendor).filter(Boolean))], [data?.items]);

  // المطابقة تشتغل لحالها مرة لكل زيارة، بعد ما الصفحة تهدأ، وما تزاحم الرفع
  const checked = useRef(false), { todo, start: check1 } = check, idle = !up.jobs.some((j) => LIVE.includes(j.step));
  useEffect(() => {
    if (checked.current || state !== 'in' || !todo || !idle || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const t = setTimeout(() => { if (!document.hidden && navigator.onLine) { checked.current = true; check1(); } }, 2500);
    return () => clearTimeout(t);
  }, [state, todo, idle, check1]);

  const view = useMemo(() => (data && f && (out || show || p.on) ? analyze(data.items, f, today, data.account.budget) : null), [data, f, today, out, show, p.on]);

  if (state === 'down') return <main className="gate"><div className="paper gate-paper"><h1>ما وصلنا للقاعدة</h1><p>تأكد من الاتصال وجرّب مرة ثانية.</p><button className="btn main wide" onClick={() => boot()}>جرّب مرة ثانية</button></div></main>;
  if (state === 'gate' || !data || !f) return <Gate ready={ready} onIn={() => boot()} />;

  const { items, account } = data, used = new Set(items.map((i) => i.project)), projects = data.projects.map((p) => p.name).filter((n) => used.has(n) || data.projects.find((p) => p.name === n)!.budget);
  const live = up.jobs.filter((j) => LIVE.includes(j.step)).length;
  const liveIds = new Set(up.jobs.filter((j) => LIVE.includes(j.step)).map((j) => j.id));
  const stuck = data.files.filter((x) => x.status !== 'uploading' && !liveIds.has(x.id));
  const asks = new Map(data.statements.filter((s) => s.active && s.status === 'returned').flatMap((s) => s.marks.map((m) => [m.id, `${s.reply_name}: ${m.text}`] as const)));
  // التنقل بين الفواتير من داخل التفاصيل: اللي تحتاج نظرة مع بعض، والباقي بترتيب القائمة ونفس الفترة
  const flagged = (i: Item) => asks.has(i.id) || !!i.review || i.amount === null || !i.spent_on || dups.has(i.id);
  const review = items.filter((i) => flagged(i)).length + stuck.length;
  const setAccount = (p: Partial<Account>) => setData((d) => d && { ...d, account: { ...d.account, ...p } });
  const setPrefs = async (p: Prefs) => { const prefs = { ...account.prefs, ...p }; await api('settings', 'POST', { action: 'prefs', ...prefs }); setAccount({ prefs }); };
  const gone = (ids: Set<string>) => {
    setData((d) => d && { ...d, items: d.items.filter((x) => !ids.has(x.id)) });
    setToast({ text: `راحت ${receiptsWord(ids.size)} للسلة`, undo: async () => addItems((await api<{ items: Item[] }>('trash', 'POST', { ids: [...ids] })).items) });
  };
  const setStatements = (statements: Statement[]) => setData((d) => d && { ...d, statements });
  const fresh = data.statements.filter((s) => s.active && s.status !== 'sent' && !s.acked).length;
  const near = !sheet?.id ? [] : (() => { const me = items.find((i) => i.id === sheet.id); if (!me) return []; const r = range(f.preset, today, f.custom), l = flagged(me) ? items.filter(flagged) : items.filter((i) => !flagged(i) && matches(i, f) && inside(i, r)).sort((a, b) => b.spent_on!.localeCompare(a.spent_on!)); return l.includes(me) ? l : []; })();
  // كل اللي يحتاج قرار من المالك في قائمة وحدة، الأهم أول
  const decide = (to: (p: 'decide' | 'extra') => void): Action[] => {
    const out: Action[] = [], plain = f.category === null && f.vendor === null && f.project === null;
    for (const s of data.statements.filter((s) => s.active && s.status === 'returned')) out.push({ id: `back-${s.id}`, tone: 'bad', text: `${s.reply_name} رجّع كشف ${monthName(s.month)}`, note: s.marks.length ? `${notesWord(s.marks.length)} تنتظر ردك` : s.reply, label: 'رد عليه', run: () => { setStmt(s.month); to('extra'); } });
    const next = plain && account.budget ? forecast(items.filter(counted), today) : null, spent = sum(items.filter(counted).filter((i) => i.spent_on.startsWith(today.slice(0, 7))));
    if (account.budget && next && next > account.budget && spent <= account.budget) out.push({ id: 'risk', tone: 'watch', text: `المتوقع يتجاوز ميزانية الشهر بـ ${round(next - account.budget)} ريال`, note: 'شوف كم توفر لو قلّت الفواتير أو قيمتها.', label: 'جرّب حل', run: () => to('decide') });
    if (review > 0) out.push({ id: 'review', tone: 'watch', text: `${receiptsWord(review)} تحتاج نظرة منك`, note: 'أرقامها ممكن تكون ناقصة أو غير مؤكدة.', label: 'راجعها', run: () => go('list') });
    if (holes.length) out.push({ id: 'holes', tone: 'watch', text: `${daysWord(holes.length)} فيها فواتير أقل من المعتاد`, note: `يمكن فاتتك فواتير بحوالي ${round(holes.reduce((a, g) => a + g.guess, 0))} ريال.`, label: 'شوفها', run: () => setBox('gaps') });
    const last = addMonths(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
    if (items.some((i) => i.spent_on?.startsWith(last) && i.amount !== null) && !data.statements.some((s) => s.active && s.month === last)) out.push({ id: 'send', tone: 'info', text: `كشف ${monthName(last)} ما انرسل`, note: 'يراجعه مديرك ويعتمده من جواله.', label: 'جهّزه', run: () => { setStmt(last); to('extra'); } });
    return out;
  };
  const retry = (l: PendingFile[]) => { resume(l); go('upload'); };
  const title = { home: 'الملخص', upload: 'رفع الفواتير', list: 'الفواتير', settings: 'الإعدادات' }[tab];

  return (
    <main className="page">
      {(tab !== 'home' || !items.length) && <header className="top"><h1>{title}</h1></header>}

      {stale && !running && <Notice tone="info" action={<button className="link" onClick={() => location.reload()}>حدّث</button>}>نزلت نسخة أحدث من الموقع.</Notice>}
      {offline && <Notice tone="warn">ما فيه اتصال. تقدر تتصفح الأرقام، والتعديل والرفع ينتظر رجوع النت.</Notice>}
      {tab !== 'settings' && !account.ai && <Notice tone="info" action={<button className="link" onClick={() => go('settings')}>حط المفتاح</button>}>الذكاء الاصطناعي ينتظر مفتاحك عشان يقرأ الفواتير عنك.</Notice>}
      {tab === 'list' && holes.length > 0 && <Notice tone="info" action={<button className="link" onClick={() => setBox('gaps')}>شوفها</button>}>{daysWord(holes.length)} فيها فواتير أقل من المعتاد. يمكن فيه فواتير ما رفعتها.</Notice>}
      {tab === 'home' && live === 0 && check.state && (!check.state.done || check.state.ok + check.state.bad > 0) && <p className="quiet-line" role="status">{check.state.done ? [check.state.ok ? `${receiptsWord(check.state.ok)} مبلغها مطابق للملف الأصلي` : '', check.state.bad ? `${receiptsWord(check.state.bad)} تحتاج مراجعة` : ''].filter(Boolean).join('، و') : `نطابق المبالغ مع الملفات الأصلية ${check.state.pct}%`}</p>}

      {tab === 'home' && (items.length ? <Dashboard actions={decide} tools={<><button className="btn quiet" onClick={() => setShow(true)}><I.play /><span>عرض</span></button><button className="btn quiet" onClick={() => setOut(true)}><I.share /><span>تصدير</span></button></>} items={items} today={today} company={account.company} budget={account.budget} f={f} set={setF} projects={data.projects} onYear={p.print} prefs={account.prefs?.look} onLook={(look) => setPrefs({ look })} onProject={async (b) => { const r = await api<{ projects?: Project[] }>('projects', 'POST', b); if (!r.projects) throw new Error(); setData((d) => d && { ...d, projects: r.projects!, items: b.rename && b.rename !== b.name ? d.items.map((i) => (i.project === b.name ? { ...i, project: b.rename } : i)) : d.items }); }} onItem={setSheet} onList={() => go('list')} onBudget={async (n) => { await api('settings', 'POST', { action: 'budget', budget: n }); setAccount({ budget: n }); }} ask={account.ai ? <Ask items={items} onItem={setSheet} /> : undefined}
        extra={{ name: 'الكشوف', badge: fresh ? String(fresh) : undefined, open: () => { if (fresh) api<{ list: Statement[] }>('statements', 'POST', { action: 'ack' }).then((r) => setStatements(r.list)).catch(() => {}); },
          el: <Statements items={items} statements={data.statements} budget={account.budget} company={account.company} today={today} set={setStatements} onItem={setSheet} start={stmt} started={() => setStmt(null)} holes={holes} onHoles={() => setBox('gaps')} review={new Set(items.filter((i) => i.review || dups.has(i.id)).map((i) => i.id))} /> }} />
        : <div className="paper start"><h2>هنا يطلع ملخص الصرف</h2><p>ارفع أول فاتورة، والأرقام والمتوسطات تطلع لحالها.</p><button className="btn main" onClick={() => go('upload')}><I.up />ارفع فواتير</button></div>)}
      {tab === 'upload' && <Upload projects={projects} jobs={up.jobs} run={up.run} sending={up.sending} ai={account.ai} start={up.add} retry={up.retry} clear={up.clear} go={go} manual={() => setSheet({})} reviewCount={review} />}
      {tab === 'list' && <List asks={asks} projects={projects} items={items} files={stuck} dups={dups} today={today} f={f} set={setF} onItem={setSheet} ai={account.ai}
        onItems={addItems} onGone={gone}
        onManual={(x) => setSheet({ file_id: x.id, title: x.note })} onRetry={retry} onFileGone={(id) => setData({ ...data, files: data.files.filter((x) => x.id !== id) })} />}
      {tab === 'settings' && <Settings count={items.length} backup={async (step) => { const { account: { share: _, ...acc }, ...rest } = data, r = await (await import('@/lib/zip')).exportZip(items, { from: null, to: null }, today, step, { saved_at: new Date().toISOString(), account: acc, ...rest, statements: data.statements.map(({ token: __, ...s }) => s) }); if (!r.missing) await setPrefs({ saved: today }).catch(() => {}); return r; }} onTrash={() => setBox('trash')} onLog={() => setBox('log')} a={account} set={setAccount} onAi={() => resume(data.files.filter((x) => x.status !== 'uploading'))}
        onLogout={async () => { await api('auth', 'POST', { action: 'logout' }).catch(() => {}); setData(null); setF(null); go('home'); setState('gate'); }} />}

      <nav className="tabs">
        {TABS.map(([t, label, icon]) => {
          const Icon = I[icon], n = t === 'upload' ? (live ? `${up.pct}%` : '') : t === 'list' && review ? String(review) : t === 'home' && fresh ? String(fresh) : '';
          return <button key={t} className={t === 'upload' ? 'up' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => go(t)}><Icon /><span>{label}</span>{n && <b><bdi>{n}</bdi></b>}</button>;
        })}
      </nav>

      {box === 'trash' && <Trash onBack={addItems} onClose={() => setBox(null)} />}
      {box === 'gaps' && <Gaps list={holes} done={(d) => setPrefs({ full: [...(account.prefs?.full ?? []), ...d] })} onUpload={() => { setBox(null); go('upload'); }} onClose={() => setBox(null)} />}
      {box === 'log' && <Log items={items} onClose={() => setBox(null)} />}
      {toast && <Toast note={toast} onClose={hush} />}
      {out && view && <Export v={view} items={items} company={account.company} today={today} link={account.share ? `${location.origin}/m/${account.share}` : null} print={p.print} files onClose={() => setOut(false)} />}
      {show && view && <Present v={view} company={account.company} onClose={endShow} />}
      {p.on && (p.year ? <YearReport y={yearly(items.filter(counted), p.year, today, account.budget)} company={account.company} today={today} /> : view && <Report v={view} company={account.company} today={today} />)}

      {sheet && <Sheet key={sheet.id ?? sheet.file_id ?? 'new'} item={sheet} ask={sheet.id ? asks.get(sheet.id) : undefined} near={near} go={setSheet} dup={!!sheet.id && dups.has(sheet.id)} today={today} vendors={vendors} projects={projects} onClose={() => setSheet(null)}
        onSaved={(i) => { setData((d) => d && { ...d, projects: withNew(d, [i]), items: d.items.some((x) => x.id === i.id) ? d.items.map((x) => (x.id === i.id ? i : x)) : [i, ...d.items], files: d.files.filter((x) => x.id !== i.file_id) }); setSheet(null); }}
        onDeleted={(id) => { gone(new Set([id])); setSheet(null); }} />}
    </main>
  );
}
