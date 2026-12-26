-- موقع الفواتير: كل الجداول في مخطط مستقل (receipts) غير مكشوف للـ API.
-- الوصول الوحيد عن طريق دوال rcpt_* وكل دالة تتحقق من رمز الجلسة بنفسها.

create schema if not exists receipts;
revoke all on schema receipts from public, anon, authenticated;

create table receipts.account (
  id int primary key default 1 check (id = 1),
  company text not null default '',
  pass_hash text,
  setup_hash text,
  fails int not null default 0,
  locked_until timestamptz,
  share_token text,
  ai_provider text,
  ai_model text,
  ai_secret uuid
);
insert into receipts.account (id) values (1);

create table receipts.sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days'
);

create table receipts.files (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mime text not null,
  size int not null default 0,
  sha text not null unique,
  path text not null unique,
  note text not null default '',
  status text not null default 'uploading' check (status in ('uploading','pending','reading','done','failed')),
  error text,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create table receipts.items (
  id uuid primary key default gen_random_uuid(),
  file_id uuid references receipts.files(id) on delete cascade,
  title text not null default 'فاتورة',
  vendor text not null default '',
  category text not null default 'أخرى',
  amount numeric(14,2),
  orig_amount numeric(14,2),
  orig_currency text,
  spent_on date,
  spent_time text,
  receipt_no text,
  note text not null default '',
  by_ai boolean not null default false,
  review text,
  dup_ok boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on receipts.items (spent_on);
create index on receipts.items (file_id);

alter table receipts.account enable row level security;
alter table receipts.sessions enable row level security;
alter table receipts.files enable row level security;
alter table receipts.items enable row level security;

-- ===== أدوات داخلية =====
create function receipts.h(t text) returns text language sql immutable set search_path = '' as
$$ select encode(extensions.digest(coalesce(t,''), 'sha256'), 'hex') $$;

create function receipts.ok(t text) returns boolean language sql stable security definer set search_path = '' as
$$ select length(coalesce(t,'')) >= 32 and exists (select 1 from receipts.sessions s where s.token_hash = receipts.h(t) and s.expires_at > now()) $$;

create function receipts.guard(t text) returns void language plpgsql stable security definer set search_path = '' as
$$ begin if not receipts.ok(t) then raise exception 'unauthorized' using errcode = '28000'; end if; end $$;

create function receipts.new_session() returns text language plpgsql security definer set search_path = '' as
$$ declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from receipts.sessions where expires_at < now();
  insert into receipts.sessions (token_hash) values (receipts.h(t));
  return t;
end $$;

create function receipts.item_json(i receipts.items) returns jsonb language sql stable set search_path = '' as
$$ select to_jsonb(i) - 'updated_at' $$;

revoke all on all functions in schema receipts from public, anon, authenticated;

-- ===== الدخول =====
create function public.rcpt_status() returns jsonb language sql stable security definer set search_path = '' as
$$ select jsonb_build_object('ready', pass_hash is not null) from receipts.account $$;

create function public.rcpt_setup(p_code text, p_password text) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare a receipts.account;
begin
  select * into a from receipts.account for update;
  if a.locked_until > now() then return jsonb_build_object('error','locked'); end if;
  if a.setup_hash is null then return jsonb_build_object('error','bad_code'); end if;
  if a.setup_hash <> receipts.h(p_code) then
    update receipts.account set fails = fails + 1, locked_until = case when fails + 1 >= 8 then now() + interval '10 minutes' end where id = 1;
    return jsonb_build_object('error','bad_code');
  end if;
  if length(coalesce(p_password,'')) < 8 then return jsonb_build_object('error','short'); end if;
  update receipts.account set pass_hash = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), setup_hash = null, fails = 0, locked_until = null where id = 1;
  delete from receipts.sessions where true;
  return jsonb_build_object('token', receipts.new_session());
end $$;

create function public.rcpt_login(p_password text) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare a receipts.account;
begin
  select * into a from receipts.account for update;
  if a.pass_hash is null then return jsonb_build_object('error','not_ready'); end if;
  if a.locked_until > now() then return jsonb_build_object('error','locked'); end if;
  if a.pass_hash <> extensions.crypt(coalesce(p_password,''), a.pass_hash) then
    update receipts.account set
      fails = case when fails + 1 >= 8 then 0 else fails + 1 end,
      locked_until = case when fails + 1 >= 8 then now() + interval '10 minutes' end
    where id = 1;
    return jsonb_build_object('error','bad_password');
  end if;
  update receipts.account set fails = 0, locked_until = null where id = 1;
  return jsonb_build_object('token', receipts.new_session());
end $$;

create function public.rcpt_logout(p_token text) returns void language sql security definer set search_path = '' as
$$ delete from receipts.sessions where token_hash = receipts.h(p_token) $$;

create function public.rcpt_password(p_token text, p_old text, p_new text) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare a receipts.account;
begin
  perform receipts.guard(p_token);
  select * into a from receipts.account for update;
  if a.pass_hash <> extensions.crypt(coalesce(p_old,''), a.pass_hash) then return jsonb_build_object('error','bad_password'); end if;
  if length(coalesce(p_new,'')) < 8 then return jsonb_build_object('error','short'); end if;
  update receipts.account set pass_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = 1;
  delete from receipts.sessions where token_hash <> receipts.h(p_token);
  return jsonb_build_object('ok', true);
end $$;

-- ===== القراءة =====
create function public.rcpt_all(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(receipts.item_json(i) order by i.spent_on desc nulls first, i.created_at desc), '[]') from receipts.items i),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'note',f.note,'status',f.status,'error',f.error,'created_at',f.created_at) order by f.created_at), '[]') from receipts.files f where f.status <> 'done'),
    'account', (select jsonb_build_object('company',a.company,'share',a.share_token,'provider',a.ai_provider,'model',a.ai_model,'ai', a.ai_secret is not null) from receipts.account a)
  );
