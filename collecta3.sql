-- Collecta 新しい構成（同定相談・保存・研究プロジェクト）。collecta.sql を実行したあとに、これを SQL Editor で Run（何回実行してもOK）


alter table col_profiles add column if not exists avatar text not null default ''
  check (avatar = '' or (avatar like 'data:image/jpeg;base64,%' and char_length(avatar) <= 30000));
alter table col_specimens add column if not exists caption text not null default '' check (char_length(caption) <= 300);
alter table col_likes add column if not exists created_at timestamptz not null default now();
alter table col_follows add column if not exists created_at timestamptz not null default now();

grant insert (avatar), update (avatar) on col_profiles to authenticated;
grant insert (caption), update (caption) on col_specimens to authenticated;

-- 自分への反応（いいね・コメント・フォロー）。自分の分だけ返す
create or replace function col_activity() returns table(kind text, actor uuid, specimen uuid, title text, body text, at timestamptz)
language sql security definer set search_path = public stable as $$
  select a.* from (
    select 'like'::text, l.user_id, s.id, s.name, ''::text, l.created_at
      from col_likes l join col_specimens s on s.id = l.specimen_id where s.owner = auth.uid()
    union all
    select 'comment', c.user_id, s.id, s.name, c.body, c.created_at
      from col_comments c join col_specimens s on s.id = c.specimen_id where s.owner = auth.uid()
    union all
    select 'follow', f.follower, null::uuid, '', '', f.created_at from col_follows f where f.followee = auth.uid()
  ) a(kind, actor, specimen, title, body, at)
  where a.actor <> auth.uid() and not col_blocked(auth.uid(), a.actor)
  order by a.at desc limit 50
$$;
revoke all on function col_activity() from public, anon;
grant execute on function col_activity() to authenticated;

-- 標本の追加項目
alter table col_specimens add column if not exists env text not null default '' check (char_length(env) <= 100);
alter table col_specimens add column if not exists identifier text not null default '' check (char_length(identifier) <= 40);
alter table col_specimens add column if not exists status text not null default 'done' check (status in ('unknown','candidate','done'));
alter table col_specimens add column if not exists question text not null default '' check (char_length(question) <= 300);
alter table col_specimens add column if not exists photo_back text not null default '';
alter table col_specimens add column if not exists photo_detail text not null default '';
alter table col_specimens add column if not exists measures jsonb not null default '{}' check (jsonb_typeof(measures) = 'object' and char_length(measures::text) <= 1000);
alter table col_specimens drop constraint if exists col_photo_paths;
alter table col_specimens add constraint col_photo_paths check (
  (photo_back = '' or (photo_back like owner::text || '/%' and photo_back ~ '^[0-9a-f-]{36}/[a-z0-9]{1,40}\.jpg$')) and
  (photo_detail = '' or (photo_detail like owner::text || '/%' and photo_detail ~ '^[0-9a-f-]{36}/[a-z0-9]{1,40}\.jpg$')));
grant insert (env, identifier, status, question, photo_back, photo_detail, measures),
      update (env, identifier, status, question, photo_back, photo_detail, measures) on col_specimens to authenticated;

-- 写真が3枚になったので、1人あたりの枚数を増やす
drop policy if exists col_photo_add on storage.objects;
create policy col_photo_add on storage.objects for insert to authenticated
  with check (bucket_id = 'collecta' and name like auth.uid()::text || '/%' and public.col_photo_count() < 600);

-- 保存（自分だけが見られる）
create table if not exists col_saves (
  specimen_id uuid references col_specimens on delete cascade,
  user_id uuid default auth.uid() references col_profiles on delete cascade,
  primary key (specimen_id, user_id));

-- 同定の回答（そのまま同定履歴になる）
create table if not exists col_ids (
  id bigint generated always as identity primary key,
  specimen_id uuid not null references col_specimens on delete cascade,
  user_id uuid not null default auth.uid() references col_profiles on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  sci text not null default '' check (char_length(sci) <= 80),
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  accepted_at timestamptz);

create or replace function col_id_added() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from col_ids where user_id = new.user_id and created_at > now() - interval '1 hour') >= 30 then raise exception 'col_limit'; end if;
  update col_specimens set status = 'candidate' where id = new.specimen_id and status = 'unknown';
  return new;
end $$;
drop trigger if exists col_id_added on col_ids;
create trigger col_id_added before insert on col_ids for each row execute function col_id_added();

-- 回答を採用できるのは標本の持ち主だけ
create or replace function col_accept(answer bigint) returns void language plpgsql security definer set search_path = public as $$
declare a col_ids;
begin
  select * into a from col_ids where id = answer;
  if a.id is null or col_owner(a.specimen_id) is distinct from auth.uid() then raise exception 'not allowed'; end if;
  update col_specimens set name = a.name, sci = a.sci, status = 'done',
    identifier = (select name from col_profiles where id = a.user_id) where id = a.specimen_id;
  update col_ids set accepted_at = now() where id = answer;
end $$;

-- 共同研究プロジェクト（中身は参加者だけが見られる）
create table if not exists col_projects (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references col_profiles on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  about text not null default '' check (char_length(about) <= 300),
  code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  created_at timestamptz not null default now());
