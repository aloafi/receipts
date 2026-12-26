-- دوال قديمة ما عاد الموقع يناديها (حذف مباشر بدون سلة، ومفتاح داخل القاعدة). تبقى موجودة وتنقفل من برا
revoke all on function public.rcpt_item_delete(text, uuid), public.rcpt_items_drop(text, uuid[]), public.rcpt_ai_set(text, text, text, text), public.rcpt_ai_clear(text) from public, anon, authenticated;
