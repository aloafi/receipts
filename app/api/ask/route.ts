import { AiError, detect, envKey, pickModel, understand } from '@/lib/ai';
import { my, route } from '@/lib/db';
import { DAYS, weekday } from '@/lib/stats';
import { today } from '@/lib/today';
import type { All } from '@/lib/types';

export const maxDuration = 60;

export const POST = route(async (req: Request) => {
  const q = String((await req.json()).q ?? '').trim().slice(0, 300);
  const d = await my<All>('rcpt_all'), key = envKey();
  if (!q) return { error: 'اكتب سؤالك' };
  if (!key) return { error: 'الأسئلة تحتاج مفتاح الذكاء الاصطناعي' };
  const dates = d.items.map((i) => i.spent_on).filter((x): x is string => !!x).sort(), t = today();
  if (!dates.length) return { error: 'ارفع فواتير أول' };
  const provider = detect(key), o = { provider, key, q, today: t, weekday: DAYS[weekday(t)], vendors: [...new Set(d.items.map((i) => i.vendor).filter(Boolean))].slice(0, 200), projects: d.projects.map((p) => p.name).slice(0, 200), first: dates[0], last: dates[dates.length - 1] };
  const pick = async () => { const model = await pickModel(provider, key); await my('rcpt_ai_model', { p_provider: provider, p_model: model }); return model; };
  try {
    const model = d.account.provider === provider && d.account.model ? d.account.model : await pick();
    try { return { question: await understand({ ...o, model }) }; } catch (e) {
      if (e instanceof AiError && e.kind === 'model') return { question: await understand({ ...o, model: await pick() }) };
      throw e;
    }
  } catch (e) {
    const k = e instanceof AiError ? e.kind : 'other';
    return { error: k === 'rate' ? 'الذكاء الاصطناعي مشغول، جرّب بعد شوي' : k === 'quota' ? 'خلص رصيد مفتاح الذكاء الاصطناعي' : k === 'key' ? 'مفتاح الذكاء الاصطناعي مرفوض' : 'ما فهمنا السؤال، جرّب صياغة ثانية' };
  }
});
