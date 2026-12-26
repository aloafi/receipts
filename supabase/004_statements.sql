-- الكشوف الشهرية: نسخة ثابتة من فواتير الشهر تنرسل للمدير برابط خاص، ويعتمدها أو يرجعها بملاحظة
create table if not exists receipts.statements (
  id uuid primary key default gen_random_uuid(),
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  token text not null unique,
  active boolean not null default true,
  status text not null default 'sent' check (status in ('sent','approved','returned')),
  company text not null default '',
  note text not null default '',
  brief jsonb not null default '[]',
  show_files boolean not null default false,
  items jsonb not null,
  total numeric(14,2) not null,
  count int not null,
  budget numeric(14,2),
  prev_total numeric(14,2),
  reply text not null default '',
  reply_name text not null default '',
  acked boolean not null default false,
  sent_at timestamptz not null default now(),
  seen_at timestamptz,
  decided_at timestamptz
);
create index if not exists statements_month on receipts.statements (month, sent_at desc);
create unique index if not exists statements_one_active on receipts.statements (month) where active;
alter table receipts.statements enable row level security;

create or replace function receipts.month_items(p_month text) returns jsonb language sql stable set search_path = '' as
$$ select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'vendor',i.vendor,'category',i.category,'amount',i.amount,'spent_on',i.spent_on,'vat',i.vat,'verified',i.verified,'note',i.note,'file_id',i.file_id,'review',null) order by i.spent_on, i.id), '[]')
   from receipts.items i where i.amount is not null and to_char(i.spent_on,'YYYY-MM') = p_month $$;

-- بصمة المبالغ والتواريخ: إذا تغيّرت بعد الإرسال ننبه المالك إن النسخة المعتمدة صارت قديمة
create or replace function receipts.stamp(p_items jsonb) returns text language sql immutable set search_path = '' as
$$ select md5(coalesce(string_agg((x->>'id') || '|' || ((x->>'amount')::numeric)::text || '|' || (x->>'spent_on'), ',' order by x->>'id'), '')) from jsonb_array_elements(p_items) x $$;

create or replace function receipts.stmt_json(s receipts.statements) returns jsonb language sql stable set search_path = '' as
$$ select jsonb_build_object('id',s.id,'month',s.month,'token',case when s.active then s.token end,'active',s.active,'status',s.status,'note',s.note,'show_files',s.show_files,'total',s.total,'count',s.count,
     'reply',s.reply,'reply_name',s.reply_name,'acked',s.acked,'sent_at',s.sent_at,'seen_at',s.seen_at,'decided_at',s.decided_at,
     'changed', s.active and receipts.stamp(s.items) <> receipts.stamp(receipts.month_items(s.month))) $$;
revoke all on function receipts.month_items(text), receipts.stamp(jsonb), receipts.stmt_json(receipts.statements) from public, anon, authenticated;

