-- ============================================================
-- 补丁 1：submit_score / save_put 改为 security definer
-- 原因：这两支函数原本是 security invoker，受 score_agg、daily_stats
--       的 RLS（仅允许本人 select）限制，写聚合时报
--       42501 new row violates row-level security policy
-- 处理：函数以库所有者身份执行，写入聚合表；客户端仍无法直接改聚合表
-- 用法：SQL Editor → New query → 粘贴 → Run
-- ============================================================

create or replace function public.submit_score(
  p_game text, p_score int, p_sub int default null,
  p_secs int default null, p_meta jsonb default '{}'::jsonb
) returns public.score_agg
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v   public.score_agg;
  d   date := (now() at time zone 'Asia/Shanghai')::date;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_score is null or p_score < 0 then raise exception 'bad score'; end if;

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

create or replace function public.save_put(
  p_game text, p_slot smallint, p_seed text, p_payload jsonb,
  p_device text default null, p_client_ts timestamptz default null
) returns public.saves
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  cur public.saves;
  v   public.saves;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_slot < 1 or p_slot > 5 then raise exception 'bad slot'; end if;

  select * into cur from public.saves
   where user_id = uid and game_id = p_game and slot = p_slot;

  if found and p_client_ts is not null and cur.updated_at > p_client_ts then
    return cur;
  end if;

  insert into public.saves (user_id, game_id, slot, seed, payload, device)
  values (uid, p_game, p_slot, p_seed, p_payload, p_device)
  on conflict (user_id, game_id, slot) do update set
    seed = excluded.seed, payload = excluded.payload, device = excluded.device
  returning * into v;

  return v;
end $$;

grant execute on function public.submit_score(text,int,int,int,jsonb) to authenticated;
grant execute on function public.save_put(text,smallint,text,jsonb,text,timestamptz) to authenticated;

-- 客户端不许直接写聚合表与每日表（只留 RPC 这条路）
revoke insert, update, delete on public.score_agg   from anon, authenticated;
revoke insert, update, delete on public.daily_stats from anon, authenticated;
