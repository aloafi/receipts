-- ملاحظات المدير على فواتير محددة داخل الكشف، وردود المالك، وفرق النسخة الجديدة. إضافات فقط.
alter table receipts.statements add column if not exists marks jsonb not null default '{}';
alter table receipts.statements add column if not exists followup jsonb;

create or replace function receipts.stmt_json(s receipts.statements) returns jsonb language sql stable set search_path = '' as
$$ select jsonb_build_object('id',s.id,'month',s.month,'token',case when s.active then s.token end,'active',s.active,'status',s.status,'note',s.note,'show_files',s.show_files,'total',s.total,'count',s.count,
     'reply',s.reply,'reply_name',s.reply_name,'acked',s.acked,'sent_at',s.sent_at,'seen_at',s.seen_at,'decided_at',s.decided_at,'again',s.followup is not null,
     'marks', (select coalesce(jsonb_agg(jsonb_build_object('id',x->>'id','text',s.marks->>(x->>'id'),'title',x->>'title','amount',x->'amount','spent_on',x->>'spent_on') order by x->>'spent_on', x->>'id'),'[]') from jsonb_array_elements(s.items) x where s.marks ? (x->>'id')),
     'changed', s.active and receipts.stamp(s.items) <> receipts.stamp(receipts.month_items(s.month))) $$;

-- الفرق بين النسخة اللي رجعها المدير والنسخة الجديدة: اللي عليها ملاحظة أول، ثم أي فاتورة تغيّرت أو انضافت أو انشالت
create or replace function receipts.followup(p receipts.statements, p_items jsonb, p_answers jsonb) returns jsonb language sql stable set search_path = '' as
$$ select jsonb_build_object('total',p.total,'reply',p.reply,'reply_name',p.reply_name,'rows',coalesce(jsonb_agg(r.j order by r.m desc, r.d, r.id),'[]')) from (
     select coalesce(x->>'id', y->>'id') id, p.marks ? coalesce(x->>'id', y->>'id') m, coalesce(y->>'spent_on', x->>'spent_on') d,
       jsonb_build_object('id',coalesce(x->>'id', y->>'id'),'title',coalesce(y->>'title', x->>'title'),'mark',p.marks->>(x->>'id'),'answer',left(nullif(trim(p_answers->>(x->>'id')),''),300),
         'was',x->'amount','now',y->'amount','was_on',x->>'spent_on','now_on',y->>'spent_on') j
     from jsonb_array_elements(p.items) x full join jsonb_array_elements(p_items) y on x->>'id' = y->>'id'
     where p.marks ? coalesce(x->>'id', y->>'id') or x is null or y is null or (x->>'amount')::numeric <> (y->>'amount')::numeric or x->>'spent_on' <> y->>'spent_on') r $$;
