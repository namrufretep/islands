-- Read-only preflight: run after all three wishlist migrations and storage policy.
begin read only;
do $$
declare t text; r text; f text; p text;
begin
 foreach t in array array['islands_wishes','islands_wish_votes','islands_wish_actions','islands_wishlist_auth'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then raise exception 'Missing RLS table %',t;end if;
  foreach r in array array['anon','authenticated'] loop
   if has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'Unexpected client privilege on % for %',t,r;end if;
   if has_any_column_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,REFERENCES') then raise exception 'Unexpected client column privilege on % for %',t,r;end if;
  end loop;
  foreach p in array array['SELECT','INSERT','UPDATE','DELETE'] loop
   if not has_table_privilege('service_role','public.'||t,p) then raise exception 'Missing server % privilege on %',p,t;end if;
  end loop;
 end loop;
 foreach f in array array[
  'public.islands_wishlist_list()',
  'public.islands_wishlist_write(text,text,text,bigint,text,text,text)',
  'public.islands_wishlist_moderate(text,text,text,bigint,text)',
  'public.islands_wishlist_auth_op(text,text,text,text,text,text)',
  'public.islands_wishlist_session_write(text,text,text,text,text,bigint,text,text,text)'
 ] loop
  if to_regprocedure(f) is null then raise exception 'Missing RPC %',f;end if;
  if exists(select 1 from pg_proc where oid=to_regprocedure(f) and prosecdef) then raise exception 'Unexpected security definer RPC %',f;end if;
  foreach r in array array['anon','authenticated'] loop
   if has_function_privilege(r,f,'execute') then raise exception 'Unexpected client RPC privilege for % on %',r,f;end if;
  end loop;
  if not has_function_privilege('service_role',f,'execute') then raise exception 'Missing server RPC privilege on %',f;end if;
 end loop;
 if not exists(select 1 from storage.buckets where id='reward-evidence' and public=true and file_size_limit in (3000000,3145728) and allowed_mime_types=array['application/json']::text[]) then raise exception 'Wrong reward bucket configuration';end if;
 if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='storage' and c.relname='objects' and c.relrowsecurity) then raise exception 'Storage RLS must be enabled';end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='islands_reward_evidence_no_client_access' and permissive='RESTRICTIVE' and cmd='ALL'
  and roles @> array['anon','authenticated']::name[]
  and regexp_replace(qual,'[[:space:]()]','','g')='bucket_id<>''reward-evidence''::text'
  and regexp_replace(with_check,'[[:space:]()]','','g')='bucket_id<>''reward-evidence''::text'
 ) then raise exception 'Wrong restrictive storage policy';end if;
end $$;
select 'Configuration preflight passed; live API permission tests still required' as result;
rollback;
