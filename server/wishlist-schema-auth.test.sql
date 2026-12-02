begin;
do $$
declare w text:='0x'||repeat('a',40); h text:=repeat('1',64); s text:=repeat('2',64);
 d text:='preview.example.com'; a jsonb; result text; ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 a:=public.islands_wishlist_auth_op('challenge',h,d,w,repeat('a',32));
 if a->>'wallet' is distinct from w then raise exception 'Challenge wrong wallet'; end if;
 if public.islands_wishlist_auth_op('challenge_read',h,'other.example.com') is not null then raise exception 'Cross-domain challenge'; end if;
 a:=public.islands_wishlist_auth_op('exchange',h,d,null,null,s);
 if a->>'wallet' is distinct from w then raise exception 'Exchange failed'; end if;
 if public.islands_wishlist_auth_op('exchange',h,d,null,null,repeat('3',64)) is not null then raise exception 'Challenge replay'; end if;
 result:=public.islands_wishlist_session_write(s,d,w,'request',repeat('b',32),ms,'["test","country"]','Test','Country');
 if result is distinct from 'pending_review' then raise exception 'Session write failed'; end if;
 if public.islands_wishlist_session_write(s,d,'0x'||repeat('b',40),'request',repeat('c',32),ms,'["test","country"]','Test','Country') is distinct from 'unauthorized' then raise exception 'Wrong wallet accepted'; end if;
 if public.islands_wishlist_session_write(s,'other.example.com',w,'request',repeat('c',32),ms,'["test","country"]','Test','Country') is distinct from 'unauthorized' then raise exception 'Wrong domain accepted'; end if;
 update public.islands_wishlist_auth set expires_at=now()-interval '1 second' where token_hash=s;
 if public.islands_wishlist_auth_op('session',s,d) is not null then raise exception 'Expired session accepted'; end if;
 if has_function_privilege('anon','public.islands_wishlist_auth_op(text,text,text,text,text,text)','execute') or has_function_privilege('authenticated','public.islands_wishlist_session_write(text,text,text,text,text,bigint,text,text,text)','execute') then raise exception 'Client auth privileges'; end if;
end $$;
rollback;
