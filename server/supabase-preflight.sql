-- Read-only preflight, execute after applying both schemas.
begin read only;
do $$
declare t text; r text;
begin
 foreach t in array array['islands_wishes','islands_wish_votes','islands_wish_actions'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then raise exception 'Missing RLS table %',t;end if;
  foreach r in array array['anon','authenticated'] loop
   if has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'Unexpected client privilege on % for %',t,r;end if;
  end loop;
 end loop;
 foreach r in array array['anon','authenticated'] loop
  if has_function_privilege(r,'public.islands_wishlist_list()','execute') or has_function_privilege(r,'public.islands_wishlist_write(text,text,text,bigint,text,text,text)','execute') then raise exception 'Unexpected client RPC privilege for %',r;end if;
 end loop;
 if not has_function_privilege('service_role','public.islands_wishlist_list()','execute') or not has_function_privilege('service_role','public.islands_wishlist_write(text,text,text,bigint,text,text,text)','execute') then raise exception 'Missing server RPC privilege';end if;
 if not exists(select 1 from storage.buckets where id='reward-evidence' and public=true and file_size_limit in (3000000,3145728) and allowed_mime_types=array['application/json']::text[]) then raise exception 'Wrong reward bucket configuration';end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='islands_reward_evidence_no_client_access' and permissive='RESTRICTIVE' and cmd='ALL') then raise exception 'Missing restrictive storage policy';end if;
end $$;
select 'Configuration preflight passed; live API permission tests still required' as result;
rollback;
