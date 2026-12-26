'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { accepted, mimeOf, thumb } from '@/lib/image';
import { receiptsWord, round } from '@/lib/stats';
import { ProjectField } from './Projects';
import { I } from './ui';
import { leftText, LIVE, progress, type Job } from './uploads';

type Pick = { id: number; file: File; note: string; thumb: string | null };
let seq = 0;

export default function Upload({ jobs, run, sending, ai, projects, start, retry, clear, go, manual, reviewCount }: {
  jobs: Job[]; run: { at: number; base: number }; sending: boolean; ai: boolean; projects: string[]; start: (l: { file: File; note: string; project: string }[]) => void; retry: () => void; clear: () => void;
  go: (t: 'home' | 'list' | 'settings') => void; manual: () => void; reviewCount: number;
}) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const [note, setNote] = useState('');
  const [project, setProject] = useState('');
  const [bad, setBad] = useState(0);
  const [over, setOver] = useState(false);
  const files = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null);
  const chain = useRef(Promise.resolve());

  const add = useCallback((l: FileList | File[] | null) => {
    if (!l) return;
    const all = [...l], ok = all.filter(accepted);
    setBad(all.length - ok.length);
    const fresh = ok.map((file): Pick => ({ id: ++seq, file, note: '', thumb: null }));
    setPicks((p) => {
      const have = new Set(p.map((x) => `${x.file.name}|${x.file.size}|${x.file.lastModified}`));
      return [...p, ...fresh.filter((x) => !have.has(`${x.file.name}|${x.file.size}|${x.file.lastModified}`))];
    });
    // المصغّرات وحدة وحدة عشان الجوال ما يعلّق مع عدد كبير
    for (const x of fresh) chain.current = chain.current.then(async () => { const t = await thumb(x.file); if (t) setPicks((p) => p.map((y) => (y.id === x.id ? { ...y, thumb: t } : y))); });
  }, []);

  useEffect(() => {
    const h = (e: ClipboardEvent) => { if (e.clipboardData?.files.length) add(e.clipboardData.files); };
    addEventListener('paste', h);
    return () => removeEventListener('paste', h);
  }, [add]);

  const submit = () => {
    start(picks.map((p) => ({ file: p.file, note: p.note.trim() || note.trim(), project: project.trim() })));
    picks.forEach((p) => p.thumb && URL.revokeObjectURL(p.thumb));
    setPicks([]); setNote(''); setBad(0);
  };

  return (
    <div className="upload">
      <input ref={files} type="file" multiple accept="image/*,application/pdf,.heic,.heif" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} data-testid="files" />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />

      {jobs.length > 0 && !picks.length && <Progress {...{ jobs, run, sending, ai, retry, clear, go, reviewCount }} />}

      <div className={`drop${over ? ' over' : ''}${picks.length ? ' small' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
        {!picks.length && <><h2>ارفع فواتيرك</h2><p>صور أو ملفات PDF، وتقدر تختار أكثر من 50 مرة وحدة.</p></>}
        <div className="pair">
          <button className="btn main" onClick={() => files.current?.click()}><I.up />{picks.length ? 'زيد ملفات' : 'اختر الفواتير'}</button>
          <button className="btn quiet touch" onClick={() => cam.current?.click()}><I.cam />صوّر فاتورة</button>
        </div>
        {!picks.length && <button className="link" onClick={manual}>أو اكتبها بنفسك بدون ملف</button>}
      </div>
      {bad > 0 && <p className="hint bad">{bad} من الملفات مو صور ولا PDF، فما انضافت.</p>}

      {picks.length > 0 && <>
        <label className="field">
          <span>ملاحظة على الكل</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: مشاوير العملاء" maxLength={300} />
          <small>اختيارية. إذا تركتها فاضية، الذكاء الاصطناعي يكتب اسم الفاتورة عنك.</small>
        </label>
        <ProjectField value={project} set={setProject} names={projects} label="المشروع" />
        <ul className="picks">
          {picks.map((p) => (
            <li key={p.id}>
              <span className="thumb">{p.thumb ? <img src={p.thumb} alt="" /> : <I.pdf />}</span>
              <input value={p.note} onChange={(e) => setPicks((l) => l.map((x) => (x.id === p.id ? { ...x, note: e.target.value } : x)))} placeholder={mimeOf(p.file) === 'application/pdf' ? p.file.name : 'ملاحظة لهذي الفاتورة'} aria-label={`ملاحظة ${p.file.name}`} maxLength={300} />
              <button className="icon" aria-label={`شيل ${p.file.name}`} onClick={() => setPicks((l) => l.filter((x) => x.id !== p.id))}><I.x /></button>
            </li>
          ))}
        </ul>
        <div className="sticky"><button className="btn main wide" onClick={submit}>ارفع {receiptsWord(picks.length)}</button></div>
      </>}
    </div>
  );
}

const STEP: Record<Job['step'], string> = { queue: 'بالدور', send: 'ينرفع', wait: 'بالدور', read: 'نقرأها', ok: '', dup: 'مكررة', fail: 'ما ضبطت', hold: 'تنتظر' };

function Progress({ jobs, run, sending, ai, retry, clear, go, reviewCount }: { jobs: Job[]; run: { at: number; base: number }; sending: boolean; ai: boolean; retry: () => void; clear: () => void; go: (t: 'home' | 'list' | 'settings') => void; reviewCount: number }) {
  const n = (s: Job['step']) => jobs.filter((j) => j.step === s).length;
  const live = jobs.some((j) => LIVE.includes(j.step));
  const p = progress(jobs, run);
  const items = jobs.flatMap((j) => j.items ?? []);
  const total = items.reduce((a, i) => a + (i.amount ?? 0), 0);
  // الجديد يطلع فوق مثل ورقة تنطبع
  const order = { ok: 0, dup: 0, fail: 0, hold: 0, read: 1, send: 1, wait: 2, queue: 2 };
  const show = [...jobs].sort((a, b) => order[b.step] - order[a.step]).filter((j) => j.step !== 'queue' && j.step !== 'wait');
  const waiting = n('queue') + n('wait');
  return (
    <section className="paper printing" aria-live="polite">
      <div className="percent"><b><bdi>{p.pct}%</bdi></b><p><strong>{live ? `خلص ${p.done} من ${p.total}` : p.left ? `وقفنا عند ${p.done} من ${p.total}` : 'خلصنا'}</strong>{live ? (p.secs === null ? 'نحسب الوقت الباقي...' : leftText(p.secs)) : p.failed ? `${receiptsWord(p.failed)} ما انقرت` : p.left ? 'محفوظة وتنتظر القراءة' : receiptsWord(p.total)}</p></div>
      <progress max={p.total} value={p.done} aria-label="التقدم" />
      <dl className="counts">
        <div><dt>انرفع</dt><dd><bdi>{p.sent}</bdi></dd></div>
        <div><dt>انقرأ وانكتب</dt><dd><bdi>{p.written}</bdi></dd></div>
        <div><dt>باقي</dt><dd><bdi>{p.left}</bdi></dd></div>
        <div><dt>المجموع بالريال</dt><dd><bdi>{round(total)}</bdi></dd></div>
      </dl>
      {live && <p className="hint">{sending ? 'خل الصفحة مفتوحة لين يخلص الرفع.' : 'وصلت كلها. تقدر تقفل الصفحة، ونكمل القراءة أول ما ترجع.'}</p>}
      <ul className="lines">
        {show.map((j) => (j.items?.length ? j.items.map((i) => (
          <li key={i.id} className={i.review ? 'flag' : ''}><div><span>{i.title}</span><i /><bdi>{i.amount === null ? 'راجعها' : round(i.amount)}</bdi></div></li>
        )) : (
          <li key={j.key} className={j.step === 'fail' || j.step === 'hold' ? 'flag' : 'soft'}><div><span>{j.note || j.name}</span><i /><small>{j.msg ?? (j.step === 'ok' ? 'انحفظت' : STEP[j.step])}</small></div></li>
        )))}
        {waiting > 0 && <li className="soft"><div><span>{receiptsWord(waiting)} بالدور</span><i /></div></li>}
      </ul>
      {!live && <div className="pair">
        {!ai && n('hold') > 0 ? <button className="btn main" onClick={() => go('settings')}>حط مفتاح الذكاء الاصطناعي</button>
          : reviewCount > 0 ? <button className="btn main" onClick={() => go('list')}>راجع {receiptsWord(reviewCount)}</button>
          : <button className="btn main" onClick={() => { clear(); go('home'); }}>شوف الملخص</button>}
        {n('fail') + n('hold') > 0 && ai ? <button className="btn quiet" onClick={retry}>جرّب مرة ثانية</button> : <button className="btn quiet" onClick={clear}>إخفاء</button>}
      </div>}
    </section>
  );
}