create table if not exists col_members (
  project_id uuid references col_projects on delete cascade,
  user_id uuid references col_profiles on delete cascade,
  primary key (project_id, user_id));
create table if not exists col_data (
  project_id uuid not null,
  user_id uuid not null default auth.uid(),
  local_id text not null check (char_length(local_id) <= 40),
  name text not null check (char_length(name) between 1 and 60),
  region text not null default '' check (char_length(region) <= 40),
  sex text not null default '' check (char_length(sex) <= 10),
  measures jsonb not null check (jsonb_typeof(measures) = 'object' and char_length(measures::text) <= 1000),
  primary key (project_id, user_id, local_id),
  foreign key (project_id, user_id) references col_members on delete cascade);

create or replace function col_is_member(pid uuid) returns boolean language sql security definer set search_path = public stable
as $$ select exists(select 1 from col_members where project_id = pid and user_id = auth.uid()) $$;

create or replace function col_new_project(ptitle text, pabout text) returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if not exists (select 1 from col_profiles where id = auth.uid()) then raise exception 'login required'; end if;
  if (select count(*) from col_projects where owner = auth.uid()) >= 10 then raise exception 'col_limit'; end if;
  insert into col_projects (owner, title, about) values (auth.uid(), ptitle, pabout) returning id into pid;
  insert into col_members values (pid, auth.uid());
  return pid;
end $$;
create or replace function col_join(invite text) returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if not exists (select 1 from col_profiles where id = auth.uid()) then raise exception 'login required'; end if;
  select id into pid from col_projects where code = upper(trim(invite)) and not col_blocked(owner, auth.uid());
  if pid is null then raise exception 'col_code'; end if;
  insert into col_members values (pid, auth.uid()) on conflict do nothing;
  return pid;
end $$;

alter table col_saves enable row level security;
alter table col_ids enable row level security;
alter table col_projects enable row level security;
alter table col_members enable row level security;
alter table col_data enable row level security;
revoke all on col_saves, col_ids, col_projects, col_members, col_data from anon, authenticated;
grant select, insert, delete on col_saves, col_data to authenticated;
grant update on col_data to authenticated;
grant select on col_ids to anon, authenticated;
grant insert (specimen_id, user_id, name, sci, reason), delete on col_ids to authenticated;
grant select, delete on col_projects, col_members to authenticated;

drop policy if exists sv_all on col_saves;
create policy sv_all on col_saves for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists i_read on col_ids;
create policy i_read on col_ids for select using (not public.col_blocked(auth.uid(), user_id));
drop policy if exists i_add on col_ids;
create policy i_add on col_ids for insert with check (user_id = auth.uid() and not public.col_blocked(public.col_owner(specimen_id), auth.uid()));
drop policy if exists i_del on col_ids;
create policy i_del on col_ids for delete using (user_id = auth.uid() or public.is_admin());
drop policy if exists pj_read on col_projects;
create policy pj_read on col_projects for select using (public.col_is_member(id));
drop policy if exists pj_del on col_projects;
create policy pj_del on col_projects for delete using (owner = auth.uid());
drop policy if exists m_read on col_members;
create policy m_read on col_members for select using (public.col_is_member(project_id));
drop policy if exists m_del on col_members;
create policy m_del on col_members for delete using (user_id = auth.uid()
  or exists (select 1 from col_projects p where p.id = project_id and p.owner = auth.uid()));
drop policy if exists d_read on col_data;
create policy d_read on col_data for select using (public.col_is_member(project_id));
drop policy if exists d_add on col_data;
create policy d_add on col_data for insert with check (user_id = auth.uid() and public.col_is_member(project_id));
drop policy if exists d_edit on col_data;
create policy d_edit on col_data for update using (user_id = auth.uid()) with check (user_id = auth.uid() and public.col_is_member(project_id));
drop policy if exists d_del on col_data;
create policy d_del on col_data for delete using (user_id = auth.uid());

-- 通知に同定の回答を追加
create or replace function col_activity() returns table(kind text, actor uuid, specimen uuid, title text, body text, at timestamptz)
language sql security definer set search_path = public stable as $$
  select a.* from (
    select 'like'::text, l.user_id, s.id, s.name, ''::text, l.created_at
      from col_likes l join col_specimens s on s.id = l.specimen_id where s.owner = auth.uid()
    union all
    select 'comment', c.user_id, s.id, s.name, c.body, c.created_at
      from col_comments c join col_specimens s on s.id = c.specimen_id where s.owner = auth.uid()
    union all
    select 'id', i.user_id, s.id, s.name, i.name, i.created_at
      from col_ids i join col_specimens s on s.id = i.specimen_id where s.owner = auth.uid()
    union all
    select 'follow', f.follower, null::uuid, '', '', f.created_at from col_follows f where f.followee = auth.uid()
  ) a(kind, actor, specimen, title, body, at)
  where a.actor <> auth.uid() and not col_blocked(auth.uid(), a.actor)
  order by a.at desc limit 50
$$;
revoke all on function col_accept(bigint), col_new_project(text,text), col_join(text) from public, anon;
grant execute on function col_accept(bigint), col_new_project(text,text), col_join(text) to authenticated;
