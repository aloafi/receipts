-- مفتاح الذكاء الاصطناعي صار متغير بيئة في Vercel (AI_API_KEY). القاعدة تحفظ اسم الموديل المختار فقط.
create or replace function public.rcpt_file_claim(p_token text, p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare f receipts.files; a receipts.account;
begin
  perform receipts.guard(p_token);
  select * into f from receipts.files where id = p_id for update;
  if not found then return jsonb_build_object('error','missing'); end if;
  if f.status = 'done' then return jsonb_build_object('error','done'); end if;
  if f.status = 'reading' and f.claimed_at > now() - interval '75 seconds' then return jsonb_build_object('error','busy'); end if;
  select * into a from receipts.account;
  update receipts.files set status = 'reading', error = null, claimed_at = now() where id = p_id;
  return jsonb_build_object('path',f.path,'mime',f.mime,'name',f.name,'note',f.note,'provider',a.ai_provider,'model',a.ai_model,
    'vendors',(select coalesce(jsonb_agg(v.vendor),'[]') from (select vendor from receipts.items where vendor <> '' group by vendor order by count(*) desc limit 40) v));
end $$;

create or replace function public.rcpt_ai_model(p_token text, p_provider text, p_model text) returns void language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.account set ai_provider = p_provider, ai_model = p_model where id = 1;
end $$;
revoke all on function public.rcpt_ai_model(text, text, text) from public;
grant execute on function public.rcpt_ai_model(text, text, text) to anon, authenticated;
