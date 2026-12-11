-- OVOFA · mise à jour 3 : coupons du jour (paris) et statistiques des jeux

-- Membre actif ?
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists(select 1 from public.profiles where id = auth.uid() and premium_until > now())
$$;
grant execute on function public.is_member() to anon, authenticated;

-- 1. Coupons : le coupon du jour est réservé aux membres, l'historique est visible par tous
create table if not exists public.coupons (
  id bigserial primary key,
  day date not null default current_date,
  title text not null default 'Coupon du jour',
  items jsonb not null default '[]',
  status text not null default 'p',
  created_at timestamptz not null default now()
);
alter table public.coupons enable row level security;
drop policy if exists "coupons lecture" on public.coupons;
create policy "coupons lecture" on public.coupons for select
  using (status <> 'p' or day < current_date or public.is_member());
drop policy if exists "coupons admin" on public.coupons;
create policy "coupons admin" on public.coupons for all using (public.is_admin()) with check (public.is_admin());

-- Résumé public (nombre de coupons du jour, même pour les visiteurs)
create or replace function public.coupon_summary() returns table(day date, total bigint, matches bigint)
language sql stable security definer set search_path = public as $$
  select day, count(*), sum(jsonb_array_length(items)) from public.coupons
  where day >= current_date - 1 group by day
$$;
grant execute on function public.coupon_summary() to anon, authenticated;

-- 2. Statistiques des jeux
create table if not exists public.game_events (
  id bigserial primary key,
  game text not null,
  kind text not null default 'open',
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.game_events enable row level security;
drop policy if exists "jeux ajout" on public.game_events;
create policy "jeux ajout" on public.game_events for insert to authenticated with check (user_id = auth.uid());
create index if not exists game_events_at on public.game_events(created_at);

create or replace function public.admin_game_stats(p_days int)
returns table(game text, opens bigint, signals bigint, players bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  return query select e.game,
    count(*) filter (where e.kind = 'open'),
    count(*) filter (where e.kind = 'signal'),
    count(distinct e.user_id)
  from public.game_events e where e.created_at > now() - make_interval(days => p_days)
  group by e.game order by 3 desc, 2 desc limit 30;
end $$;
grant execute on function public.admin_game_stats(int) to authenticated;
