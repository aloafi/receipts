import { AiError, detect, pickModel, PROVIDER_NAME } from '@/lib/ai';
import { my, route } from '@/lib/db';

export const maxDuration = 60;

export const POST = route(async (req: Request) => {
  const b = await req.json();
  if (b.action === 'company') return my('rcpt_company', { p_name: String(b.name ?? '').trim() });
  if (b.action === 'share') return { share: await my('rcpt_share', { p_on: Boolean(b.on) }) };
  if (b.action === 'ai_clear') return my('rcpt_ai_clear');
  if (b.action === 'ai') {
    await my('rcpt_file_get', { p_id: '00000000-0000-0000-0000-000000000000' }); // يتأكد من الجلسة قبل أي نداء خارجي
    const key = String(b.key ?? '').trim();
    if (key.length < 15 || /\s/.test(key)) return { error: 'المفتاح ناقص، انسخه كامل' };
    const provider = detect(key);
    try {
      const model = await pickModel(provider, key);
      await my('rcpt_ai_set', { p_provider: provider, p_model: model, p_key: key });
      return { provider, model };
    } catch (e) {
      const k = e instanceof AiError ? e.kind : 'other';
      const n = PROVIDER_NAME[provider];
      return { error: k === 'key' ? `${n} رفض المفتاح. تأكد إنك نسخته كامل وإنه مفعّل`
        : k === 'quota' ? `المفتاح صحيح لكن ما فيه رصيد في ${n}`
        : k === 'model' ? `المفتاح ما يوصل لموديل يقرأ الصور في ${n}`
        : `ما قدرنا نوصل ${n} الحين، جرّب بعد شوي` };
    }
  }
  return { error: 'bad' };
});
