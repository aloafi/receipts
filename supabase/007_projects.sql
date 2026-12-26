-- المشاريع: كل فاتورة تبع أي مشروع، وميزانية لكل مشروع. إضافات فقط.
alter table receipts.items add column if not exists project text not null default '';
alter table receipts.files add column if not exists project text not null default '';
create table if not exists receipts.projects (name text primary key check (length(name) between 1 and 80), budget numeric(14,2) check (budget is null or budget > 0));
alter table receipts.projects enable row level security;


create or replace function receipts.log_item() returns trigger language plpgsql security definer set search_path = '' as
$$ declare d jsonb := '{}';
begin
  if old.amount is distinct from new.amount then d := d || jsonb_build_object('amount', jsonb_build_array(old.amount, new.amount)); end if;
  if old.spent_on is distinct from new.spent_on then d := d || jsonb_build_object('spent_on', jsonb_build_array(old.spent_on, new.spent_on)); end if;
  if old.title is distinct from new.title then d := d || jsonb_build_object('title', jsonb_build_array(old.title, new.title)); end if;
  if old.vendor is distinct from new.vendor then d := d || jsonb_build_object('vendor', jsonb_build_array(old.vendor, new.vendor)); end if;
  if old.category is distinct from new.category then d := d || jsonb_build_object('category', jsonb_build_array(old.category, new.category)); end if;
  if old.project is distinct from new.project then d := d || jsonb_build_object('project', jsonb_build_array(old.project, new.project)); end if;
  if d <> '{}' then insert into receipts.log (action, item_id, detail) values ('edit', new.id, d || jsonb_build_object('name', new.title)); end if;
  return null;
end $$;

-- الميزانيات مع كل مشروع له فواتير أو ميزانية
create or replace function receipts.project_list() returns jsonb language sql stable set search_path = '' as
$$ select coalesce(jsonb_agg(jsonb_build_object('name', n, 'budget', (select p.budget from receipts.projects p where p.name = n)) order by n), '[]') from (select project n from receipts.items where project <> '' union select name from receipts.projects) x $$;
revoke all on function receipts.project_list(), receipts.log_item() from public, anon, authenticated;


create or replace function public.rcpt_all(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(receipts.item_json(i) order by i.spent_on desc nulls first, i.created_at desc), '[]') from receipts.items i),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'note',f.note,'project',f.project,'status',f.status,'error',f.error,'created_at',f.created_at) order by f.created_at), '[]') from receipts.files f where f.status <> 'done'),
    'projects', receipts.project_list(),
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
    insert into receipts.items (file_id,title,vendor,category,amount,orig_amount,orig_currency,spent_on,spent_time,receipt_no,note,by_ai,review,vat,project)
    select p_id, left(x.title,200), left(x.vendor,120), x.category, x.amount, x.orig_amount, x.orig_currency, x.spent_on, x.spent_time, left(x.receipt_no,80), f.note, true, x.review, x.vat, f.project
    from jsonb_to_recordset(p_items) as x(title text, vendor text, category text, amount numeric, orig_amount numeric, orig_currency text, spent_on date, spent_time text, receipt_no text, review text, vat numeric);
    update receipts.files set status = 'done', error = null, claimed_at = null where id = p_id;
  end if;
  return (select coalesce(jsonb_agg(receipts.item_json(i)),'[]') from receipts.items i where i.file_id = p_id);
end $$;

