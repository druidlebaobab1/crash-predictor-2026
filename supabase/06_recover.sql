-- Relance automatique des paiements commencés mais pas terminés (mail 1 fois, notification 3 fois max)
create table if not exists public.recover_log(user_id uuid primary key, mail_at timestamptz, push_n int not null default 0, push_last timestamptz);
alter table public.recover_log enable row level security;
create or replace function public.recover_list()
returns table(user_id uuid, t0 timestamptz, email text, pseudo text, lang text, country text, mail_at timestamptz, push_n int, push_last timestamptz)
language sql security definer set search_path=public stable as $$
  with o as (select m.user_id, min(m.created_at) t0 from mk_orders m
             where m.created_at > now() - interval '30 hours' and m.status <> 'completed' and m.user_id is not null group by 1)
  select o.user_id, o.t0, p.email, p.pseudo, p.lang, p.country, r.mail_at, coalesce(r.push_n,0), r.push_last
  from o join profiles p on p.id = o.user_id left join recover_log r on r.user_id = o.user_id
  where (p.premium_until is null or p.premium_until <= now())
    and not exists (select 1 from payments y where y.user_id = o.user_id and y.status = 'paid' and y.created_at >= o.t0 - interval '1 hour')
    and not exists (select 1 from mk_orders c where c.user_id = o.user_id and c.status = 'completed' and c.created_at >= o.t0 - interval '1 hour')
$$;
revoke all on function public.recover_list() from public, anon, authenticated;
