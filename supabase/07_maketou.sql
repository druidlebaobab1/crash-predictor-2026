-- Paiement Mobile Money / carte via Maketou (Moneroo) : une commande par panier,
-- activation unique quand Maketou confirme le statut "completed".
create table if not exists public.mk_orders (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null, months int not null,
  amount_usd numeric not null, amount_local numeric not null, currency text not null default 'XOF',
  cart_id text unique, status text not null default 'new',
  created_at timestamptz not null default now(), paid_at timestamptz
);
create index if not exists mk_orders_user on public.mk_orders(user_id, id desc);
create index if not exists mk_orders_pending on public.mk_orders(status, created_at);
alter table public.mk_orders enable row level security;
revoke all on public.mk_orders from anon, authenticated;

create or replace function public.mk_settle(p_cart text) returns text
language plpgsql security definer set search_path = public as $$
declare o record; em text;
begin
  select * into o from mk_orders where cart_id = p_cart for update;
  if o is null then return 'none'; end if;
  if o.status = 'completed' then return 'already'; end if;
  update mk_orders set status = 'completed', paid_at = now() where id = o.id;
  select email into em from profiles where id = o.user_id;
  insert into payments(user_id, email, amount, currency, method, plan) values (o.user_id, em, o.amount_usd, 'USD', 'Mobile Money / carte (Maketou)', o.plan);
  update profiles set plan = o.plan,
    premium_until = greatest(now(), coalesce(premium_until, now())) + make_interval(days => 30 * o.months) where id = o.user_id;
  return 'paid';
end $$;
revoke all on function public.mk_settle(text) from public, anon, authenticated;
