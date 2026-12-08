-- 学院航路：在线排行榜（仅公开玩家名称和分数）
create table if not exists public.leaderboard (
  id bigint generated always as identity primary key,
  player_name text not null check (char_length(player_name) between 1 and 20),
  score integer not null check (score >= 0),
  created_at timestamptz not null default now()
);

create index if not exists leaderboard_score_created_idx
on public.leaderboard (score desc, created_at asc);

alter table public.leaderboard enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert on public.leaderboard to anon, authenticated;
grant usage, select on sequence public.leaderboard_id_seq to anon, authenticated;

drop policy if exists "Anyone can read leaderboard" on public.leaderboard;
create policy "Anyone can read leaderboard"
on public.leaderboard for select to anon, authenticated using (true);

drop policy if exists "Anyone can submit a score" on public.leaderboard;
create policy "Anyone can submit a score"
on public.leaderboard for insert to anon, authenticated
with check (
  char_length(trim(player_name)) between 1 and 20
  and score >= 0
);

-- 启用 Realtime 推送；若已在 publication 中则忽略重复添加。
do $$
begin
  alter publication supabase_realtime add table public.leaderboard;
exception when duplicate_object then null;
end $$;
