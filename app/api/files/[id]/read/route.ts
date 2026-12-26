import { AiError, pickModel, readReceipt, type Provider } from '@/lib/ai';
import { download, my, route } from '@/lib/db';
import { today } from '@/lib/today';

export const maxDuration = 60;

type Claim = { error?: string; path: string; mime: string; name: string; note: string; provider: Provider; model: string; key: string; vendors: string[] };

const MSG = {
  key: 'مفتاح الذكاء الاصطناعي مرفوض، حدّثه من الإعدادات',
  quota: 'خلص رصيد مفتاح الذكاء الاصطناعي أو حدّه اليومي',
  model: 'الموديل غير متاح لهذا المفتاح',
  other: 'ما قدر الذكاء الاصطناعي يقرأ الملف',
};

export const POST = route(async (_: Request, { params }: { params: Promise<{ id: string }> }) => {
  const p_id = (await params).id;
  const set = (p_status: string, p_error: string | null) => my('rcpt_file_set', { p_id, p_status, p_error });
  const c = await my<Claim>('rcpt_file_claim', { p_id });
  if (c.error) return { error: c.error };
  try {
    const doc = { mime: c.mime, name: c.name, data: (await download(c.path)).toString('base64') };
    const run = (model: string) => readReceipt({ ...c, model, doc, today: today() });
    let items;
    try {
      items = await run(c.model);
    } catch (e) {
      if (!(e instanceof AiError) || e.kind !== 'model') throw e;
      const model = await pickModel(c.provider, c.key);
      await my('rcpt_ai_set', { p_provider: c.provider, p_model: model, p_key: c.key });
      items = await run(model);
    }
    if (!items.length) {
      await set('failed', 'ما لقينا فاتورة في هذا الملف');
      return { error: 'empty', message: 'ما لقينا فاتورة في هذا الملف' };
    }
    return { items: await my('rcpt_file_done', { p_id, p_items: items }) };
  } catch (e) {
    if (e instanceof AiError && e.kind === 'rate') {
      await set('pending', null);
      return { error: 'rate', wait: e.wait };
    }
    const kind = e instanceof AiError && e.kind !== 'rate' ? e.kind : 'other';
    // مشكلة المفتاح مو مشكلة الملف: نخليه ينتظر بدل ما نعلّمه فاشل
    const stop = kind === 'key' || kind === 'quota';
    await set(stop ? 'pending' : 'failed', MSG[kind]);
    return { error: stop ? 'stop' : 'failed', message: MSG[kind] };
  }
});
