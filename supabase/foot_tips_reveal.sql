-- Les visiteurs ne voient un conseil que s'il est déjà gagné :
-- match terminé et validé, ou pendant le match quand le pari est déjà acquis (plus de X buts atteint, les deux équipes ont marqué).
create or replace function public.foot_tips(p_from date, p_to date)
 returns table(id bigint, tip jsonb) language sql stable security definer set search_path to 'public' as $function$
  select m.id, case
    when exists(select 1 from admins a where a.id = auth.uid()) then m.tip
    when exists(select 1 from profiles p where p.id = auth.uid() and p.premium_until > now()
                and (coalesce(m.sport,'foot') = 'foot' or p.plan = 'elite')) then m.tip
    when m.result = 'w' then m.tip
    when m.result is null and m.kickoff < now() and coalesce(m.sport,'foot') = 'foot' and m.gh is not null and (
         (m.tip->>'code' = 'O15' and m.gh + m.ga >= 2) or
         (m.tip->>'code' = 'O25' and m.gh + m.ga >= 3) or
         (m.tip->>'code' = 'O35' and m.gh + m.ga >= 4) or
         (m.tip->>'code' = 'BTTS' and m.gh > 0 and m.ga > 0)) then m.tip
    else null end
  from foot_matches m where m.day between p_from and p_to;
$function$;
