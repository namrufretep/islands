-- Apply after wishlist-schema.sql. All operations are server-only.
begin;
create or replace function public.islands_wishlist_moderate(p_action text,p_wallet text,p_nonce text,p_issued_at bigint,p_key text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare affected integer; result jsonb;
begin
 if p_wallet is distinct from '0xfc5708cb64604dcf6f62de5d63a051ed577e10c1'
 or p_action is null or p_action not in ('list','approve','reject')
 or p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$'
 or p_issued_at is null or p_issued_at < extract(epoch from clock_timestamp())*1000-300000
 or p_issued_at > extract(epoch from clock_timestamp())*1000+30000
 or p_key is null or char_length(p_key)>500
 or (p_action='list' and p_key<>'') or (p_action<>'list' and p_key='') then
  raise exception 'Invalid moderation request';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('islands:moderation:'||p_wallet,0));
 insert into public.islands_wish_actions(wallet,nonce) values(p_wallet,p_nonce);
 if p_action='approve' then
  update public.islands_wishes set approved=true where key=p_key and not approved;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'No pending wish'; end if;
 elsif p_action='reject' then
  delete from public.islands_wishes where key=p_key and not approved;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'No pending wish'; end if;
 end if;
 select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into result from (
  select w.key,w.name,w.country,count(v.wallet) as votes
  from public.islands_wishes w left join public.islands_wish_votes v on v.wish_key=w.key
  where not w.approved group by w.key,w.name,w.country,w.created_at
  order by w.created_at,w.key limit 250
 ) q;
 return result;
end $$;
revoke all on function public.islands_wishlist_moderate(text,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.islands_wishlist_moderate(text,text,text,bigint,text) to service_role;
commit;
