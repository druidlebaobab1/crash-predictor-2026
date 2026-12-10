-- OVOFA · mise à jour 2 : photos de profil, formules, coffre, demandes de paiement

-- 1. Profils : photo + formule
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists plan text;
grant update (pseudo, avatar_url) on public.profiles to authenticated;

-- 2. Paiements : formule
alter table public.payments add column if not exists plan text;

-- 3. Stockage des photos de profil (gardées à vie)
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
  on conflict (id) do update set public = true;
drop policy if exists "photos lecture" on storage.objects;
create policy "photos lecture" on storage.objects for select using (bucket_id = 'avatars');
drop policy if exists "photos ajout" on storage.objects;
create policy "photos ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "photos modif" on storage.objects;
create policy "photos modif" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4. Coffre : adresses de réception (lisibles par le site, modifiables par l'admin)
create table if not exists public.vault (
  id text primary key, label text not null, network text, address text,
  updated_at timestamptz not null default now()
);
alter table public.vault enable row level security;
drop policy if exists "coffre lecture" on public.vault;
create policy "coffre lecture" on public.vault for select using (true);
drop policy if exists "coffre admin" on public.vault;
create policy "coffre admin" on public.vault for all using (public.is_admin()) with check (public.is_admin());

-- 5. Demandes de paiement envoyées par les membres (preuve / identifiant de transaction)
create table if not exists public.pay_requests (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text, plan text not null, months int not null default 1,
  amount numeric(12,2) not null, currency text not null default 'USD',
  method text, proof text, status text not null default 'pending',
  created_at timestamptz not null default now()
);
alter table public.pay_requests enable row level security;
drop policy if exists "demande lecture" on public.pay_requests;
create policy "demande lecture" on public.pay_requests for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "demande ajout" on public.pay_requests;
create policy "demande ajout" on public.pay_requests for insert with check (user_id = auth.uid() and status = 'pending');
drop policy if exists "demande admin" on public.pay_requests;
create policy "demande admin" on public.pay_requests for update using (public.is_admin());

-- 6. Enregistrer un paiement avec la formule
drop function if exists public.admin_add_payment(text, numeric, text, text, int);
create or replace function public.admin_add_payment(p_email text, p_amount numeric, p_currency text, p_method text, p_days int, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  select id into u from public.profiles where lower(email) = lower(p_email);
  if u is null then raise exception 'no user'; end if;
  insert into public.payments(user_id, email, amount, currency, method, plan) values (u, lower(p_email), p_amount, p_currency, p_method, p_plan);
  update public.profiles set plan = p_plan,
    premium_until = greatest(now(), coalesce(premium_until, now())) + make_interval(days => p_days) where id = u;
  update public.pay_requests set status = 'done' where user_id = u and status = 'pending';
end $$;
grant execute on function public.admin_add_payment(text, numeric, text, text, int, text) to authenticated;
