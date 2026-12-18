-- Plus de hausse automatique : à la fin du compte à rebours, le prix actuel reste ; seul l'admin change les prix.
create or replace function public.price_now() returns json language sql stable security definer set search_path=public as $$
  select case when c.until is not null and now() < c.until and c.next_e is not null
    then json_build_object('e',c.cur_e,'l',c.cur_l,'ne',c.next_e,'nl',c.next_l,'until',c.until)
    else json_build_object('e',c.cur_e,'l',c.cur_l) end
  from price_cfg c where c.id=1 $$;
update public.price_cfg set until='2026-12-21 11:00:00+00' where id=1;
