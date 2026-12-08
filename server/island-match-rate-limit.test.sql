begin;
do $$
begin
 if has_table_privilege('anon','public.islands_match_recent','SELECT,INSERT,DELETE') or has_table_privilege('authenticated','public.islands_match_recent','SELECT,INSERT,DELETE') then raise exception 'Client table access'; end if;
 if has_function_privilege('anon','public.islands_match_take_slot(text)','EXECUTE') or has_function_privilege('authenticated','public.islands_match_take_slot(text)','EXECUTE') then raise exception 'Client RPC access'; end if;
 if not has_function_privilege('service_role','public.islands_match_take_slot(text)','EXECUTE') then raise exception 'Missing server RPC'; end if;
end $$;
set local role service_role;
do $$
begin
 if not public.islands_match_take_slot(repeat('a',64)) then raise exception 'First request denied'; end if;
 if public.islands_match_take_slot(repeat('a',64)) then raise exception 'Repeated request accepted'; end if;
 for i in 1..29 loop
  if not public.islands_match_take_slot(lpad(to_hex(i),64,'0')) then raise exception 'Early global cap'; end if;
 end loop;
 if public.islands_match_take_slot(repeat('b',64)) then raise exception 'Global cap bypassed'; end if;
end $$;
reset role;
update public.islands_match_recent set requested_at=clock_timestamp()-interval '61 seconds';
set local role service_role;
do $$ begin
 if not public.islands_match_take_slot(repeat('a',64)) then raise exception 'Expired window not released'; end if;
 if (select count(*) from public.islands_match_recent)<>1 then raise exception 'Expired hashes not removed'; end if;
end $$;
rollback;
