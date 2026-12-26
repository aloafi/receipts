'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, NoSession } from '@/lib/api';
import { hex, shrink } from '@/lib/image';
import type { Item, PendingFile } from '@/lib/types';

export type Job = {
  key: string; name: string; file?: File; note: string; id?: string;
  step: 'queue' | 'send' | 'wait' | 'read' | 'ok' | 'dup' | 'fail' | 'hold';
  msg?: string; items?: Item[]; tries: number;
};
export const LIVE = ['queue', 'send', 'wait', 'read'];

/** النسبة = الملفات اللي انقرت وانكتبت فعلاً من الكل. ما توصل 100 إلا إذا خلصت كلها */
export function progress(jobs: Job[], run: { at: number; base: number }, now = Date.now()) {
  const n = (...s: Job['step'][]) => jobs.filter((j) => s.includes(j.step)).length;
  // اللي ينتظر (مفتاح أو رصيد) يبقى محسوب من الباقي، وما نقول خلصنا وهو ما انقرأ
  const total = jobs.length, left = total - n('ok', 'dup', 'fail'), done = total - left;
  const sent = jobs.filter((j) => j.step !== 'queue' && j.step !== 'send').length;
  const fresh = done - run.base;
  // نقدّر الوقت من سرعة هذي الدفعة نفسها، وبعد ما يخلص عدد يكفي للتقدير
  const secs = left && fresh >= 4 ? ((now - run.at) / 1000 / fresh) * left : null;
  return { total, left, done, sent, written: n('ok', 'dup'), failed: n('fail'), pct: total ? Math.floor((done / total) * 100) : 0, secs };
}

