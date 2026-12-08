-- ============================================================
-- 摸鱼台 · Supabase 初始化脚本
-- 用法：Supabase 控制台 → SQL Editor → 整段粘贴执行（只需一次）
-- 前置：Authentication → Providers → Email 开启，关掉 Confirm email
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) 游戏注册表：网页不硬编码，主页「排行榜」类目与各游戏单位都读这张表
-- ------------------------------------------------------------
create table if not exists public.games (
  id          text primary key,
  name        text not null,
  file        text not null,
  unit        text not null default '分',   -- 主指标单位
  sub         text,                          -- 副指标名（波次 / 丹心 / 钻石 / 用时）
  ranked      boolean not null default true, -- 是否参与排行榜
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 2) 玩家档案：昵称即账号，主题也存这里（云同步）
-- ------------------------------------------------------------
create table if not exists public.profiles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  nickname    text not null unique,
  theme       text not null default 'light' check (theme in ('dark','light')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint nickname_fmt check (nickname ~ '^[^@[:space:]]{2,16}$')
);

-- ------------------------------------------------------------
-- 3) 单局明细：每次「保留成绩」写一行
-- ------------------------------------------------------------
create table if not exists public.scores (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  game_id     text not null references public.games(id),
  score       int  not null check (score >= 0),
  sub         int,
  secs        int  check (secs is null or (secs >= 0 and secs <= 36000)),
  played_at   timestamptz not null default now(),
  meta        jsonb not null default '{}'::jsonb
);
create index if not exists scores_rank_idx on public.scores (game_id, score desc, played_at desc);
create index if not exists scores_user_idx on public.scores (user_id, game_id, played_at desc);

-- ------------------------------------------------------------
-- 4) 聚合表：最高分 / 最佳副指标 / 局数 / 累计秒 / 最近时间
--    （面板与主页榜单直接读这张表，不扫 scores 全表）
-- ------------------------------------------------------------
create table if not exists public.score_agg (
  user_id     uuid not null references auth.users(id) on delete cascade,
  game_id     text not null references public.games(id),
  best        int  not null default 0,
  best_sub    int,
  plays       int  not null default 0,
  total_secs  bigint not null default 0,
  last_at     timestamptz,
  updated_at  timestamptz not null default now(),
  primary key (user_id, game_id)
);

-- ------------------------------------------------------------
-- 5) 存档：世界种子 + 关键进度，每游戏最多 5 个档位
-- ------------------------------------------------------------
create table if not exists public.saves (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  game_id     text not null references public.games(id),
  slot        smallint not null default 1 check (slot between 1 and 5),
  seed        text not null,
  payload     jsonb not null default '{}'::jsonb,   -- 进度 / 资源 / 位置
  device      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, game_id, slot)
);
create index if not exists saves_user_game_idx on public.saves (user_id, game_id);

-- ------------------------------------------------------------
-- 6) 每日统计：统计面板的近 7 / 30 天柱状图读这张
-- ------------------------------------------------------------
create table if not exists public.daily_stats (
  user_id     uuid not null references auth.users(id) on delete cascade,
  day         date not null,
  game_id     text not null references public.games(id),
  plays       int  not null default 0,
  secs        bigint not null default 0,
  primary key (user_id, day, game_id)
);

-- ------------------------------------------------------------
-- 触发器：updated_at 自动维护
-- ------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();

drop trigger if exists trg_saves_touch on public.saves;
create trigger trg_saves_touch before update on public.saves
for each row execute function public.touch_updated_at();

drop trigger if exists trg_agg_touch on public.score_agg;
create trigger trg_agg_touch before update on public.score_agg
for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- 触发器：注册即建档案（昵称从 signUp 的 metadata 取）
-- ------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, nickname, theme)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'nickname',''), split_part(new.email,'@',1)),
    'light'
  );
  return new;
end $$;

drop trigger if exists trg_new_user on auth.users;
create trigger trg_new_user after insert on auth.users
for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- RPC：提交一局成绩（明细 + 聚合 + 每日，一次原子写入）
-- ------------------------------------------------------------
create or replace function public.submit_score(
  p_game text, p_score int, p_sub int default null,
  p_secs int default null, p_meta jsonb default '{}'::jsonb
) returns public.score_agg
language plpgsql security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  v   public.score_agg;
  d   date := (now() at time zone 'Asia/Shanghai')::date;
begin
  if uid is null then raise exception 'not authenticated'; end if;

  insert into public.scores (user_id, game_id, score, sub, secs, meta)
  values (uid, p_game, p_score, p_sub, p_secs, p_meta);

  insert into public.score_agg (user_id, game_id, best, best_sub, plays, total_secs, last_at)
  values (uid, p_game, p_score, p_sub, 1, coalesce(p_secs,0), now())
  on conflict (user_id, game_id) do update set
    best       = greatest(score_agg.best, excluded.best),
    best_sub   = greatest(coalesce(score_agg.best_sub, -1), coalesce(excluded.best_sub, -1)),
    plays      = score_agg.plays + 1,
    total_secs = score_agg.total_secs + excluded.total_secs,
    last_at    = now()
  returning * into v;

  insert into public.daily_stats (user_id, day, game_id, plays, secs)
  values (uid, d, p_game, 1, coalesce(p_secs,0))
  on conflict (user_id, day, game_id) do update set
    plays = daily_stats.plays + 1,
    secs  = daily_stats.secs + excluded.secs;

  return v;
end $$;

