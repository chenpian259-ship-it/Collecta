-- Collecta 追加：プロフィール写真・ひとこと・通知。collecta.sql のあとに SQL Editor で Run（何回実行してもOK）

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
