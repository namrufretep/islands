-- Apply once to the dedicated ISLANDS Supabase project. No profile text or images stored.
begin;
create table if not exists public.islands_match_recent (
  subject_hash text primary key check(subject_hash ~ '^[0-9a-f]{64}$'),
  requested_at timestamptz not null
);
alter table public.islands_match_recent enable row level security;
revoke all on public.islands_match_recent from public,anon,authenticated;
grant select,insert,delete on public.islands_match_recent to service_role;
create or replace function public.islands_match_take_slot(p_subject_hash text)
returns boolean language plpgsql volatile security invoker set search_path=public,pg_temp as $$
declare t timestamptz;
begin
 if p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid match subject'; end if;
 -- Serialize across serverless instances. Never hold this lock during the upstream fetch.
 perform pg_advisory_xact_lock(198317540,2901);
 t:=clock_timestamp();
 delete from public.islands_match_recent where requested_at<=t-interval '60 seconds';
 if exists(select 1 from public.islands_match_recent where subject_hash=p_subject_hash)
    or (select count(*) from public.islands_match_recent)>=30 then return false; end if;
 insert into public.islands_match_recent(subject_hash,requested_at) values(p_subject_hash,t);
 return true;
end $$;
revoke all on function public.islands_match_take_slot(text) from public,anon,authenticated;
grant execute on function public.islands_match_take_slot(text) to service_role;
commit;
