-- Conseils : le foot pour tous les abonnés, tous les autres sports (basket, hockey, handball, volley, rugby) pour l'Élite seulement
create or replace function public.foot_tips(p_from date, p_to date)
 returns table(id bigint, tip jsonb) language sql stable security definer set search_path to 'public' as $function$
  select m.id, case
    when m.result is not null or m.kickoff < now() then m.tip
    when exists(select 1 from admins a where a.id = auth.uid()) then m.tip
    when exists(select 1 from profiles p where p.id = auth.uid() and p.premium_until > now()
                and (coalesce(m.sport,'foot') = 'foot' or p.plan = 'elite')) then m.tip
    else null end
  from foot_matches m where m.day between p_from and p_to;
$function$;
