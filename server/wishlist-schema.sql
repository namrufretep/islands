-- Apply only to a dedicated Supabase/Postgres project. Keep the service key server-side.
begin;
create table if not exists public.islands_wishes (
  key text primary key, name text not null, country text not null,
  approved boolean not null default false, artwork_id text unique,
  created_at timestamptz not null default now(),
  check (char_length(name) between 1 and 100 and char_length(country) between 1 and 100),
  check (artwork_id is null or artwork_id ~ '^[0-9]{6}$')
);
create table if not exists public.islands_wish_votes (
  wish_key text references public.islands_wishes(key) on delete cascade,
  wallet text not null check(wallet ~ '^0x[0-9a-f]{40}$'),
  primary key(wish_key,wallet)
);
create table if not exists public.islands_wish_actions (
  wallet text not null, nonce text not null, created_at timestamptz not null default now(),
  primary key(wallet,nonce)
);
create index if not exists islands_wish_actions_wallet_time on public.islands_wish_actions(wallet,created_at);
alter table public.islands_wishes enable row level security;
alter table public.islands_wish_votes enable row level security;
alter table public.islands_wish_actions enable row level security;
revoke all on public.islands_wishes,public.islands_wish_votes,public.islands_wish_actions from public,anon,authenticated;
grant select,insert,update,delete on public.islands_wishes,public.islands_wish_votes,public.islands_wish_actions to service_role;
create or replace function public.islands_wishlist_list()
returns table(name text,country text,artwork_id text,votes bigint)
language sql stable security invoker set search_path=public,pg_temp as $$
 select w.name,w.country,w.artwork_id,count(v.wallet) as votes
 from public.islands_wishes w left join public.islands_wish_votes v on v.wish_key=w.key
 where w.approved group by w.key,w.name,w.country,w.artwork_id
 order by votes desc,w.name,w.country limit 250
$$;
create or replace function public.islands_wishlist_write(p_action text,p_wallet text,p_nonce text,p_issued_at bigint,p_key text,p_name text,p_country text)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare is_approved boolean;
begin
 if p_action not in ('request','vote','withdraw') or p_wallet !~ '^0x[0-9a-f]{40}$' or p_nonce !~ '^[0-9a-f]{32}$'
 or p_issued_at < extract(epoch from clock_timestamp())*1000-300000
 or p_issued_at > extract(epoch from clock_timestamp())*1000+30000
 or char_length(p_key)>500 then raise exception 'Invalid request'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_wallet,0));
 if (select count(*) from public.islands_wish_actions where wallet=p_wallet and created_at>now()-interval '1 day')>=20 then raise exception 'Rate limited'; end if;
 insert into public.islands_wish_actions(wallet,nonce) values(p_wallet,p_nonce);
 if p_action='request' then
  insert into public.islands_wishes(key,name,country) values(p_key,p_name,p_country) on conflict(key) do nothing;
 elsif p_action='vote' then
  if not exists(select 1 from public.islands_wishes where key=p_key and approved) then raise exception 'Unknown wish'; end if;
 end if;
 if p_action='withdraw' then
  delete from public.islands_wish_votes where wish_key=p_key and wallet=p_wallet;
  return 'withdrawn';
 end if;
 insert into public.islands_wish_votes(wish_key,wallet) values(p_key,p_wallet) on conflict do nothing;
 select approved into is_approved from public.islands_wishes where key=p_key;
 return case when is_approved then 'recorded' else 'pending_review' end;
end $$;
revoke all on function public.islands_wishlist_list() from public,anon,authenticated;
revoke all on function public.islands_wishlist_write(text,text,text,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.islands_wishlist_list() to service_role;
grant execute on function public.islands_wishlist_write(text,text,text,bigint,text,text,text) to service_role;
commit;
