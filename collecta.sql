-- Collecta：標本の共有（SNS）機能。Supabase の SQL Editor に全部貼って Run（何回実行してもOK）

create table if not exists col_profiles (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  bio text not null default '' check (char_length(bio) <= 200),
  created_at timestamptz not null default now());

create table if not exists col_specimens (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references col_profiles on delete cascade,
  local_id text not null check (char_length(local_id) between 1 and 40),
  name text not null check (char_length(name) between 1 and 60),
  sci text not null default '' check (char_length(sci) <= 80),
  ord text not null default '' check (char_length(ord) <= 40),
  family text not null default '' check (char_length(family) <= 40),
  found_on date,
  month int generated always as (extract(month from found_on)::int) stored,
  country text not null default '日本' check (char_length(country) <= 40),
  region text not null default '' check (char_length(region) <= 40),
  place text not null default '' check (char_length(place) <= 60),
  -- 小数1けた（約10km）までしか保存できないので、くわしい位置は残らない
  lat numeric(4,1) check (lat between -90 and 90),
  lng numeric(4,1) check (lng between -180 and 180),
  sex text not null default '' check (char_length(sex) <= 10),
  num int not null default 1 check (num between 1 and 99999),
  collector text not null default '' check (char_length(collector) <= 40),
  note text not null default '' check (char_length(note) <= 1000),
  photo text not null default '' check (photo = '' or (photo like owner::text || '/%' and photo ~ '^[0-9a-f-]{36}/[a-z0-9]{1,40}\.jpg$')),
  like_count int not null default 0,
  comment_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (owner, local_id));
create index if not exists col_specimens_new on col_specimens (created_at desc);

create table if not exists col_likes (
  specimen_id uuid references col_specimens on delete cascade,
  user_id uuid default auth.uid() references col_profiles on delete cascade,
  primary key (specimen_id, user_id));
create table if not exists col_comments (
  id bigint generated always as identity primary key,
  specimen_id uuid not null references col_specimens on delete cascade,
  user_id uuid not null default auth.uid() references col_profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now());
create table if not exists col_follows (
  follower uuid default auth.uid() references col_profiles on delete cascade,
  followee uuid references col_profiles on delete cascade,
  primary key (follower, followee), check (follower <> followee));
create table if not exists col_blocks (
  blocker uuid default auth.uid() references col_profiles on delete cascade,
  blocked uuid references col_profiles on delete cascade,
  primary key (blocker, blocked), check (blocker <> blocked));
create table if not exists col_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid() references col_profiles on delete cascade,
  specimen_id uuid not null references col_specimens on delete cascade,
  comment_id bigint references col_comments on delete cascade,
  reason text not null check (char_length(reason) between 1 and 300),
  created_at timestamptz not null default now());

-- 管理者（Study yoooo! のお知らせと同じ登録を使う）
create table if not exists admins (user_id uuid primary key references auth.users on delete cascade);
alter table admins enable row level security;
create or replace function is_admin() returns boolean language sql security definer set search_path = public stable
as $$ select exists(select 1 from admins where user_id = auth.uid()) $$;

create or replace function col_blocked(a uuid, b uuid) returns boolean language sql security definer set search_path = public stable
as $$ select exists(select 1 from col_blocks where blocker = a and blocked = b) $$;
create or replace function col_owner(sid uuid) returns uuid language sql security definer set search_path = public stable
as $$ select owner from col_specimens where id = sid $$;

-- いいね数・コメント数
create or replace function col_count() returns trigger language plpgsql security definer set search_path = public as $$
declare sid uuid; d int;
begin
  if tg_op = 'INSERT' then sid := new.specimen_id; d := 1; else sid := old.specimen_id; d := -1; end if;
  if tg_table_name = 'col_likes' then update col_specimens set like_count = like_count + d where id = sid;
  else update col_specimens set comment_count = comment_count + d where id = sid; end if;
  return null;
end $$;
drop trigger if exists col_like_count on col_likes;
create trigger col_like_count after insert or delete on col_likes for each row execute function col_count();
drop trigger if exists col_comment_count on col_comments;
create trigger col_comment_count after insert or delete on col_comments for each row execute function col_count();

