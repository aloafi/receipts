-- ترتيب «النظرة»: وش يظهر فيها وبأي ترتيب. نفس الترتيب يظهر في رابط المدير
alter table receipts.account add column if not exists prefs jsonb not null default '{}';

create or replace function public.rcpt_all(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(receipts.item_json(i) order by i.spent_on desc nulls first, i.created_at desc), '[]') from receipts.items i),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'note',f.note,'project',f.project,'status',f.status,'error',f.error,'created_at',f.created_at) order by f.created_at), '[]') from receipts.files f where f.status <> 'done'),
    'projects', receipts.project_list(),
    'account', (select jsonb_build_object('company',a.company,'share',a.share_token,'provider',a.ai_provider,'model',a.ai_model,'budget',a.budget,'prefs',a.prefs) from receipts.account a)
  );
end $$;

create or replace function public.rcpt_shared(p_share text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  if length(coalesce(p_share,'')) < 20 or not exists (select 1 from receipts.account where share_token = p_share) then return null; end if;
  return jsonb_build_object(
    'company', (select company from receipts.account), 'budget', (select budget from receipts.account), 'projects', receipts.project_list(), 'prefs', (select prefs from receipts.account),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'vendor',i.vendor,'category',i.category,'amount',i.amount,'spent_on',i.spent_on,'review',i.review,'vat',i.vat,'verified',i.verified,'project',i.project) order by i.spent_on desc), '[]') from receipts.items i where i.amount is not null and i.spent_on is not null)
  );
end $$;

create or replace function public.rcpt_prefs(p_token text, p_prefs jsonb) returns void language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.account set prefs = case when jsonb_typeof(p_prefs) = 'object' and length(p_prefs::text) < 2000 then p_prefs else '{}' end where id = 1;
end $$;
revoke all on function public.rcpt_prefs(text, jsonb) from public;
grant execute on function public.rcpt_prefs(text, jsonb) to anon, authenticated;
