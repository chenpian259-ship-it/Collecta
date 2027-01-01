-- 管理者向け：Collecta の利用者の人数。SQL Editor に貼って Run（何回実行してもOK。collecta3.sql のあとに）

create table if not exists col_seen (
  user_id uuid primary key references auth.users on delete cascade,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now());
alter table col_seen enable row level security; -- ポリシーなし＝アプリから直接は読み書きできない
revoke all on col_seen from anon, authenticated;
-- すでに名前を登録している人を数に入れる
insert into col_seen select id, created_at, created_at from col_profiles on conflict do nothing;

create or replace function col_ping() returns void language sql security definer set search_path = public as $$
  insert into col_seen (user_id) select auth.uid() where auth.uid() is not null
  on conflict (user_id) do update set last_seen = now()
$$;

-- 数だけを返す（名前は返さない）。管理者以外には何も返さない
create or replace function col_admin_stats() returns json language sql security definer set search_path = public stable as $$
  select json_build_object(
    'total', count(*),
    'new7', count(*) filter (where first_seen > now() - interval '7 days'),
    'today', count(*) filter (where (last_seen at time zone 'Asia/Tokyo')::date = (now() at time zone 'Asia/Tokyo')::date),
    'week', count(*) filter (where last_seen > now() - interval '7 days'),
    'month', count(*) filter (where last_seen > now() - interval '30 days'),
    'posts', (select count(*) from col_specimens))
  from col_seen
  having is_admin()
$$;
revoke all on function col_ping(), col_admin_stats() from public, anon;
grant execute on function col_ping(), col_admin_stats() to authenticated;