create or replace function public.rcpt_stmt_list(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  return (select coalesce(jsonb_agg(receipts.stmt_json(s) order by s.month desc, s.sent_at desc), '[]') from receipts.statements s);
end $$;

create or replace function public.rcpt_stmt_send(p_token text, p_month text, p_note text, p_files boolean, p_brief jsonb) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare s receipts.statements; l jsonb; b jsonb;
begin
  perform receipts.guard(p_token);
  if p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then return jsonb_build_object('error','month'); end if;
  l := receipts.month_items(p_month);
  if jsonb_array_length(l) = 0 then return jsonb_build_object('error','empty'); end if;
  select coalesce(jsonb_agg(left(v,300)),'[]') into b from (select v from jsonb_array_elements_text(case when jsonb_typeof(p_brief) = 'array' then p_brief else '[]' end) v limit 6) x;
  update receipts.statements set active = false where month = p_month and active;
  insert into receipts.statements (month, token, company, note, brief, show_files, items, total, count, budget, prev_total)
  values (p_month, encode(extensions.gen_random_bytes(18),'hex'), (select company from receipts.account), left(coalesce(p_note,''),500), b, coalesce(p_files,false), l,
    (select sum((x->>'amount')::numeric) from jsonb_array_elements(l) x), jsonb_array_length(l), (select budget from receipts.account),
    (select sum(i.amount) from receipts.items i where to_char(i.spent_on,'YYYY-MM') = to_char(to_date(p_month,'YYYY-MM') - interval '1 month','YYYY-MM')))
  returning * into s;
  return receipts.stmt_json(s);
end $$;

create or replace function public.rcpt_stmt_stop(p_token text, p_id uuid) returns void language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.statements set active = false where id = p_id;
end $$;

create or replace function public.rcpt_stmt_ack(p_token text) returns void language plpgsql security definer set search_path = '' as
$$ begin
  perform receipts.guard(p_token);
  update receipts.statements set acked = true where status <> 'sent' and not acked;
end $$;

-- ===== جهة المدير: كل شي بالرابط الخاص =====
create or replace function receipts.stmt(p_share text) returns receipts.statements language sql stable security definer set search_path = '' as
$$ select s from receipts.statements s where length(coalesce(p_share,'')) = 36 and s.token = p_share and s.active $$;
revoke all on function receipts.stmt(text) from public, anon, authenticated;

create or replace function public.rcpt_stmt_open(p_share text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ declare s receipts.statements := receipts.stmt(p_share);
begin
  if s.id is null then return null; end if;
  return jsonb_build_object('month',s.month,'company',s.company,'note',s.note,'brief',s.brief,'show_files',s.show_files,'total',s.total,'count',s.count,'budget',s.budget,'prev_total',s.prev_total,'status',s.status,'reply',s.reply,'reply_name',s.reply_name,'sent_at',s.sent_at,'decided_at',s.decided_at,
    'items', case when s.show_files then s.items else (select coalesce(jsonb_agg(x - 'file_id' - 'note'),'[]') from jsonb_array_elements(s.items) x) end);
end $$;

create or replace function public.rcpt_stmt_seen(p_share text) returns void language plpgsql security definer set search_path = '' as
$$ declare s receipts.statements := receipts.stmt(p_share);
begin
  update receipts.statements set seen_at = now() where id = s.id and seen_at is null;
end $$;

create or replace function public.rcpt_stmt_decide(p_share text, p_ok boolean, p_name text, p_reply text) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare s receipts.statements := receipts.stmt(p_share);
begin
  if s.id is null then return jsonb_build_object('error','closed'); end if;
  select * into s from receipts.statements where id = s.id for update;
  if s.status <> 'sent' then return jsonb_build_object('error','decided'); end if;
  if length(trim(coalesce(p_name,''))) < 2 then return jsonb_build_object('error','name'); end if;
  if not p_ok and length(trim(coalesce(p_reply,''))) < 2 then return jsonb_build_object('error','reply'); end if;
  update receipts.statements set status = case when p_ok then 'approved' else 'returned' end, reply_name = left(trim(p_name),80), reply = left(trim(coalesce(p_reply,'')),500), decided_at = now(), seen_at = coalesce(seen_at, now()), acked = false where id = s.id;
  return public.rcpt_stmt_open(p_share);
end $$;

create or replace function public.rcpt_stmt_file(p_share text, p_file uuid) returns text language plpgsql stable security definer set search_path = '' as
$$ declare s receipts.statements := receipts.stmt(p_share);
begin
  if s.id is null or not s.show_files or not exists (select 1 from jsonb_array_elements(s.items) x where x->>'file_id' = p_file::text) then return null; end if;
  return (select f.path from receipts.files f where f.id = p_file);
end $$;

create or replace function public.rcpt_stmt_can(p_path text) returns boolean language plpgsql stable security definer set search_path = '' as
$$ declare s receipts.statements := receipts.stmt(coalesce(nullif(current_setting('request.headers', true),''),'{}')::jsonb ->> 'x-rcpt-stmt');
begin
  return s.id is not null and s.show_files and exists (select 1 from receipts.files f join jsonb_array_elements(s.items) x on x->>'file_id' = f.id::text where f.path = p_path);
end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'rcpt\_stmt\_%' loop
    execute 'revoke all on function ' || r.f || ' from public';
    execute 'grant execute on function ' || r.f || ' to anon, authenticated';
  end loop;
end $$;

create policy "rcpt statement read" on storage.objects for select to anon using (bucket_id = 'receipts' and public.rcpt_stmt_can(name));
