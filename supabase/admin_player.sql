-- Fiche joueur + jeux demandés (admin seulement)
create or replace function public.admin_player(p_uid uuid) returns json
language plpgsql security definer set search_path to 'public' as $$
declare r json;
begin
 if not public.is_admin() then raise exception 'not admin'; end if;
 select json_build_object(
  'p',(select row_to_json(x) from (select id,email,pseudo,country,lang,plan,premium_until,created_at,last_seen,pub_id,avatar_url from profiles where id=p_uid) x),
  'pays',(select coalesce(json_agg(x order by x.created_at),'[]') from (select amount,currency,method,plan,created_at from payments where user_id=p_uid) x),
  'orders',(select coalesce(json_agg(x order by x.created_at desc),'[]') from (select plan,months,amount_usd,status,created_at,paid_at from mk_orders where user_id=p_uid order by created_at desc limit 20) x),
  'games',(select coalesce(json_agg(x order by x.signals desc,x.opens desc),'[]') from (select game,count(*) filter (where kind='open') opens,count(*) filter (where kind='signal') signals,max(created_at) last from game_events where user_id=p_uid group by game) x),
  'ev',(select coalesce(json_agg(x order by x.created_at desc),'[]') from (select game,kind,created_at from game_events where user_id=p_uid order by created_at desc limit 40) x),
  'vis',(select json_build_object('days',count(distinct day),'first',min(first_at),'last',max(last_at),'dev',count(distinct device)) from visits where user_id=p_uid),
  'msgs',(select count(*) from messages where user_id=p_uid and not from_admin)
 ) into r;
 return r;
end $$;
create or replace function public.admin_game_range(p_from timestamptz, p_to timestamptz)
returns table(game text, opens bigint, signals bigint, players bigint)
language plpgsql security definer set search_path to 'public' as $$
begin
 if not public.is_admin() then raise exception 'not admin'; end if;
 return query select e.game,count(*) filter (where e.kind='open'),count(*) filter (where e.kind='signal'),count(distinct e.user_id)
 from game_events e where e.created_at>=p_from and e.created_at<p_to group by e.game order by 3 desc,2 desc;
end $$;
create or replace function public.admin_game_players(p_game text, p_from timestamptz, p_to timestamptz)
returns table(user_id uuid, pseudo text, email text, country text, premium_until timestamptz, plan text, opens bigint, signals bigint, last timestamptz)
language plpgsql security definer set search_path to 'public' as $$
begin
 if not public.is_admin() then raise exception 'not admin'; end if;
 return query select e.user_id,p.pseudo,p.email,p.country,p.premium_until,p.plan,count(*) filter (where e.kind='open'),count(*) filter (where e.kind='signal'),max(e.created_at)
 from game_events e left join profiles p on p.id=e.user_id where e.game=p_game and e.created_at>=p_from and e.created_at<p_to group by e.user_id,p.pseudo,p.email,p.country,p.premium_until,p.plan order by 8 desc,7 desc limit 300;
end $$;
revoke all on function public.admin_player(uuid) from public, anon;
revoke all on function public.admin_game_range(timestamptz,timestamptz) from public, anon;
revoke all on function public.admin_game_players(text,timestamptz,timestamptz) from public, anon;
grant execute on function public.admin_player(uuid) to authenticated;
grant execute on function public.admin_game_range(timestamptz,timestamptz) to authenticated;
grant execute on function public.admin_game_players(text,timestamptz,timestamptz) to authenticated;
