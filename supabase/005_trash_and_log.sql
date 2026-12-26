-- سلة المحذوفات (30 يوم) وسجل التغييرات. إضافات فقط.
create table if not exists receipts.trash (
  id uuid primary key,
  item jsonb not null,
  file_id uuid,
  deleted_at timestamptz not null default now()
);
create table if not exists receipts.log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null,
  item_id uuid,
  detail jsonb not null default '{}'
);
create index if not exists log_at on receipts.log (at desc);
create index if not exists log_item on receipts.log (item_id);
alter table receipts.trash enable row level security;
alter table receipts.log enable row level security;

create or replace function receipts.log_item() returns trigger language plpgsql security definer set search_path = '' as
$$ declare d jsonb := '{}';
begin
  if old.amount is distinct from new.amount then d := d || jsonb_build_object('amount', jsonb_build_array(old.amount, new.amount)); end if;
  if old.spent_on is distinct from new.spent_on then d := d || jsonb_build_object('spent_on', jsonb_build_array(old.spent_on, new.spent_on)); end if;
  if old.title is distinct from new.title then d := d || jsonb_build_object('title', jsonb_build_array(old.title, new.title)); end if;
  if old.vendor is distinct from new.vendor then d := d || jsonb_build_object('vendor', jsonb_build_array(old.vendor, new.vendor)); end if;
  if old.category is distinct from new.category then d := d || jsonb_build_object('category', jsonb_build_array(old.category, new.category)); end if;
  if d <> '{}' then insert into receipts.log (action, item_id, detail) values ('edit', new.id, d || jsonb_build_object('name', new.title)); end if;
  return null;
end $$;
create or replace trigger log_item after update on receipts.items for each row execute function receipts.log_item();

create or replace function receipts.log_statement() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  if tg_op = 'INSERT' then insert into receipts.log (action, detail) values ('sent', jsonb_build_object('month', new.month, 'total', new.total));
  elsif old.status is distinct from new.status then insert into receipts.log (action, detail) values (new.status, jsonb_build_object('month', new.month, 'total', new.total, 'by', new.reply_name));
  end if;
  return null;
end $$;
create or replace trigger log_statement after insert or update on receipts.statements for each row execute function receipts.log_statement();

create or replace function receipts.log_budget() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  if old.budget is distinct from new.budget then insert into receipts.log (action, detail) values ('budget', jsonb_build_object('budget', jsonb_build_array(old.budget, new.budget))); end if;
  return null;
end $$;
create or replace trigger log_budget after update on receipts.account for each row execute function receipts.log_budget();
revoke all on function receipts.log_item(), receipts.log_statement(), receipts.log_budget() from public, anon, authenticated;

create or replace function public.rcpt_trash_put(p_token text, p_ids uuid[]) returns int language plpgsql security definer set search_path = '' as
$$ declare n int; t numeric;
begin
  perform receipts.guard(p_token);
  with x as (delete from receipts.items i where i.id = any(p_ids) returning i.*),
       y as (insert into receipts.trash (id, item, file_id) select x.id, to_jsonb(x), x.file_id from x returning 1)
  select count(*), sum(x.amount) into n, t from x;
  if n > 0 then insert into receipts.log (action, detail) values ('trash', jsonb_build_object('count', n, 'total', t)); end if;
  return n;
end $$;

