create or replace function public.admin_price_get() returns json language sql stable security definer set search_path=public as $$
  select case when is_admin() then (select row_to_json(c) from price_cfg c where id=1) end $$;
create or replace function public.admin_price_set(p_e numeric, p_l numeric, p_ne numeric, p_nl numeric, p_until timestamptz)
 returns json language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if p_e is null or p_l is null or p_e < 1 or p_l < 1 then raise exception 'prix invalide'; end if;
  update price_cfg set cur_e=p_e, cur_l=p_l, next_e=p_ne, next_l=p_nl, until=p_until where id=1;
  return price_now();
end $$;
grant execute on function public.admin_price_get() to authenticated;
grant execute on function public.admin_price_set(numeric,numeric,numeric,numeric,timestamptz) to authenticated;
