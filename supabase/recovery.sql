begin;
create table lockin.resets (
  account uuid primary key references auth.users(id) on delete cascade,
  digest text not null unique,
  issued timestamptz not null default now()
);
revoke all on lockin.resets from public, anon, authenticated;

-- Only the Edge Function can request or consume a challenge.
create function public.lockin_issue_reset(login_id text, proof text, ip_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  subject uuid;
  n int;
  b bigint:=floor(extract(epoch from now())/600);
begin
  delete from lockin.resets where issued <= now() - interval '15 minutes';
  delete from lockin.signup_counts where bucket<b-1;
  insert into lockin.signup_counts values (b,'recover-ip:'||ip_hash,1)
    on conflict(bucket,source_hash) do update set hits=lockin.signup_counts.hits+1 returning hits into n;
  if n>12 then return false; end if;
  insert into lockin.signup_counts values (b,'recover-id:'||login_id,1)
    on conflict(bucket,source_hash) do update set hits=lockin.signup_counts.hits+1 returning hits into n;
  if n>3 then return false; end if;
  select id into subject from auth.users where email=login_id||'@accounts.invalid'
    and raw_app_meta_data->>'lockin_account'='true' and deleted_at is null;
  if subject is null then return false; end if;
  insert into lockin.resets as old(account,digest) values(subject, proof)
    on conflict(account) do update set digest=excluded.digest,issued=now()
    where old.issued<now()-interval '60 seconds';
  return found;
end $$;

create function public.lockin_consume_reset(proof text)
returns uuid language sql security definer set search_path='' as $$
  delete from lockin.resets where digest=proof and issued>now()-interval '15 minutes'
  returning account;
$$;
revoke all on function public.lockin_issue_reset(text,text,text), public.lockin_consume_reset(text)
 from public, anon, authenticated;
grant execute on function public.lockin_issue_reset(text,text,text), public.lockin_consume_reset(text)
 to service_role;
commit;
