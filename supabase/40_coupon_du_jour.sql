create table if not exists public.coupon_day(day date primary key, match_id bigint not null, at timestamptz default now());
alter table public.coupon_day enable row level security;
create or replace function public.coupon_days(p_n int default 8)
returns table(id bigint, sport text, day date, kickoff timestamptz, league_id int, league text, country text, flag text, league_logo text, home text, away text, home_logo text, away_logo text, status text, gh int, ga int, xt text, odds jsonb, pred jsonb, result text, score_hit boolean, tip jsonb)
language plpgsql security definer set search_path to 'public' as $$
declare d date := (now() at time zone 'utc')::date; mid bigint; dd date;
begin
  for dd in select generate_series(d, d + 1, interval '1 day')::date loop
    if not exists(select 1 from coupon_day c where c.day = dd) then
      select m.id into mid from foot_matches m
       where m.day = dd and coalesce(m.sport,'foot') in ('foot','basket') and m.kickoff > now() + interval '20 minutes' and m.result is null
         and (m.tip->>'odd')::numeric between 1.40 and 1.73
       order by ((m.tip->>'odd')::numeric between 1.50 and 1.65) desc, (m.tip->>'p')::numeric desc nulls last, m.kickoff limit 1;
      if mid is not null then insert into coupon_day(day, match_id) values (dd, mid) on conflict do nothing; end if;
      mid := null;
    end if;
  end loop;
  return query select m.id,m.sport,m.day,m.kickoff,m.league_id,m.league,m.country,m.flag,m.league_logo,m.home,m.away,m.home_logo,m.away_logo,m.status,m.gh,m.ga,m.xt,m.odds,m.pred,m.result,m.score_hit,
    case when m.result is not null or public.is_member() then m.tip end
   from coupon_day c join foot_matches m on m.id = c.match_id
   where c.day > d - p_n order by c.day desc;
end $$;
grant execute on function public.coupon_days(int) to anon, authenticated;
