-- Optional Google Maps references for new island requests. No existing data is changed.
begin;
alter table public.islands_wishes add column if not exists map_url text;
create or replace function public.islands_wishlist_request_with_map(
 p_hash text,p_domain text,p_wallet text,p_action text,p_nonce text,p_issued_at bigint,
 p_key text,p_name text,p_country text,p_map_url text)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare result text;
begin
 if p_action is distinct from 'request' or p_map_url is null or length(p_map_url)>1024 then
  raise exception 'Invalid map request';
 end if;
 result:=public.islands_wishlist_session_write(p_hash,p_domain,p_wallet,p_action,p_nonce,p_issued_at,p_key,p_name,p_country);
 if result='pending_review' then
  update public.islands_wishes set map_url=p_map_url
   where key=p_key and not approved and map_url is null;
 end if;
 return result;
end $$;
revoke all on function public.islands_wishlist_request_with_map(text,text,text,text,text,bigint,text,text,text,text) from public,anon,authenticated;
grant execute on function public.islands_wishlist_request_with_map(text,text,text,text,text,bigint,text,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