revoke all on function receipts.stmt_json(receipts.statements), receipts.followup(receipts.statements, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.rcpt_stmt_send(p_token text, p_month text, p_note text, p_files boolean, p_brief jsonb, p_answers jsonb) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare s receipts.statements; p receipts.statements; last receipts.statements; l jsonb; b jsonb; a jsonb := '{}';
begin
  perform receipts.guard(p_token);
  if p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then return jsonb_build_object('error','month'); end if;
  l := receipts.month_items(p_month);
  if jsonb_array_length(l) = 0 then return jsonb_build_object('error','empty'); end if;
  select coalesce(jsonb_agg(left(v,300)),'[]') into b from (select v from jsonb_array_elements_text(case when jsonb_typeof(p_brief) = 'array' then p_brief else '[]' end) v limit 6) x;
  select * into p from receipts.statements where month = p_month and status <> 'sent' order by sent_at desc, decided_at desc limit 1;
  select * into last from receipts.statements where month = p_month order by sent_at desc limit 1;
  -- إذا انعادت نسخة قبل ما يرد المدير، تبقى الردود اللي انكتبت في النسخة اللي قبلها
  if last.status = 'sent' and last.followup is not null then
    select coalesce(jsonb_object_agg(r->>'id', r->>'answer') filter (where r->>'answer' is not null),'{}') into a from jsonb_array_elements(last.followup->'rows') r;
  end if;
  if jsonb_typeof(p_answers) = 'object' then a := a || p_answers; end if;
  update receipts.statements set active = false where month = p_month and active;
  insert into receipts.statements (month, token, company, note, brief, show_files, items, total, count, budget, prev_total, followup)
  values (p_month, encode(extensions.gen_random_bytes(18),'hex'), (select company from receipts.account), left(coalesce(p_note,''),500), b, coalesce(p_files,false), l,
    (select sum((x->>'amount')::numeric) from jsonb_array_elements(l) x), jsonb_array_length(l), (select budget from receipts.account),
    (select sum(i.amount) from receipts.items i where to_char(i.spent_on,'YYYY-MM') = to_char(to_date(p_month,'YYYY-MM') - interval '1 month','YYYY-MM')),
    case when p.status = 'returned' then receipts.followup(p, l, a) end)
  returning * into s;
  return receipts.stmt_json(s);
end $$;
create or replace function public.rcpt_stmt_send(p_token text, p_month text, p_note text, p_files boolean, p_brief jsonb) returns jsonb language sql security definer set search_path = '' as
$$ select public.rcpt_stmt_send(p_token, p_month, p_note, p_files, p_brief, '{}'::jsonb) $$;

create or replace function public.rcpt_stmt_open(p_share text) returns jsonb language plpgsql stable security definer set search_path = '' as
$$ declare s receipts.statements := receipts.stmt(p_share);
begin
  if s.id is null then return null; end if;
  return jsonb_build_object('month',s.month,'company',s.company,'note',s.note,'brief',s.brief,'show_files',s.show_files,'total',s.total,'count',s.count,'budget',s.budget,'prev_total',s.prev_total,'status',s.status,'reply',s.reply,'reply_name',s.reply_name,'sent_at',s.sent_at,'decided_at',s.decided_at,'marks',s.marks,'followup',s.followup,
    'items', case when s.show_files then s.items else (select coalesce(jsonb_agg(x - 'file_id' - 'note'),'[]') from jsonb_array_elements(s.items) x) end);
end $$;

create or replace function public.rcpt_stmt_decide(p_share text, p_ok boolean, p_name text, p_reply text, p_marks jsonb) returns jsonb language plpgsql security definer set search_path = '' as
$$ declare s receipts.statements := receipts.stmt(p_share); m jsonb;
begin
  if s.id is null then return jsonb_build_object('error','closed'); end if;
  select * into s from receipts.statements where id = s.id for update;
  if s.status <> 'sent' then return jsonb_build_object('error','decided'); end if;
  if length(trim(coalesce(p_name,''))) < 2 then return jsonb_build_object('error','name'); end if;
  select coalesce(jsonb_object_agg(x->>'id', left(trim(p_marks->>(x->>'id')),300)),'{}') into m from jsonb_array_elements(s.items) x where jsonb_typeof(p_marks) = 'object' and length(trim(coalesce(p_marks->>(x->>'id'),''))) > 0;
  if not p_ok and m = '{}' and length(trim(coalesce(p_reply,''))) < 2 then return jsonb_build_object('error','reply'); end if;
  update receipts.statements set status = case when p_ok then 'approved' else 'returned' end, marks = m, reply_name = left(trim(p_name),80), reply = left(trim(coalesce(p_reply,'')),500), decided_at = now(), seen_at = coalesce(seen_at, now()), acked = false where id = s.id;
  return public.rcpt_stmt_open(p_share);
end $$;
create or replace function public.rcpt_stmt_decide(p_share text, p_ok boolean, p_name text, p_reply text) returns jsonb language sql security definer set search_path = '' as
$$ select public.rcpt_stmt_decide(p_share, p_ok, p_name, p_reply, '{}'::jsonb) $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'rcpt\_stmt\_%' loop
    execute 'revoke all on function ' || r.f || ' from public';
    execute 'grant execute on function ' || r.f || ' to anon, authenticated';
  end loop;
end $$;
