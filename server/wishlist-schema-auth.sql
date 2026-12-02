-- Apply after the existing wishlist migrations. No public client privileges.
begin;
create table if not exists public.islands_wishlist_auth (
 token_hash text primary key check(token_hash ~ '^[0-9a-f]{64}$'),
 kind text not null check(kind in ('challenge','session')),
 wallet text not null check(wallet ~ '^0x[0-9a-f]{40}$'),
 domain text not null check(char_length(domain) between 1 and 253),
 nonce text not null check(nonce ~ '^[0-9a-f]{32}$'),
 issued_ms bigint not null,
 expires_at timestamptz not null
);
create index if not exists islands_wishlist_auth_expiry on public.islands_wishlist_auth(expires_at);
alter table public.islands_wishlist_auth enable row level security;
revoke all on public.islands_wishlist_auth from public,anon,authenticated;
grant select,insert,update,delete on public.islands_wishlist_auth to service_role;
create or replace function public.islands_wishlist_auth_op(
 p_op text,p_hash text,p_domain text,p_wallet text default null,
 p_nonce text default null,p_new_hash text default null)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare a public.islands_wishlist_auth%rowtype;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_domain is null
 or char_length(p_domain) not between 1 and 253 then raise exception 'Invalid auth request'; end if;
 if p_op='challenge' then
  delete from public.islands_wishlist_auth where expires_at<=clock_timestamp();
  insert into public.islands_wishlist_auth(token_hash,kind,wallet,domain,nonce,issued_ms,expires_at)
  values(p_hash,'challenge',p_wallet,p_domain,p_nonce,
  floor(extract(epoch from clock_timestamp())*1000)::bigint,clock_timestamp()+interval '5 minutes')
  returning * into a;
 elsif p_op='exchange' then
  delete from public.islands_wishlist_auth where token_hash=p_hash and domain=p_domain
   and kind='challenge' and expires_at>clock_timestamp() returning * into a;
  if not found then return null; end if;
  insert into public.islands_wishlist_auth(token_hash,kind,wallet,domain,nonce,issued_ms,expires_at)
   values(p_new_hash,'session',a.wallet,a.domain,a.nonce,a.issued_ms,
    to_timestamp(a.issued_ms/1000.0)+interval '30 minutes') returning * into a;
 elsif p_op='challenge_read' or p_op='session' then
  select * into a from public.islands_wishlist_auth where token_hash=p_hash and domain=p_domain
   and kind=case when p_op='session' then 'session' else 'challenge' end
   and expires_at>clock_timestamp();
  if not found then return null; end if;
 elsif p_op='logout' then
  delete from public.islands_wishlist_auth where token_hash=p_hash and domain=p_domain;
  return null;
 else raise exception 'Invalid auth operation'; end if;
 return jsonb_build_object('wallet',a.wallet,'nonce',a.nonce,'issued_ms',a.issued_ms);
end $$;
create or replace function public.islands_wishlist_session_write(
 p_hash text,p_domain text,p_wallet text,p_action text,p_nonce text,p_issued_at bigint,
 p_key text,p_name text,p_country text)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare w text;
begin
 select wallet into w from public.islands_wishlist_auth where token_hash=p_hash
  and domain=p_domain and kind='session' and expires_at>clock_timestamp() for share;
 if not found or w is distinct from p_wallet then return 'unauthorized'; end if;
 return public.islands_wishlist_write(p_action,w,p_nonce,p_issued_at,p_key,p_name,p_country);
end $$;
revoke all on function public.islands_wishlist_auth_op(text,text,text,text,text,text),
 public.islands_wishlist_session_write(text,text,text,text,text,bigint,text,text,text)
 from public,anon,authenticated;
grant execute on function public.islands_wishlist_auth_op(text,text,text,text,text,text),
 public.islands_wishlist_session_write(text,text,text,text,text,bigint,text,text,text) to service_role;
commit;