export function leftText(s: number) {
  if (s < 50) return 'باقي أقل من دقيقة';
  const m = Math.ceil(s / 60);
  return `باقي تقريباً ${m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m <= 10 ? `${m} دقايق` : `${m} دقيقة`}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SEND = 4, READ = 3;

/** طابور الرفع والقراءة. يشتغل بالتوازي، وإذا الذكاء الاصطناعي طلب نهدّي نوقف ونكمل بروحنا */
export function useUploads(ai: boolean, onItems: (i: Item[]) => void, onLogout: () => void, onSettled: () => void) {
  const jobs = useRef<Job[]>([]);
  const [, bump] = useState(0);
  const busy = useRef({ send: 0, read: 0, until: 0 });
  const cb = useRef({ ai, onItems, onLogout, onSettled });
  cb.current = { ai, onItems, onLogout, onSettled };
  const pump = useRef(() => {});
  const run = useRef({ at: 0, base: 0 });
  const mark = () => { run.current = { at: Date.now(), base: jobs.current.filter((j) => ['ok', 'dup', 'fail'].includes(j.step)).length }; };

  const put = useCallback((j: Job, p: Partial<Job>) => {
    Object.assign(j, p);
    jobs.current = [...jobs.current];
    bump((n) => n + 1);
  }, []);

  const send = useCallback(async (j: Job) => {
    const f = j.file!;
    try {
      const sha = hex(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
      const { blob, mime } = await shrink(f);
      const r = await api<{ id?: string; url?: string; error?: string; status?: string }>('files', 'POST', { name: f.name, mime, size: blob.size, sha, note: j.note });
      if (r.error === 'duplicate') {
        if (r.status === 'done') return put(j, { step: 'dup', msg: 'مرفوعة من قبل', file: undefined });
        return put(j, { id: r.id, step: 'wait', file: undefined });
      }
      if (r.error || !r.url) return put(j, { step: 'fail', msg: r.error === 'too_big' ? 'الملف أكبر من 15 ميجا' : 'نوع الملف غير مدعوم', file: undefined });
      const up = await fetch(r.url, { method: 'PUT', headers: { 'content-type': mime }, body: blob });
      if (!up.ok && !/exists|Duplicate/i.test(await up.text())) throw new Error('put');
      await api(`files/${r.id}`, 'PATCH');
      put(j, { id: r.id, step: 'wait', file: undefined });
    } catch (e) {
      if (e instanceof NoSession) { put(j, { step: 'fail', msg: 'انتهت الجلسة' }); return cb.current.onLogout(); }
      if (j.tries < 2) { await sleep(1500 * (j.tries + 1)); return put(j, { step: 'queue', tries: j.tries + 1 }); }
      put(j, { step: 'fail', msg: 'انقطع الرفع، جرّب مرة ثانية' });
    }
  }, [put]);

  const read = useCallback(async (j: Job) => {
    try {
      const r = await api<{ items?: Item[]; error?: string; wait?: number; message?: string }>(`files/${j.id}/read`, 'POST');
      if (r.items) { cb.current.onItems(r.items); return put(j, { step: 'ok', items: r.items }); }
      if (r.error === 'rate') {
        if (j.tries >= 12) return put(j, { step: 'hold', msg: 'الذكاء الاصطناعي مشغول، كمّل بعد شوي' });
        busy.current.until = Math.max(busy.current.until, Date.now() + (r.wait ?? 15) * 1000);
        return put(j, { step: 'wait', tries: j.tries + 1 });
      }
      if (r.error === 'busy') { await sleep(8000); return put(j, { step: j.tries < 12 ? 'wait' : 'hold', tries: j.tries + 1 }); }
      if (r.error === 'done') return put(j, { step: 'ok' });
      if (r.error === 'no_ai' || r.error === 'stop') {
        for (const x of jobs.current) if (x.step === 'wait' || x === j) Object.assign(x, { step: 'hold', msg: r.message ?? 'ينتظر مفتاح الذكاء الاصطناعي' });
        return put(j, {});
      }
      put(j, { step: 'fail', msg: r.message ?? 'ما انقرت' });
    } catch (e) {
      if (e instanceof NoSession) { put(j, { step: 'hold', msg: 'انتهت الجلسة' }); return cb.current.onLogout(); }
      if (j.tries < 3) { await sleep(3000); return put(j, { step: 'wait', tries: j.tries + 1 }); }
      put(j, { step: 'hold', msg: 'انقطع الاتصال' });
    }
  }, [put]);

  pump.current = () => {
    const b = busy.current;
    const next = (s: Job['step']) => jobs.current.find((j) => j.step === s);
    const end = () => { pump.current(); if (!jobs.current.some((j) => LIVE.includes(j.step))) cb.current.onSettled(); };
    for (let j; b.send < SEND && (j = next('queue')); ) { b.send++; put(j, { step: 'send' }); send(j).finally(() => { b.send--; end(); }); }
    if (!cb.current.ai) { for (const j of jobs.current) if (j.step === 'wait') put(j, { step: 'hold', msg: 'ينتظر مفتاح الذكاء الاصطناعي' }); return; }
    const wait = b.until - Date.now();
    if (wait > 0) { if (next('wait')) setTimeout(() => pump.current(), wait + 50); return; }
    for (let j; b.read < READ && (j = next('wait')); ) { b.read++; put(j, { step: 'read' }); read(j).finally(() => { b.read--; end(); }); }
  };

  const add = useCallback((l: { file: File; note: string }[]) => {
    const t = Date.now();
    jobs.current = [...jobs.current.filter((j) => LIVE.includes(j.step)), ...l.map((x, i): Job => ({ key: `${t}-${i}`, name: x.file.name, file: x.file, note: x.note, step: 'queue', tries: 0 }))];
    mark();
    bump((n) => n + 1);
    pump.current();
  }, []);

  /** يكمل ملفات وصلت للقاعدة وما انقرت (مثلاً انقفل الموقع بالنص) */
  const resume = useCallback((files: PendingFile[]) => {
    const live = new Set(jobs.current.filter((j) => LIVE.includes(j.step)).map((j) => j.id));
    const l = files.filter((f) => f.status !== 'uploading' && !live.has(f.id));
    if (!l.length) return;
    const ids = new Set(l.map((f) => f.id));
    jobs.current = [...jobs.current.filter((j) => !ids.has(j.id ?? '')), ...l.map((f): Job => ({ key: f.id, id: f.id, name: f.name, note: f.note, step: 'wait', tries: 0 }))];
    mark();
    bump((n) => n + 1);
    pump.current();
  }, []);

  const retry = useCallback(() => {
    for (const j of jobs.current) if (j.step === 'hold' || (j.step === 'fail' && (j.file || j.id))) Object.assign(j, { step: j.id ? 'wait' : 'queue', tries: 0, msg: undefined });
    jobs.current = [...jobs.current];
    mark();
    bump((n) => n + 1);
    pump.current();
  }, []);

  const clear = useCallback(() => { jobs.current = jobs.current.filter((j) => LIVE.includes(j.step)); bump((n) => n + 1); }, []);

  const live = jobs.current.some((j) => LIVE.includes(j.step));
  const pct = progress(jobs.current, run.current).pct;
  useEffect(() => {
    if (!live) return;
    // الجوال يبقى صاحي لين تخلص، والنسبة تظهر في عنوان التبويب
    let lock: WakeLockSentinel | null = null, off = false;
    const hold = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (off) l.release(); else lock = l; }).catch(() => {}); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { off = true; lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', hold); document.title = 'الفواتير'; };
  }, [live]);
  useEffect(() => { if (live) document.title = `${pct}% الفواتير`; }, [live, pct]);

  const sending = jobs.current.some((j) => j.step === 'queue' || j.step === 'send');
  useEffect(() => {
    if (!sending) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', h);
    return () => removeEventListener('beforeunload', h);
  }, [sending]);

  return { jobs: jobs.current, run: run.current, pct, add, resume, retry, clear, sending, paused: busy.current.until > Date.now() };
}
