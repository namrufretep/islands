-- Preserve approved wishes even after the last vote is withdrawn. No data changes.
begin;
create or replace function public.islands_wishlist_list()
returns table(name text,country text,artwork_id text,votes bigint)
language sql stable security invoker set search_path=public,pg_temp as $$
 select w.name,w.country,w.artwork_id,count(v.wallet) as votes
 from public.islands_wishes w left join public.islands_wish_votes v on v.wish_key=w.key
 where w.approved group by w.key,w.name,w.country,w.artwork_id
 order by votes desc,w.name,w.country limit 250
$$;
revoke all on function public.islands_wishlist_list() from public,anon,authenticated;
grant execute on function public.islands_wishlist_list() to service_role;
commit;
