create or replace function public.msg_unread() returns int language sql security definer set search_path=public as $$
  select count(*)::int from messages where user_id = auth.uid() and from_admin and not coalesce(read,false) $$;
create or replace function public.msg_seen() returns void language sql security definer set search_path=public as $$
  update messages set read = true where user_id = auth.uid() and from_admin and not coalesce(read,false) $$;
revoke all on function public.msg_unread(), public.msg_seen() from public, anon;
grant execute on function public.msg_unread(), public.msg_seen() to authenticated;
