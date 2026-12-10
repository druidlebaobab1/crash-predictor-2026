-- OVOFA : comptes membres (coller dans Supabase > SQL Editor > Run)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  pseudo text,
  country text,
  premium_until timestamptz,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create table if not exists public.admins (
  id uuid primary key references auth.users(id) on delete cascade
);
alter table public.profiles enable row level security;
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.admins where id = auth.uid()) $$;

-- fiche créée automatiquement à chaque inscription
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, email, pseudo, country)
  values (new.id, new.email,
          left(coalesce(nullif(trim(new.raw_user_meta_data->>'pseudo'),''), split_part(new.email,'@',1)), 24),
          upper(left(new.raw_user_meta_data->>'country', 2)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- "en ligne" : le site appelle touch_me() à chaque visite
create or replace function public.touch_me() returns void
language sql security definer set search_path = public as
$$ update public.profiles set last_seen = now() where id = auth.uid() $$;

-- règles d'accès
drop policy if exists "lire sa fiche" on public.profiles;
create policy "lire sa fiche" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
drop policy if exists "modifier sa fiche" on public.profiles;
create policy "modifier sa fiche" on public.profiles for update
  using (id = auth.uid() or public.is_admin());
drop policy if exists "admin lit admins" on public.admins;
create policy "admin lit admins" on public.admins for select using (public.is_admin());

-- un membre peut changer son pseudo, jamais son premium
revoke update on public.profiles from authenticated, anon;
grant update (pseudo) on public.profiles to authenticated;
grant execute on function public.touch_me() to authenticated;

-- admin : activer / suspendre le premium
create or replace function public.set_premium(uid uuid, until timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  update public.profiles set premium_until = until where id = uid;
end $$;
grant execute on function public.set_premium(uuid, timestamptz) to authenticated;

-- paiements
create table if not exists public.payments (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete set null,
  email text, amount numeric(12,2) not null, currency text not null default 'USD',
  method text, status text not null default 'paid',
  created_at timestamptz not null default now()
);
alter table public.payments enable row level security;
drop policy if exists "voir paiements" on public.payments;
create policy "voir paiements" on public.payments for select using (user_id = auth.uid() or public.is_admin());
create or replace function public.admin_add_payment(p_email text, p_amount numeric, p_currency text, p_method text, p_days int)
returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  select id into u from public.profiles where lower(email) = lower(p_email);
  if u is null then raise exception 'no user'; end if;
  insert into public.payments(user_id, email, amount, currency, method) values (u, lower(p_email), p_amount, p_currency, p_method);
  update public.profiles set premium_until = greatest(now(), coalesce(premium_until, now())) + make_interval(days => p_days) where id = u;
end $$;
grant execute on function public.admin_add_payment(text, numeric, text, text, int) to authenticated;

-- fréquentation
create table if not exists public.visits (day date not null default current_date, device text not null, user_id uuid, country text, first_at timestamptz not null default now(), last_at timestamptz not null default now(), primary key (day, device));
alter table public.visits enable row level security;
drop policy if exists "admin visites" on public.visits;
create policy "admin visites" on public.visits for select using (public.is_admin());
create or replace function public.track(p_device text, p_country text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_device is null or length(p_device) > 64 then return; end if;
  insert into public.visits(day, device, user_id, country) values (current_date, p_device, auth.uid(), nullif(upper(left(p_country, 2)), ''))
  on conflict (day, device) do update set last_at = now(), user_id = coalesce(auth.uid(), visits.user_id);
  if auth.uid() is not null then update public.profiles set last_seen = now() where id = auth.uid(); end if;
end $$;
grant execute on function public.track(text, text) to anon, authenticated;
create or replace function public.admin_live() returns table(visitors bigint) language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  return query select count(*) from public.visits where last_at > now() - interval '5 minutes';
end $$;
grant execute on function public.admin_live() to authenticated;
create or replace function public.admin_traffic(p_days int) returns table(day date, visitors bigint, members bigint, signups bigint, paid_signups bigint, first_payments bigint) language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  return query
  select g.dd::date,
    (select count(*) from public.visits v where v.day = g.dd::date),
    (select count(distinct v.user_id) from public.visits v where v.day = g.dd::date and v.user_id is not null),
    (select count(*) from public.profiles p where p.created_at::date = g.dd::date),
    (select count(*) from public.profiles p where p.created_at::date = g.dd::date and exists (select 1 from public.payments x where x.user_id = p.id)),
    (select count(*) from public.payments x where x.created_at::date = g.dd::date and not exists (select 1 from public.payments y where y.user_id = x.user_id and y.created_at < x.created_at))
  from generate_series(current_date - (p_days - 1), current_date, interval '1 day') as g(dd)
  order by 1 desc;
end $$;
grant execute on function public.admin_traffic(int) to authenticated;

-- messagerie
create table if not exists public.messages (id bigserial primary key, user_id uuid not null references auth.users(id) on delete cascade, from_admin boolean not null default false, body text not null check (length(body) between 1 and 2000), read boolean not null default false, created_at timestamptz not null default now());
alter table public.messages enable row level security;
drop policy if exists "lire messages" on public.messages;
create policy "lire messages" on public.messages for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "ecrire message" on public.messages;
create policy "ecrire message" on public.messages for insert with check ((user_id = auth.uid() and from_admin = false) or public.is_admin());
drop policy if exists "marquer lu" on public.messages;
create policy "marquer lu" on public.messages for update using (public.is_admin());
