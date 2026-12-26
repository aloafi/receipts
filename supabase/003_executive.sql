-- النسخة التنفيذية: ميزانية شهرية، ضريبة، نتيجة التحقق، وتعديل جماعي. كلها إضافات ما تمس البيانات الموجودة.
alter table receipts.account add column if not exists budget numeric(14,2);
alter table receipts.items add column if not exists vat numeric(14,2);
alter table receipts.items add column if not exists verified text check (verified in ('qr','text'));
alter table receipts.items add column if not exists checked_at timestamptz;

create or replace function receipts.item_json(i receipts.items) returns jsonb language sql stable set search_path = '' as
$$ select to_jsonb(i) - 'updated_at' $$;

create or replace function public.rcpt_all(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(receipts.item_json(i) order by i.spent_on desc nulls first, i.created_at desc), '[]') from receipts.items i),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'note',f.note,'status',f.status,'error',f.error,'created_at',f.created_at) order by f.created_at), '[]') from receipts.files f where f.status <> 'done'),
    'account', (select jsonb_build_object('company',a.company,'share',a.share_token,'provider',a.ai_provider,'model',a.ai_model,'budget',a.budget) from receipts.account a)
  );
end $$;

create or replace function public.rcpt_file_done(p_token text, p_id uuid, p_items jsonb) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare f receipts.files;
begin
  perform receipts.guard(p_token);
  select * into f from receipts.files where id = p_id for update;
  if not found then return '[]'; end if;
  if f.status <> 'done' then
    insert into receipts.items (file_id,title,vendor,category,amount,orig_amount,orig_currency,spent_on,spent_time,receipt_no,note,by_ai,review,vat)
    select p_id, left(x.title,200), left(x.vendor,120), x.category, x.amount, x.orig_amount, x.orig_currency, x.spent_on, x.spent_time, left(x.receipt_no,80), f.note, true, x.review, x.vat
    from jsonb_to_recordset(p_items) as x(title text, vendor text, category text, amount numeric, orig_amount numeric, orig_currency text, spent_on date, spent_time text, receipt_no text, review text, vat numeric);
    update receipts.files set status = 'done', error = null, claimed_at = null where id = p_id;
  end if;
  return (select coalesce(jsonb_agg(receipts.item_json(i)),'[]') from receipts.items i where i.file_id = p_id);
end $$;

-- تعديل المبلغ بيد المالك يلغي علامة التحقق القديمة
create or replace function public.rcpt_item_save(p_token text, p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare i receipts.items; d receipts.items;
begin
  perform receipts.guard(p_token);
  d := jsonb_populate_record(null::receipts.items, p_data);
  if p_id is null then
    insert into receipts.items (file_id,title,vendor,category,amount,spent_on,note,vat)
    values (d.file_id, left(coalesce(nullif(d.title,''),'فاتورة'),200), left(coalesce(d.vendor,''),120), coalesce(d.category,'أخرى'), d.amount, d.spent_on, left(coalesce(d.note,''),500), d.vat)
    returning * into i;
    if d.file_id is not null then update receipts.files set status = 'done', error = null where id = d.file_id; end if;
  else
    update receipts.items t set
      title = left(coalesce(nullif(d.title,''), t.title),200),
      vendor = left(coalesce(d.vendor, t.vendor),120),
      category = coalesce(d.category, t.category),
      amount = case when p_data ? 'amount' then d.amount else t.amount end,
      vat = case when p_data ? 'vat' then d.vat else t.vat end,
      verified = case when p_data ? 'amount' and d.amount is distinct from t.amount then null else t.verified end,
      spent_on = case when p_data ? 'spent_on' then d.spent_on else t.spent_on end,
      note = left(coalesce(d.note, t.note),500),
      dup_ok = coalesce(d.dup_ok, t.dup_ok),
      review = case when p_data ? 'review' then d.review else t.review end,
      updated_at = now()
    where t.id = p_id returning * into i;
  end if;
  return receipts.item_json(i);
end $$;

-- نتيجة مطابقة المبلغ مع رمز الفاتورة الضريبية أو نص الملف. ما تغيّر المبلغ أبداً، وإذا اختلف تطلبه للمراجعة
create or replace function public.rcpt_item_check(p_token text, p_id uuid, p_verified text, p_vat numeric, p_review text) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare i receipts.items;
begin
  perform receipts.guard(p_token);
  update receipts.items t set verified = p_verified, vat = coalesce(p_vat, t.vat), review = coalesce(t.review, left(p_review,200)), checked_at = now()
  where t.id = p_id returning * into i;
  return receipts.item_json(i);
end $$;

create or replace function public.rcpt_items_bulk(p_token text, p_ids uuid[], p_title text, p_category text) returns jsonb language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.items t set title = left(coalesce(nullif(p_title,''), t.title),200), category = coalesce(nullif(p_category,''), t.category), updated_at = now() where t.id = any(p_ids);
  return (select coalesce(jsonb_agg(receipts.item_json(i)),'[]') from receipts.items i where i.id = any(p_ids));
end $$;

create or replace function public.rcpt_items_drop(p_token text, p_ids uuid[]) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare fids uuid[]; paths jsonb;
begin
  perform receipts.guard(p_token);
  select array_agg(distinct file_id) into fids from receipts.items where id = any(p_ids) and file_id is not null;
  delete from receipts.items where id = any(p_ids);
  with d as (delete from receipts.files f where f.id = any(fids) and not exists (select 1 from receipts.items x where x.file_id = f.id) returning f.path)
  select coalesce(jsonb_agg(path),'[]') into paths from d;
  return paths;
end $$;

create or replace function public.rcpt_budget(p_token text, p_budget numeric) returns void language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.account set budget = case when p_budget > 0 then p_budget end where id = 1;
end $$;

create or replace function public.rcpt_shared(p_share text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  if length(coalesce(p_share,'')) < 20 or not exists (select 1 from receipts.account where share_token = p_share) then return null; end if;
  return jsonb_build_object(
    'company', (select company from receipts.account), 'budget', (select budget from receipts.account),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'vendor',i.vendor,'category',i.category,'amount',i.amount,'spent_on',i.spent_on,'review',i.review,'vat',i.vat,'verified',i.verified) order by i.spent_on desc), '[]') from receipts.items i where i.amount is not null and i.spent_on is not null)
  );
end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('rcpt_item_check','rcpt_items_bulk','rcpt_items_drop','rcpt_budget') loop
    execute 'revoke all on function ' || r.f || ' from public';
    execute 'grant execute on function ' || r.f || ' to anon, authenticated';
  end loop;
end $$;
