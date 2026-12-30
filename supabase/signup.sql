create table lockin.signup_counts (
 bucket bigint not null,
 source_hash text not null,
 hits int not null,
 primary key(bucket,source_hash)
);
revoke all on lockin.signup_counts from public,anon,authenticated;
create function public.lockin_signup_allowed(source text) returns boolean
 language plpgsql security definer set search_path=lockin,pg_temp as $$
declare
 b bigint:=floor(extract(epoch from now())/600);
 attempts int;
begin
 delete from signup_counts where bucket<b-1;
 insert into signup_counts values(b,md5(b::text||source),1)
 on conflict(bucket,source_hash) do update set hits=signup_counts.hits+1 returning hits into attempts;
 return attempts<=12;
end $$;
revoke all on function public.lockin_signup_allowed(text) from public,anon,authenticated;
grant execute on function public.lockin_signup_allowed(text) to service_role;