create or replace function public.rcpt_item_save(p_token text, p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare i receipts.items; d receipts.items;
begin
  perform receipts.guard(p_token);
  d := jsonb_populate_record(null::receipts.items, p_data);
  if p_id is null then
    insert into receipts.items (file_id,title,vendor,category,amount,spent_on,note,vat,project)
    values (d.file_id, left(coalesce(nullif(d.title,''),'فاتورة'),200), left(coalesce(d.vendor,''),120), coalesce(d.category,'أخرى'), d.amount, d.spent_on, left(coalesce(d.note,''),500), d.vat, coalesce(left(trim(d.project),80), (select f.project from receipts.files f where f.id = d.file_id), ''))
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
      project = left(trim(coalesce(d.project, t.project)),80),
      dup_ok = coalesce(d.dup_ok, t.dup_ok),
      review = case when p_data ? 'review' then d.review else t.review end,
      updated_at = now()
    where t.id = p_id returning * into i;
  end if;
  return receipts.item_json(i);
end $$;

create or replace function public.rcpt_file_new(p_token text, p_name text, p_mime text, p_size int, p_sha text, p_note text, p_project text) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare f receipts.files; nid uuid := gen_random_uuid();
begin
  perform receipts.guard(p_token);
  if p_mime not in ('image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf') then return jsonb_build_object('error','bad_type'); end if;
  if p_size > 15728640 then return jsonb_build_object('error','too_big'); end if;
  select * into f from receipts.files where sha = p_sha;
  if found then
    if f.status = 'uploading' then
      update receipts.files set note = left(coalesce(p_note,''),300), project = left(trim(coalesce(p_project,'')),80) where id = f.id;
      return jsonb_build_object('id', f.id, 'path', f.path);
    end if;
    return jsonb_build_object('error','duplicate','id',f.id,'status',f.status,
      'trashed', not exists (select 1 from receipts.items i where i.file_id = f.id) and exists (select 1 from receipts.trash t where t.file_id = f.id));
  end if;
  insert into receipts.files (id,name,mime,size,sha,path,note,project)
  values (nid, left(p_name,200), p_mime, p_size, p_sha,
    to_char(now(),'YYYY-MM') || '/' || nid || case p_mime when 'application/pdf' then '.pdf' when 'image/png' then '.png' when 'image/webp' then '.webp' when 'image/heic' then '.heic' when 'image/heif' then '.heif' else '.jpg' end,
    left(coalesce(p_note,''),300), left(trim(coalesce(p_project,'')),80))
  returning * into f;
  return jsonb_build_object('id', f.id, 'path', f.path);
end $$;

create or replace function public.rcpt_file_new(p_token text, p_name text, p_mime text, p_size int, p_sha text, p_note text) returns jsonb language sql security definer set search_path = '' as
$$ select public.rcpt_file_new(p_token, p_name, p_mime, p_size, p_sha, p_note, '') $$;


-- p_project: null يعني بدون تغيير، وفاضي يعني شيل المشروع
create or replace function public.rcpt_items_bulk(p_token text, p_ids uuid[], p_title text, p_category text, p_project text) returns jsonb language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.items t set title = left(coalesce(nullif(p_title,''), t.title),200), category = coalesce(nullif(p_category,''), t.category), project = left(trim(coalesce(p_project, t.project)),80), updated_at = now() where t.id = any(p_ids);
  return (select coalesce(jsonb_agg(receipts.item_json(i)),'[]') from receipts.items i where i.id = any(p_ids));
end $$;

-- ميزانية المشروع أو تغيير اسمه. تغيير الاسم لاسم موجود يدمج المشروعين
create or replace function public.rcpt_project(p_token text, p_name text, p_new text, p_budget numeric) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare n text := left(trim(coalesce(nullif(trim(p_new),''), p_name)),80);
begin
  perform receipts.guard(p_token);
  if coalesce(n,'') = '' then return jsonb_build_object('error','name'); end if;
  if n <> p_name then
    update receipts.items set project = n, updated_at = now() where project = p_name;
    update receipts.files set project = n where project = p_name;
    delete from receipts.projects where name = p_name;
  end if;
  insert into receipts.projects (name, budget) values (n, nullif(greatest(p_budget,0),0)) on conflict (name) do update set budget = excluded.budget;
  return jsonb_build_object('projects', receipts.project_list());
end $$;


create or replace function public.rcpt_shared(p_share text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  if length(coalesce(p_share,'')) < 20 or not exists (select 1 from receipts.account where share_token = p_share) then return null; end if;
  return jsonb_build_object(
    'company', (select company from receipts.account), 'budget', (select budget from receipts.account), 'projects', receipts.project_list(),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'vendor',i.vendor,'category',i.category,'amount',i.amount,'spent_on',i.spent_on,'review',i.review,'vat',i.vat,'verified',i.verified,'project',i.project) order by i.spent_on desc), '[]') from receipts.items i where i.amount is not null and i.spent_on is not null)
  );
end $$;

create or replace function receipts.month_items(p_month text) returns jsonb language sql stable set search_path = '' as
$$ select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'vendor',i.vendor,'category',i.category,'amount',i.amount,'spent_on',i.spent_on,'vat',i.vat,'verified',i.verified,'note',i.note,'project',i.project,'file_id',i.file_id,'review',null) order by i.spent_on, i.id), '[]')
   from receipts.items i where i.amount is not null and to_char(i.spent_on,'YYYY-MM') = p_month $$;

create or replace function public.rcpt_trash_back(p_token text, p_ids uuid[]) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare n int;
begin
  perform receipts.guard(p_token);
  insert into receipts.items select (jsonb_populate_record(null::receipts.items, '{"project":""}'::jsonb || t.item || jsonb_build_object('file_id', (select f.id from receipts.files f where f.id = t.file_id)))).*
  from receipts.trash t where t.id = any(p_ids);
  get diagnostics n = row_count;
  delete from receipts.trash where id = any(p_ids);
  if n > 0 then insert into receipts.log (action, detail) values ('back', jsonb_build_object('count', n)); end if;
  return (select coalesce(jsonb_agg(receipts.item_json(i)), '[]') from receipts.items i where i.id = any(p_ids));
end $$;

revoke all on function receipts.month_items(text) from public, anon, authenticated;
do $$ declare r record; begin
  for r in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('rcpt_project','rcpt_file_new','rcpt_items_bulk') loop
    execute 'revoke all on function ' || r.f || ' from public';
    execute 'grant execute on function ' || r.f || ' to anon, authenticated';
  end loop;
end $$;
