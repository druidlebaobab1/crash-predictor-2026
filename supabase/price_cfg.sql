-- Prix pilotés par une seule ligne : prix actuel jusqu'à "until", puis prix suivant automatiquement.
create table if not exists public.price_cfg(id int primary key default 1 check (id=1), cur_e numeric not null, cur_l numeric not null,
  next_e numeric, next_l numeric, until timestamptz);
alter table public.price_cfg enable row level security;
insert into public.price_cfg(id,cur_e,cur_l,next_e,next_l,until) values(1,8,15,16,30,'2026-12-19 11:00:00+00')
  on conflict (id) do update set cur_e=8,cur_l=15,next_e=16,next_l=30,until='2026-12-19 11:00:00+00';
create or replace function public.price_now() returns json language sql stable security definer set search_path=public as $$
  select case when c.until is not null and now() >= c.until and c.next_e is not null
    then json_build_object('e',c.next_e,'l',c.next_l)
    else json_build_object('e',c.cur_e,'l',c.cur_l,'ne',c.next_e,'nl',c.next_l,'until',c.until) end
  from price_cfg c where c.id=1 $$;
grant execute on function public.price_now() to anon, authenticated;
create or replace function public.coffre_price(p_plan text, p_months integer) returns numeric language sql stable security definer set search_path=public as $$
  select round((case p_plan when 'essentiel' then (price_now()->>'e')::numeric when 'elite' then (price_now()->>'l')::numeric end) * p_months *
    (case p_months when 1 then 1 when 3 then 0.9 when 12 then 0.75 end)) $$;
