-- Pronostics football automatiques (fonction "foot", API-Football côté serveur)
create table if not exists public.foot_matches (
  id bigint primary key,            -- fixture id API-Football
  day date not null,
  kickoff timestamptz not null,
  league_id int, league text, country text, flag text, league_logo text,
  home text, away text, home_logo text, away_logo text,
  status text default 'NS', gh int, ga int,
  odds jsonb, pred jsonb,
  result text,                      -- 'w' gagné, 'l' perdu, null en attente
  score_hit boolean,
  updated_at timestamptz default now()
);
create index if not exists foot_matches_day on public.foot_matches(day);
alter table public.foot_matches enable row level security;
drop policy if exists foot_read on public.foot_matches;
create policy foot_read on public.foot_matches for select using (true);
grant select on public.foot_matches to anon, authenticated;

-- Le conseil (tip) est réservé aux abonnés : colonne non lisible en direct, servie par foot_tips()
alter table public.foot_matches add column if not exists tip jsonb;
revoke select on public.foot_matches from anon, authenticated;
grant select (id,day,kickoff,league_id,league,country,flag,league_logo,home,away,home_logo,away_logo,status,gh,ga,odds,pred,result,score_hit,updated_at) on public.foot_matches to anon, authenticated;
create or replace function public.foot_tips(p_from date, p_to date)
returns table(id bigint, tip jsonb) language sql security definer set search_path=public stable as $$
  select m.id, case
    when m.result is not null or m.kickoff < now() then m.tip
    when exists(select 1 from admins a where a.id = auth.uid()) then m.tip
    when exists(select 1 from profiles p where p.id = auth.uid() and p.premium_until > now()) then m.tip
    else null end
  from foot_matches m where m.day between p_from and p_to;
$$;
grant execute on function public.foot_tips(date,date) to anon, authenticated;