-- ------------------------------------------------------------
-- RPC：查询昵称是否可用（注册前调用，避免撞唯一约束）
-- ------------------------------------------------------------
create or replace function public.nickname_free(p_nick text)
returns boolean language sql security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where lower(nickname) = lower(p_nick));
$$;

-- ------------------------------------------------------------
-- RPC：存档写入（带冲突判定：云端更新时间比客户端新则拒绝）
-- ------------------------------------------------------------
create or replace function public.save_put(
  p_game text, p_slot smallint, p_seed text, p_payload jsonb,
  p_device text default null, p_client_ts timestamptz default null
) returns public.saves
language plpgsql security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  cur public.saves;
  v   public.saves;
begin
  if uid is null then raise exception 'not authenticated'; end if;

  select * into cur from public.saves
   where user_id = uid and game_id = p_game and slot = p_slot;

  if found and p_client_ts is not null and cur.updated_at > p_client_ts then
    return cur;   -- 云端更新，交客户端弹「选择保留哪份」
  end if;

  insert into public.saves (user_id, game_id, slot, seed, payload, device)
  values (uid, p_game, p_slot, p_seed, p_payload, p_device)
  on conflict (user_id, game_id, slot) do update set
    seed = excluded.seed, payload = excluded.payload, device = excluded.device
  returning * into v;

  return v;
end $$;

-- ------------------------------------------------------------
-- 视图 1：公开榜单（只暴露昵称与成绩，不暴露 user_id / 明细）
-- ------------------------------------------------------------
create or replace view public.leaderboard_public
with (security_invoker = false) as
select a.game_id,
       p.nickname,
       a.best,
       a.best_sub,
       a.plays,
       a.last_at
  from public.score_agg a
  join public.profiles p on p.user_id = a.user_id
  join public.games g     on g.id = a.game_id and g.ranked;

-- 视图 2：本人统计（近 30 天 + 分游戏聚合）
create or replace view public.my_daily
with (security_invoker = true) as
select user_id, day, game_id, plays, secs
  from public.daily_stats
 where day >= (now() at time zone 'Asia/Shanghai')::date - 29;

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------
alter table public.games       enable row level security;
alter table public.profiles    enable row level security;
alter table public.scores      enable row level security;
alter table public.score_agg   enable row level security;
alter table public.saves       enable row level security;
alter table public.daily_stats enable row level security;

-- games：所有人只读，写入只允许 service_role（后台）
drop policy if exists games_read on public.games;
create policy games_read on public.games
  for select to anon, authenticated using (true);

-- profiles：只有本人可读写
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists profiles_self_write on public.profiles;
create policy profiles_self_write on public.profiles
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- scores：本人插入 / 查询 / 删除
drop policy if exists scores_self_read on public.scores;
create policy scores_self_read on public.scores
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists scores_self_insert on public.scores;
create policy scores_self_insert on public.scores
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists scores_self_delete on public.scores;
create policy scores_self_delete on public.scores
  for delete to authenticated using (auth.uid() = user_id);

-- score_agg：本人可读（由 RPC 维护写入）
drop policy if exists agg_self_read on public.score_agg;
create policy agg_self_read on public.score_agg
  for select to authenticated using (auth.uid() = user_id);

-- saves：本人全权限
drop policy if exists saves_self_read on public.saves;
create policy saves_self_read on public.saves
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists saves_self_write on public.saves;
create policy saves_self_write on public.saves
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists saves_self_update on public.saves;
create policy saves_self_update on public.saves
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists saves_self_delete on public.saves;
create policy saves_self_delete on public.saves
  for delete to authenticated using (auth.uid() = user_id);

-- daily_stats：本人可读（由 RPC 维护写入）
drop policy if exists daily_self_read on public.daily_stats;
create policy daily_self_read on public.daily_stats
  for select to authenticated using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- 授权：匿名只可读 games 与公开榜；登录用户走 RLS
-- ------------------------------------------------------------
grant select on public.games to anon, authenticated;
grant select on public.leaderboard_public to anon, authenticated;
grant select on public.my_daily to authenticated;
grant execute on function public.nickname_free(text) to anon, authenticated;
grant execute on function public.submit_score(text,int,int,int,jsonb) to authenticated;
grant execute on function public.save_put(text,smallint,text,jsonb,text,timestamptz) to authenticated;

-- ------------------------------------------------------------
-- 初始游戏数据（与主页 / 各游戏 id 对应）
-- ------------------------------------------------------------
insert into public.games (id, name, file, unit, sub, ranked, sort) values
  ('stones', '愤怒的小石', 'shihan.html',        '分', '波次', true, 1),
  ('tears',  '我要摸泪',   'teyi.html',          '点', '用时', true, 2),
  ('dragon', '地龙模拟器', 'qiuyin.html',        '分', '丹心', true, 3),
  ('mc',     '挖钻石',     'mc.html',            '分', '钻石', true, 4),
  ('potato', '土豆保龄球', 'potato/potato.html', '分', '波次', true, 5),
  ('sky',    '直上云霄',   '直上云霄.html',      '层', '层数', true, 6),
  ('tomato', '安卓番茄',   'tomato.html',        '',   '',     false, 7),
  ('brb',    '十八码斗罗', 'brother-B.html',     '',   '',     false, 8),
  ('jiayu',  '制取甲鱼',   'jiayu.html',         '',   '',     false, 9)
on conflict (id) do update set
  name = excluded.name, file = excluded.file,
  unit = excluded.unit, sub = excluded.sub,
  ranked = excluded.ranked, sort = excluded.sort;
