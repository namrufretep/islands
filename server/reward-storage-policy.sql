-- Dedicated ISLANDS Supabase project. Create the bucket in Storage first.
begin;
do $$
begin
 if not exists(select 1 from storage.buckets where id='reward-evidence' and public=true and file_size_limit in (3000000,3145728) and allowed_mime_types=array['application/json']::text[]) then
  raise exception 'Create public reward-evidence bucket: 3 MB or 3 MiB, application/json only';
 end if;
 if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='storage' and c.relname='objects' and c.relrowsecurity) then raise exception 'Storage RLS must be enabled';end if;
end $$;
drop policy if exists islands_reward_evidence_no_client_access on storage.objects;
create policy islands_reward_evidence_no_client_access on storage.objects as restrictive for all to anon,authenticated using(bucket_id<>'reward-evidence') with check(bucket_id<>'reward-evidence');
commit;
