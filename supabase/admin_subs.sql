create or replace function public.admin_subs() returns json language plpgsql security definer set search_path to public stable as $$
declare r json;
begin
 if not public.is_admin() then raise exception 'not admin'; end if;
 with p as (select id,email,pseudo,country,plan,premium_until,created_at,last_seen from profiles),
 pay as (select user_id,email,plan,amount,created_at,row_number() over (partition by user_id order by created_at) n from payments where status='paid'),
 cnt as (select user_id,count(*) c,sum(amount) tot,min(created_at) f,max(created_at) l from pay group by user_id),
 up as (select e.user_id,min(e.created_at) at from pay e where e.plan='elite' and exists(select 1 from pay x where x.user_id=e.user_id and x.plan='essentiel' and x.created_at<e.created_at) group by e.user_id),
 ab as (select distinct on (o.user_id) o.user_id,o.plan,o.amount_usd,o.status,o.created_at from mk_orders o where o.status in ('abandoned','payment_failed','waiting_payment') and o.created_at>now()-interval '30 days' and not exists(select 1 from pay where pay.user_id=o.user_id and pay.created_at>o.created_at) order by o.user_id,o.created_at desc)
 select json_build_object(
  'k',json_build_object(
    'inscrits',(select count(*) from p),
    'actifs',(select count(*) from p where premium_until>now()),
    'ess',(select count(*) from p where premium_until>now() and coalesce(plan,'essentiel')<>'elite'),
    'eli',(select count(*) from p where premium_until>now() and plan='elite'),
    'payeurs',(select count(*) from cnt),
    'renouv',(select count(*) from cnt where c>=2),
    'upg',(select count(*) from up),
    'rev_m',(select coalesce(sum(amount),0) from pay where created_at>=date_trunc('month',now())),
    'rev_pm',(select coalesce(sum(amount),0) from pay where created_at>=date_trunc('month',now())-interval '1 month' and created_at<date_trunc('month',now())),
    'rev_t',(select coalesce(sum(amount),0) from pay),
    'exp7',(select count(*) from p where premium_until>now() and premium_until<now()+interval '7 days'),
    'expd',(select count(*) from p where premium_until<=now() and premium_until>now()-interval '30 days'),
    'ab',(select count(*) from ab),
    'ord_ok',(select count(*) from mk_orders where status='completed'),
    'ord_all',(select count(*) from mk_orders)),
  'soon',(select coalesce(json_agg(x order by x.until),'[]') from (select p.id,p.pseudo,p.email,p.country,coalesce(p.plan,'essentiel') plan,p.premium_until until,coalesce(c.c,0) n from p left join cnt c on c.user_id=p.id where p.premium_until>now() and p.premium_until<now()+interval '7 days') x),
  'expired',(select coalesce(json_agg(x order by x.until desc),'[]') from (select p.id,p.pseudo,p.email,p.country,coalesce(p.plan,'essentiel') plan,p.premium_until until,p.last_seen,coalesce(c.c,0) n from p left join cnt c on c.user_id=p.id where p.premium_until<=now() and p.premium_until>now()-interval '30 days') x),
  'renew',(select coalesce(json_agg(x order by x.l desc),'[]') from (select p.id,p.pseudo,p.email,p.country,coalesce(p.plan,'essentiel') plan,c.c n,c.tot,c.f,c.l,p.premium_until until from cnt c join p on p.id=c.user_id where c.c>=2) x),
  'upgr',(select coalesce(json_agg(x order by x.at desc),'[]') from (select p.id,p.pseudo,p.email,p.country,u.at,p.premium_until until from up u join p on p.id=u.user_id) x),
  'aband',(select coalesce(json_agg(x order by x.created_at desc),'[]') from (select p.id,p.pseudo,p.email,p.country,a.plan,a.amount_usd,a.status,a.created_at from ab a join p on p.id=a.user_id) x),
  'active',(select coalesce(json_agg(x order by x.until),'[]') from (select p.id,p.pseudo,p.email,p.country,coalesce(p.plan,'essentiel') plan,p.premium_until until,coalesce(c.c,0) n,coalesce(c.tot,0) tot from p left join cnt c on c.user_id=p.id where p.premium_until>now()) x)
 ) into r;
 return r;
end $$;
revoke all on function public.admin_subs() from public, anon;
grant execute on function public.admin_subs() to authenticated;