create or replace function public.rcpt_trash_list(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  return (select coalesce(jsonb_agg(t.item || jsonb_build_object('deleted_at', t.deleted_at) order by t.deleted_at desc), '[]') from receipts.trash t);
end $$;

create or replace function public.rcpt_trash_back(p_token text, p_ids uuid[]) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare n int;
begin
  perform receipts.guard(p_token);
  insert into receipts.items select (jsonb_populate_record(null::receipts.items, t.item || jsonb_build_object('file_id', (select f.id from receipts.files f where f.id = t.file_id)))).*
  from receipts.trash t where t.id = any(p_ids);
  get diagnostics n = row_count;
  delete from receipts.trash where id = any(p_ids);
  if n > 0 then insert into receipts.log (action, detail) values ('back', jsonb_build_object('count', n)); end if;
  return (select coalesce(jsonb_agg(receipts.item_json(i)), '[]') from receipts.items i where i.id = any(p_ids));
end $$;

-- حذف نهائي: المحدد، أو اللي مضى عليه 30 يوم إذا ما تحدد شي. يرجّع مسارات الملفات اللي ما بقى لها أي فاتورة
create or replace function public.rcpt_trash_purge(p_token text, p_ids uuid[]) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare fids uuid[]; n int; paths jsonb;
begin
  perform receipts.guard(p_token);
  with x as (delete from receipts.trash t where case when p_ids is null then t.deleted_at < now() - interval '30 days' else t.id = any(p_ids) end returning t.file_id)
  select count(*), array_agg(distinct file_id) filter (where file_id is not null) into n, fids from x;
  if n > 0 and p_ids is not null then insert into receipts.log (action, detail) values ('purge', jsonb_build_object('count', n)); end if;
  -- ملف داخل كشف مرسل يبقى مفتوح للمدير. بصمته تتغير عشان تقدر ترفعه من جديد
  update receipts.files f set sha = 'kept-' || f.id where f.id = any(fids) and not exists (select 1 from receipts.items i where i.file_id = f.id) and not exists (select 1 from receipts.trash t where t.file_id = f.id)
    and exists (select 1 from receipts.statements s, jsonb_array_elements(s.items) x where s.show_files and x->>'file_id' = f.id::text);
  with d as (delete from receipts.files f where f.id = any(fids) and f.sha not like 'kept-%' and not exists (select 1 from receipts.items i where i.file_id = f.id) and not exists (select 1 from receipts.trash t where t.file_id = f.id) returning f.path)
  select coalesce(jsonb_agg(path), '[]') into paths from d;
  return paths;
end $$;

create or replace function public.rcpt_log(p_token text, p_item uuid) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  return (select coalesce(jsonb_agg(to_jsonb(l) order by l.id desc), '[]') from (select * from receipts.log where p_item is null or item_id = p_item order by id desc limit 300) l);
end $$;

-- إذا انرفع ملف موجود في السلة نقول له مكانه، بدل «مرفوعة من قبل»
create or replace function public.rcpt_file_new(p_token text, p_name text, p_mime text, p_size int, p_sha text, p_note text) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare f receipts.files; nid uuid := gen_random_uuid();
begin
  perform receipts.guard(p_token);
  if p_mime not in ('image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf') then return jsonb_build_object('error','bad_type'); end if;
  if p_size > 15728640 then return jsonb_build_object('error','too_big'); end if;
  select * into f from receipts.files where sha = p_sha;
  if found then
    if f.status = 'uploading' then
      update receipts.files set note = left(coalesce(p_note,''),300) where id = f.id;
      return jsonb_build_object('id', f.id, 'path', f.path);
    end if;
    return jsonb_build_object('error','duplicate','id',f.id,'status',f.status,
      'trashed', not exists (select 1 from receipts.items i where i.file_id = f.id) and exists (select 1 from receipts.trash t where t.file_id = f.id));
  end if;
  insert into receipts.files (id,name,mime,size,sha,path,note)
  values (nid, left(p_name,200), p_mime, p_size, p_sha,
    to_char(now(),'YYYY-MM') || '/' || nid || case p_mime when 'application/pdf' then '.pdf' when 'image/png' then '.png' when 'image/webp' then '.webp' when 'image/heic' then '.heic' when 'image/heif' then '.heif' else '.jpg' end,
    left(coalesce(p_note,''),300))
  returning * into f;
  return jsonb_build_object('id', f.id, 'path', f.path);
end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'rcpt\_trash\_%' or p.proname = 'rcpt_log') loop
    execute 'revoke all on function ' || r.f || ' from public';
    execute 'grant execute on function ' || r.f || ' to anon, authenticated';
  end loop;
end $$;