end $$;

-- ===== الملفات =====
create function public.rcpt_file_new(p_token text, p_name text, p_mime text, p_size int, p_sha text, p_note text) returns jsonb language plpgsql security definer set search_path = '' as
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
    return jsonb_build_object('error','duplicate','id',f.id,'status',f.status);
  end if;
  insert into receipts.files (id,name,mime,size,sha,path,note)
  values (nid, left(p_name,200), p_mime, p_size, p_sha,
    to_char(now(),'YYYY-MM') || '/' || nid || case p_mime when 'application/pdf' then '.pdf' when 'image/png' then '.png' when 'image/webp' then '.webp' when 'image/heic' then '.heic' when 'image/heif' then '.heif' else '.jpg' end,
    left(coalesce(p_note,''),300))
  returning * into f;
  return jsonb_build_object('id', f.id, 'path', f.path);
end $$;

create function public.rcpt_file_get(p_token text, p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  return (select to_jsonb(f) - 'sha' from receipts.files f where f.id = p_id);
end $$;

create function public.rcpt_file_set(p_token text, p_id uuid, p_status text, p_error text) returns void language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.files set status = p_status, error = p_error, claimed_at = null where id = p_id and status <> 'done';
end $$;

-- يحجز الملف للقراءة عشان ما تقرأه نافذتين بنفس الوقت، ويرجّع مفتاح الذكاء للخادم فقط
create function public.rcpt_file_claim(p_token text, p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare f receipts.files; a receipts.account; k text;
begin
  perform receipts.guard(p_token);
  select * into f from receipts.files where id = p_id for update;
  if not found then return jsonb_build_object('error','missing'); end if;
  if f.status = 'done' then return jsonb_build_object('error','done'); end if;
  if f.status = 'reading' and f.claimed_at > now() - interval '75 seconds' then return jsonb_build_object('error','busy'); end if;
  select * into a from receipts.account;
  if a.ai_secret is null then return jsonb_build_object('error','no_ai'); end if;
  select decrypted_secret into k from vault.decrypted_secrets where id = a.ai_secret;
  update receipts.files set status = 'reading', error = null, claimed_at = now() where id = p_id;
  return jsonb_build_object('path',f.path,'mime',f.mime,'name',f.name,'note',f.note,'provider',a.ai_provider,'model',a.ai_model,'key',k,
    'vendors',(select coalesce(jsonb_agg(v.vendor),'[]') from (select vendor from receipts.items where vendor <> '' group by vendor order by count(*) desc limit 40) v));
end $$;

create function public.rcpt_file_done(p_token text, p_id uuid, p_items jsonb) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare f receipts.files;
begin
  perform receipts.guard(p_token);
  select * into f from receipts.files where id = p_id for update;
  if not found then return '[]'; end if;
  if f.status <> 'done' then
    insert into receipts.items (file_id,title,vendor,category,amount,orig_amount,orig_currency,spent_on,spent_time,receipt_no,note,by_ai,review)
    select p_id, left(x.title,200), left(x.vendor,120), x.category, x.amount, x.orig_amount, x.orig_currency, x.spent_on, x.spent_time, left(x.receipt_no,80), f.note, true, x.review
    from jsonb_to_recordset(p_items) as x(title text, vendor text, category text, amount numeric, orig_amount numeric, orig_currency text, spent_on date, spent_time text, receipt_no text, review text);
    update receipts.files set status = 'done', error = null, claimed_at = null where id = p_id;
  end if;
  return (select coalesce(jsonb_agg(receipts.item_json(i)),'[]') from receipts.items i where i.file_id = p_id);
end $$;

create function public.rcpt_file_delete(p_token text, p_id uuid) returns text language plpgsql security definer set search_path = '' as
$$ declare p text;
begin
  perform receipts.guard(p_token);
  delete from receipts.files where id = p_id returning path into p;
  return p;
end $$;

-- ===== الفواتير =====
create function public.rcpt_item_save(p_token text, p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare i receipts.items; d receipts.items;
begin
  perform receipts.guard(p_token);
  d := jsonb_populate_record(null::receipts.items, p_data);
  if p_id is null then
    insert into receipts.items (file_id,title,vendor,category,amount,spent_on,note)
    values (d.file_id, left(coalesce(nullif(d.title,''),'فاتورة'),200), left(coalesce(d.vendor,''),120), coalesce(d.category,'أخرى'), d.amount, d.spent_on, left(coalesce(d.note,''),500))
    returning * into i;
    if d.file_id is not null then update receipts.files set status = 'done', error = null where id = d.file_id; end if;
  else
    update receipts.items t set
      title = left(coalesce(nullif(d.title,''), t.title),200),
      vendor = left(coalesce(d.vendor, t.vendor),120),
      category = coalesce(d.category, t.category),
      amount = case when p_data ? 'amount' then d.amount else t.amount end,
      spent_on = case when p_data ? 'spent_on' then d.spent_on else t.spent_on end,
      note = left(coalesce(d.note, t.note),500),
      dup_ok = coalesce(d.dup_ok, t.dup_ok),
      review = case when p_data ? 'review' then d.review else t.review end,
      updated_at = now()
    where t.id = p_id returning * into i;
  end if;
  return receipts.item_json(i);
end $$;

-- يحذف الفاتورة، وإذا ما بقى للملف فواتير يحذف سجله ويرجّع مساره عشان ينحذف من التخزين
create function public.rcpt_item_delete(p_token text, p_id uuid) returns text language plpgsql security definer set search_path = '' as
$$ declare fid uuid; p text;
begin
  perform receipts.guard(p_token);
  delete from receipts.items where id = p_id returning file_id into fid;
  if fid is not null and not exists (select 1 from receipts.items where file_id = fid) then
    delete from receipts.files where id = fid returning path into p;
  end if;
  return p;
end $$;

-- ===== الإعدادات =====
create function public.rcpt_company(p_token text, p_name text) returns void language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.account set company = left(coalesce(p_name,''),80) where id = 1;
end $$;

create function public.rcpt_ai_set(p_token text, p_provider text, p_model text, p_key text) returns void language plpgsql security definer set search_path = '' as
$$ declare s uuid;
begin
  perform receipts.guard(p_token);
  select ai_secret into s from receipts.account;
  if s is null then s := vault.create_secret(p_key, 'receipts_ai_key', 'مفتاح الذكاء الاصطناعي لموقع الفواتير');
  else perform vault.update_secret(s, p_key); end if;
  update receipts.account set ai_provider = p_provider, ai_model = p_model, ai_secret = s where id = 1;
end $$;

create function public.rcpt_ai_clear(p_token text) returns void language plpgsql security definer set search_path = '' as
$$ declare s uuid;
begin
  perform receipts.guard(p_token);
  select ai_secret into s from receipts.account;
  update receipts.account set ai_provider = null, ai_model = null, ai_secret = null where id = 1;
  delete from vault.secrets where id = s;
end $$;

create function public.rcpt_share(p_token text, p_on boolean) returns text language plpgsql security definer set search_path = '' as
$$ declare t text := case when p_on then encode(extensions.gen_random_bytes(18),'hex') end;
begin
  perform receipts.guard(p_token);
  update receipts.account set share_token = t where id = 1;
  return t;
end $$;

-- عرض المدير: أرقام فقط، بدون ملفات ولا أرقام فواتير
create function public.rcpt_shared(p_share text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  if length(coalesce(p_share,'')) < 20 or not exists (select 1 from receipts.account where share_token = p_share) then return null; end if;
  return jsonb_build_object(
    'company', (select company from receipts.account),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'vendor',i.vendor,'category',i.category,'amount',i.amount,'spent_on',i.spent_on,'review',i.review)), '[]') from receipts.items i where i.amount is not null and i.spent_on is not null)
  );
end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'rcpt\_%' loop
    execute 'revoke all on function ' || r.f || ' from public';
    execute 'grant execute on function ' || r.f || ' to anon, authenticated';
  end loop;
end $$;

-- ===== التخزين: حاوية خاصة، والسياسة تتحقق من رمز الجلسة المرسل من الخادم =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts','receipts', false, 15728640, array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf']);

create function public.rcpt_header_ok() returns boolean language sql stable security definer set search_path = '' as
$$ select receipts.ok(coalesce(nullif(current_setting('request.headers', true),''),'{}')::jsonb ->> 'x-rcpt-token') $$;
revoke all on function public.rcpt_header_ok() from public;
grant execute on function public.rcpt_header_ok() to anon, authenticated;

create policy "rcpt read" on storage.objects for select to anon using (bucket_id = 'receipts' and (select public.rcpt_header_ok()));
create policy "rcpt add" on storage.objects for insert to anon with check (bucket_id = 'receipts' and (select public.rcpt_header_ok()));
create policy "rcpt delete" on storage.objects for delete to anon using (bucket_id = 'receipts' and (select public.rcpt_header_ok()));
