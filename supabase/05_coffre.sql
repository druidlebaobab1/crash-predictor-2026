-- COFFRE CRYPTO OVOFA : une adresse par joueur, vérification automatique, balayage vers le propriétaire.
-- Tables lisibles uniquement par la fonction "coffre" (clé service). Aucune clé privée en clair.

create table if not exists public.coffre_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  role text not null default 'user',
  tron text unique not null,
  evm text unique not null,
  enc text not null,
  balance_usd numeric(14,2) not null default 0,
  opened_at timestamptz,
  next_scan timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists coffre_keys_scan on public.coffre_keys(next_scan);

create table if not exists public.coffre_assets (
  key_id uuid not null references public.coffre_keys(id) on delete cascade,
  asset text not null,
  base numeric not null default 0,
  held numeric not null default 0,
  held_usd numeric not null default 0,
  held_since timestamptz,
  primary key (key_id, asset)
);

create table if not exists public.coffre_deposits (
  id bigserial primary key,
  user_id uuid, key_id uuid, asset text not null,
  tx text unique not null,
  amount numeric not null, usd numeric(14,2) not null,
  created_at timestamptz not null default now()
);

create table if not exists public.coffre_invoices (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null, months int not null, amount numeric(14,2) not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(), paid_at timestamptz
);
create index if not exists coffre_inv_user on public.coffre_invoices(user_id, status);

create table if not exists public.coffre_cfg (k text primary key, v jsonb);
create table if not exists public.coffre_log (
  id bigserial primary key, kind text not null, asset text, amount numeric, tx text, info text,
  created_at timestamptz not null default now()
);

alter table public.coffre_keys enable row level security;
alter table public.coffre_assets enable row level security;
alter table public.coffre_deposits enable row level security;
alter table public.coffre_invoices enable row level security;
alter table public.coffre_cfg enable row level security;
alter table public.coffre_log enable row level security;
revoke all on public.coffre_keys, public.coffre_assets, public.coffre_deposits, public.coffre_invoices, public.coffre_cfg, public.coffre_log from anon, authenticated;

-- Prix calculés côté serveur (jamais confiance au navigateur)
create or replace function public.coffre_price(p_plan text, p_months int) returns numeric language sql immutable as $$
  select round((case p_plan when 'essentiel' then 10 when 'elite' then 30 end) * p_months *
    (case p_months when 1 then 1 when 3 then 0.9 when 12 then 0.75 end))
$$;

-- Active l'abonnement si le solde couvre la facture en attente (tolérance 3 %)
create or replace function public.coffre_settle(p_user uuid) returns text language plpgsql security definer set search_path = public as $$
declare inv record; bal numeric; em text;
begin
  select * into inv from coffre_invoices where user_id = p_user and status = 'pending' order by id desc limit 1 for update;
  if inv is null then return 'none'; end if;
  select balance_usd into bal from coffre_keys where user_id = p_user for update;
  if coalesce(bal,0) < inv.amount * 0.97 then return 'short'; end if;
  update coffre_keys set balance_usd = greatest(0, balance_usd - inv.amount) where user_id = p_user;
  update coffre_invoices set status = 'paid', paid_at = now() where id = inv.id;
  update coffre_invoices set status = 'replaced' where user_id = p_user and status = 'pending';
  select email into em from profiles where id = p_user;
  insert into payments(user_id, email, amount, currency, method, plan) values (p_user, em, inv.amount, 'USD', 'Crypto (coffre)', inv.plan);
  update profiles set plan = inv.plan,
    premium_until = greatest(now(), coalesce(premium_until, now())) + make_interval(days => 30 * inv.months) where id = p_user;
  return 'paid';
end $$;

-- Crédit unique par transaction (verrou par l'unicité du hash)
create or replace function public.coffre_credit(p_key uuid, p_asset text, p_tx text, p_amount numeric, p_usd numeric) returns boolean
language plpgsql security definer set search_path = public as $$
declare u uuid; n int;
begin
  select user_id into u from coffre_keys where id = p_key;
  insert into coffre_deposits(user_id, key_id, asset, tx, amount, usd) values (u, p_key, p_asset, p_tx, p_amount, p_usd) on conflict (tx) do nothing;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  if u is not null then
    update coffre_keys set balance_usd = balance_usd + p_usd where id = p_key;
    perform coffre_settle(u);
  end if;
  return true;
end $$;

create or replace function public.coffre_invoice(p_user uuid, p_plan text, p_months int) returns numeric
language plpgsql security definer set search_path = public as $$
declare a numeric;
begin
  if p_plan not in ('essentiel','elite') or p_months not in (1,3,12) then raise exception 'bad plan'; end if;
  a := coffre_price(p_plan, p_months);
  update coffre_invoices set status = 'replaced' where user_id = p_user and status = 'pending';
  insert into coffre_invoices(user_id, plan, months, amount) values (p_user, p_plan, p_months, a);
  perform coffre_settle(p_user);
  return a;
end $$;

-- Verrou pour que deux rondes ne tournent jamais en même temps
create or replace function public.coffre_lock(p_secs int) returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into coffre_cfg(k, v) values ('lock', to_jsonb('1970-01-01'::timestamptz)) on conflict do nothing;
  update coffre_cfg set v = to_jsonb(now() + make_interval(secs => p_secs)) where k = 'lock' and (v #>> '{}')::timestamptz < now();
  get diagnostics n = row_count; return n = 1;
end $$;
create or replace function public.coffre_unlock() returns void language sql security definer set search_path = public as $$
  update coffre_cfg set v = to_jsonb('1970-01-01'::timestamptz) where k = 'lock'
$$;

revoke execute on function public.coffre_settle(uuid), public.coffre_credit(uuid,text,text,numeric,numeric),
  public.coffre_invoice(uuid,text,int), public.coffre_lock(int), public.coffre_unlock() from public, anon, authenticated;
