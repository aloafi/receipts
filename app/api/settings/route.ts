import { AiError, detect, envKey, pickModel, PROVIDER_NAME, validDate } from '@/lib/ai';
import { my, route } from '@/lib/db';
import { lookOf } from '@/lib/types';

export const maxDuration = 60;

export const POST = route(async (req: Request) => {
  const b = await req.json();
  if (b.action === 'company') return my('rcpt_company', { p_name: String(b.name ?? '').trim() });
  if (b.action === 'budget') {
    const n = Number(b.budget);
    return my('rcpt_budget', { p_budget: Number.isFinite(n) && n > 0 && n < 1e9 ? n : null });
  }
  if (b.action === 'prefs') {
    const l = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
    return my('rcpt_prefs', { p_prefs: { look: lookOf({ look: l(b.look) }), full: [...new Set(l(b.full).filter((d) => validDate(d)))].sort().slice(-1500), ...(validDate(b.saved) ? { saved: b.saved } : {}) } });
  }
  if (b.action === 'share') return { share: await my('rcpt_share', { p_on: Boolean(b.on) }) };
  if (b.action === 'ai_test') {
    await my('rcpt_file_get', { p_id: '00000000-0000-0000-0000-000000000000' }); // يتأكد من الجلسة قبل أي نداء خارجي
    const key = envKey();
    if (!key) return { error: 'ما وصل المفتاح للحين. تأكد من الاسم AI_API_KEY، وإنك سويت Redeploy بعد الحفظ' };
    const provider = detect(key), n = PROVIDER_NAME[provider];
    try {
      const model = await pickModel(provider, key);
      await my('rcpt_ai_model', { p_provider: provider, p_model: model });
      return { provider, model };
    } catch (e) {
      const k = e instanceof AiError ? e.kind : 'other';
      return { error: k === 'key' ? `${n} رفض المفتاح. تأكد إنك نسخته كامل وإنه مفعّل`
        : k === 'quota' ? `المفتاح صحيح لكن ما فيه رصيد في ${n}`
        : k === 'model' ? `المفتاح ما يوصل لموديل يقرأ الصور في ${n}`
        : `ما قدرنا نوصل ${n} الحين، جرّب بعد شوي` };
    }
  }
  return { error: 'bad' };
});