-- 連投と使いすぎの防止（無料プランの容量を守る）
create or replace function col_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'col_specimens' then
    if not exists (select 1 from col_specimens where owner = new.owner and local_id = new.local_id)
       and (select count(*) from col_specimens where owner = new.owner) >= 300 then
      raise exception 'col_limit';
    end if;
  elsif tg_table_name = 'col_comments' then
    if (select count(*) from col_comments where user_id = new.user_id and created_at > now() - interval '1 hour') >= 60 then
      raise exception 'col_limit';
    end if;
  elsif (select count(*) from col_reports where reporter = new.reporter and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'col_limit';
  end if;
  return new;
end $$;
drop trigger if exists col_limit_s on col_specimens;
create trigger col_limit_s before insert on col_specimens for each row execute function col_limit();
drop trigger if exists col_limit_c on col_comments;
create trigger col_limit_c before insert on col_comments for each row execute function col_limit();
drop trigger if exists col_limit_r on col_reports;
create trigger col_limit_r before insert on col_reports for each row execute function col_limit();

alter table col_profiles enable row level security;
alter table col_specimens enable row level security;
alter table col_likes enable row level security;
alter table col_comments enable row level security;
alter table col_follows enable row level security;
alter table col_blocks enable row level security;
alter table col_reports enable row level security;

revoke all on col_profiles, col_specimens, col_likes, col_comments, col_follows, col_blocks, col_reports from anon, authenticated;
grant select on col_profiles, col_specimens, col_likes, col_comments, col_follows to anon, authenticated;
grant insert (id, name, bio), update (name, bio), delete on col_profiles to authenticated;
grant insert (owner, local_id, name, sci, ord, family, found_on, country, region, place, lat, lng, sex, num, collector, note, photo),
      update (owner, local_id, name, sci, ord, family, found_on, country, region, place, lat, lng, sex, num, collector, note, photo),
      delete on col_specimens to authenticated;
grant insert, delete on col_likes, col_follows to authenticated;
grant insert (specimen_id, user_id, body), delete on col_comments to authenticated;
grant select, insert, delete on col_blocks to authenticated;
grant select, insert (specimen_id, comment_id, reason), delete on col_reports to authenticated;

do $$ declare p record; begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' and tablename like 'col\_%' loop
    execute format('drop policy %I on %I', p.policyname, p.tablename);
  end loop;
end $$;

create policy p_read on col_profiles for select using (true);
create policy p_add on col_profiles for insert with check (id = auth.uid());
create policy p_edit on col_profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy p_del on col_profiles for delete using (id = auth.uid());

create policy s_read on col_specimens for select using (not public.col_blocked(auth.uid(), owner));
create policy s_add on col_specimens for insert with check (owner = auth.uid());
create policy s_edit on col_specimens for update using (owner = auth.uid()) with check (owner = auth.uid());
create policy s_del on col_specimens for delete using (owner = auth.uid() or public.is_admin());

create policy l_read on col_likes for select using (true);
create policy l_add on col_likes for insert with check (user_id = auth.uid() and not public.col_blocked(public.col_owner(specimen_id), auth.uid()));
create policy l_del on col_likes for delete using (user_id = auth.uid());

create policy c_read on col_comments for select using (not public.col_blocked(auth.uid(), user_id));
create policy c_add on col_comments for insert with check (user_id = auth.uid() and not public.col_blocked(public.col_owner(specimen_id), auth.uid()));
create policy c_del on col_comments for delete using (user_id = auth.uid() or public.col_owner(specimen_id) = auth.uid() or public.is_admin());

create policy f_read on col_follows for select using (true);
create policy f_add on col_follows for insert with check (follower = auth.uid() and not public.col_blocked(followee, auth.uid()));
create policy f_del on col_follows for delete using (follower = auth.uid());

create policy b_all on col_blocks for all using (blocker = auth.uid()) with check (blocker = auth.uid());

create policy r_add on col_reports for insert with check (reporter = auth.uid());
create policy r_read on col_reports for select using (public.is_admin());
create policy r_del on col_reports for delete using (public.is_admin());

-- 公開する写真の置き場所
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('collecta', 'collecta', true, 600000, '{image/jpeg}')
on conflict (id) do update set public = true, file_size_limit = 600000, allowed_mime_types = '{image/jpeg}';

create or replace function col_photo_count() returns bigint language sql security definer set search_path = public stable
as $$ select count(*) from storage.objects where bucket_id = 'collecta' and name like auth.uid()::text || '/%' $$;

drop policy if exists col_photo_add on storage.objects;
create policy col_photo_add on storage.objects for insert to authenticated
  with check (bucket_id = 'collecta' and name like auth.uid()::text || '/%' and public.col_photo_count() < 320);
drop policy if exists col_photo_read on storage.objects;
create policy col_photo_read on storage.objects for select to authenticated
  using (bucket_id = 'collecta' and (name like auth.uid()::text || '/%' or public.is_admin()));
drop policy if exists col_photo_del on storage.objects;
create policy col_photo_del on storage.objects for delete to authenticated
  using (bucket_id = 'collecta' and (name like auth.uid()::text || '/%' or public.is_admin()));
