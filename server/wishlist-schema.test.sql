-- Run against an ephemeral database, not production.
begin;
do $$
declare now_ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
  wallet_a text:='0x'||repeat('a',40);
  wallet_b text:='0x'||repeat('b',40);
  k text:='["example island","example country"]';
  result text;
begin
 result:=public.islands_wishlist_write('request',wallet_a,repeat('1',32),now_ms,k,'Example Island','Example Country');
 if result<>'pending_review' then raise exception 'Moderation gate failed'; end if;
 if exists(select 1 from public.islands_wishlist_list()) then raise exception 'Pending request leaked'; end if;
 update public.islands_wishes set approved=true,artwork_id='000001' where key=k;
 result:=public.islands_wishlist_write('vote',wallet_a,repeat('2',32),now_ms,k,'Example Island','Example Country');
 if (select votes from public.islands_wishlist_list())<>1 then raise exception 'Duplicate vote counted'; end if;
 result:=public.islands_wishlist_write('vote',wallet_b,repeat('3',32),now_ms,k,'Example Island','Example Country');
 if (select votes from public.islands_wishlist_list())<>2 then raise exception 'Second wallet missing'; end if;
 begin
  perform public.islands_wishlist_write('withdraw',wallet_b,repeat('3',32),now_ms,k,'Example Island','Example Country');
  raise exception 'Replay accepted' using errcode='P0002';
 exception when unique_violation then null; end;
 result:=public.islands_wishlist_write('withdraw',wallet_b,repeat('4',32),now_ms,k,'Example Island','Example Country');
 if (select votes from public.islands_wishlist_list())<>1 then raise exception 'Withdrawal failed'; end if;
 result:=public.islands_wishlist_write('withdraw',wallet_a,repeat('5',32),now_ms,k,'Example Island','Example Country');
 if (select count(*) from public.islands_wishlist_list())<>1 or (select votes from public.islands_wishlist_list()) is distinct from 0::bigint then raise exception 'Approved zero-vote wish must remain visible'; end if;
 result:=public.islands_wishlist_write('vote',wallet_b,repeat('6',32),now_ms,k,'Example Island','Example Country');
 if result<>'recorded' or (select votes from public.islands_wishlist_list()) is distinct from 1::bigint then raise exception 'Re-vote after zero failed'; end if;
 if has_function_privilege('anon','public.islands_wishlist_write(text,text,text,bigint,text,text,text)','execute') then raise exception 'Public write granted'; end if;
end $$;
rollback;
