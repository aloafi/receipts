-- الأيام اللي أكد المالك إنها كاملة تنحفظ مع الترتيب، فنوسّع الحد
create or replace function public.rcpt_prefs(p_token text, p_prefs jsonb) returns void language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.account set prefs = case when jsonb_typeof(p_prefs) = 'object' and length(p_prefs::text) < 30000 then p_prefs else '{}' end where id = 1;
end $$;
