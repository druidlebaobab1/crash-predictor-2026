-- Derniers vrais paiements (pseudo masqué) pour le bandeau de l'accueil
create or replace function public.recent_unlocks()
returns table(n text, c text, t timestamptz)
language sql security definer set search_path=public stable as $$
  select case when coalesce(trim(pr.pseudo),'')='' then '' else left(trim(pr.pseudo),3)||'***' end,
         coalesce(pr.country,''), p.created_at
  from payments p join profiles pr on pr.id=p.user_id
  where p.status='paid' order by p.created_at desc limit 200
$$;
revoke all on function public.recent_unlocks() from public;
grant execute on function public.recent_unlocks() to anon, authenticated;
