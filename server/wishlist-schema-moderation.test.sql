begin;
do $$
declare creator text:='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
 buyer text:='0x'||repeat('a',40);
 t bigint:=floor(extract(epoch from clock_timestamp())*1000);
 k text:='["pending island","country"]';
 r jsonb;
begin
 perform public.islands_wishlist_write('request',buyer,repeat('1',32),t,k,'Pending Island','Country');
 r:=public.islands_wishlist_moderate('list',creator,repeat('2',32),t,'');
 if jsonb_array_length(r)<>1 or r->0->>'key'<>k then raise exception 'Pending list missing';end if;
 begin
  perform public.islands_wishlist_moderate('approve',buyer,repeat('3',32),t,k);
  raise exception 'Unauthorized moderation accepted' using errcode='P0002';
 exception when raise_exception then null;end;
 if exists(select 1 from public.islands_wishlist_list()) then raise exception 'Unauthorized moderation changed state';end if;
 perform public.islands_wishlist_moderate('approve',creator,repeat('4',32),t,k);
 if (select count(*) from public.islands_wishlist_list())<>1 then raise exception 'Approved wish missing';end if;
 begin
  perform public.islands_wishlist_moderate('list',creator,repeat('4',32),t,'');
  raise exception 'Replay accepted' using errcode='P0002';
 exception when unique_violation then null;end;
 perform public.islands_wishlist_write('request',buyer,repeat('5',32),t,'another','Another Island','Country');
 perform public.islands_wishlist_moderate('reject',creator,repeat('6',32),t,'another');
 if exists(select 1 from public.islands_wishes where key='another') then raise exception 'Rejected wish remains';end if;
 if has_function_privilege('anon','public.islands_wishlist_moderate(text,text,text,bigint,text)','execute') or has_function_privilege('authenticated','public.islands_wishlist_moderate(text,text,text,bigint,text)','execute') then raise exception 'Unexpected moderation privilege';end if;
end $$;
rollback;
