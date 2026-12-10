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
