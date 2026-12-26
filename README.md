# الفواتير

موقع خاص بشخص واحد: يرفع صور أو ملفات PDF للفواتير، والذكاء الاصطناعي يقرأ الجهة والتاريخ والمبلغ، ويطلع ملخص صرف جاهز للمدير.

- **الواجهة والخادم:** Next.js على Vercel، وكل دفعة على `main` تنشر تلقائياً.
- **البيانات:** Supabase، مخطط `receipts` المستقل وحاوية تخزين خاصة. ملف القاعدة: `supabase/`، بالترتيب.
- **الحماية:** الجداول مقفلة، والوصول عن طريق دوال `rcpt_*` فقط، وكل دالة تتحقق من رمز الجلسة. مفتاح الذكاء الاصطناعي متغير بيئة في Vercel باسم `AI_API_KEY`، وينقرأ من الخادم فقط.
- **الذكاء الاصطناعي:** يتعرف على نوع المفتاح تلقائياً (Gemini, OpenAI, Claude, OpenRouter, Vercel AI Gateway).

- **الأرقام:** كل أرقام الملخص والتقرير والنص تطلع من `lib/view.ts`، والملاحظات والتوقع محسوبة في `lib/insights.ts` بمعادلات، مو من الذكاء الاصطناعي.
- **المطابقة:** `lib/verify.ts` يقارن المبلغ برمز الفاتورة الضريبية (ZATCA) أو بنص ملف PDF، بدون ذكاء اصطناعي.

## التجربة محلياً

بدون لمس القاعدة الحقيقية ولا صرف رصيد:

```bash
npm install
npm test                     # الحسابات والقاعدة
python3 dev/e2e.py out        # الرحلة كاملة (يحتاج الخوادم الوهمية تحت)
python3 dev/chaos.py          # نت متقطع وتحديث الصفحة بنص الرفع
python3 dev/stress.py out     # 4000 فاتورة وسهولة الوصول
node dev/mock-supabase.mjs &
node dev/mock-ai.mjs &
SUPABASE_URL=http://localhost:54321 AI_MOCK_URL=http://localhost:54322 AI_API_KEY=AIzaLocalMockKey0000 npm run dev
# ثم افتح http://localhost:3000/#setup=dev-setup-code
```
