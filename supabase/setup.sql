-- Apply once in a new Supabase project. Only the RPC and change signals are exposed.
begin;
create schema lockin;
revoke all on schema lockin from public, anon, authenticated;
create table lockin.students(
 id int generated always as identity primary key,
 account uuid unique not null, name text not null,
 bucket bigint default 0, actions int default 0, joins int default 0
);
create function lockin.invite() returns text language sql volatile
set search_path='' as $$
 select upper(left(replace(gen_random_uuid()::text,'-',''),8))
$$;
create table lockin.rooms(
 id int generated always as identity primary key, owner int references lockin.students,
 title text not null, code text unique default lockin.invite(), version bigint default 1,
 goal text default '', until bigint default 0, mode text default 'Focus'
);
create table lockin.members(
 room int references lockin.rooms on delete cascade,
 student int references lockin.students, primary key(room,student)
);
create index by_student on lockin.members(student);
create table lockin.items(
 id int generated always as identity primary key, room int references lockin.rooms on delete cascade,
 author int references lockin.students, kind text, body text, extra text, stamp bigint,
 parent int references lockin.items on delete set null,
 done boolean default false, pinned boolean default false, edited boolean default false
);
create index by_room on lockin.items(room,id);
create index by_kind on lockin.items(room,kind,id);
create table lockin.progress(
 item int references lockin.items on delete cascade,
 student int references lockin.students, primary key(item,student),
 saved boolean default false, level int default 0, due bigint default 0, vote text
);
create table public.lockin_signal(
 account uuid primary key, room int not null, revision uuid default gen_random_uuid()
);
alter table public.lockin_signal enable row level security;
revoke all on public.lockin_signal from public, anon, authenticated;
grant select on public.lockin_signal to authenticated;
create policy own_signal on public.lockin_signal for select to authenticated
 using (account=(select auth.uid()));
alter publication supabase_realtime add table public.lockin_signal;

create function public.lockin_request(d jsonb) returns jsonb
language plpgsql security definer set search_path = lockin,pg_temp as $$
declare
 uid uuid := auth.uid();
 a text := d->>'action';
 k text := d->>'kind';
 t text := btrim(coalesce(d->>'body',''));
 x text := btrim(coalesce(d->>'extra',''));
 sec bigint := floor(extract(epoch from now()));
 u students; r rooms; it items;
 target_id int; minutes int; payload jsonb;
begin
 if uid is null or ((auth.jwt()->'app_metadata'->>'provider') is distinct from 'google'
     and (auth.jwt()->'app_metadata'->>'lockin_account') is distinct from 'true') then
   return '{"error":401}';
 end if;
 if a='me' then
   insert into students(account,name)
   values(uid,left(coalesce(nullif(auth.jwt()->'user_metadata'->>'full_name',''),'Student'),80))
   on conflict(account) do update set name=excluded.name returning * into u;
   return jsonb_build_object('id',u.id,'name',u.name,'rooms',coalesce((
     select jsonb_agg(jsonb_build_object('id',z.id,'title',z.title,'host',z.owner=u.id) order by z.id desc)
     from rooms z join members m on m.room=z.id where m.student=u.id),'[]'));
 end if;
 select * into u from students where account=uid;
 if not found then return '{"error":401}'; end if;
 if a='read' then
   select z.* into r from rooms z join members m on m.room=z.id
     where m.student=u.id and z.id=(d->>'room')::int for share of z;
   if not found then return '{"error":403}'; end if;
   if r.version=(d->>'v')::bigint then return null; end if;
   select coalesce(jsonb_agg(to_jsonb(page) order by page.id desc),'[]') into payload from (
     select i.*, s.name, left(q.body,120) as quote, p.vote,
       jsonb_build_object('saved',coalesce(p.saved,false),'due',coalesce(p.due,0)) as personal,
       (select count(*) from progress where item=i.id and vote='yes') as yes,
       (select count(*) from progress where item=i.id and vote='no') as no
     from items i join students s on s.id=i.author
     left join items q on q.id=i.parent
     left join progress p on p.student=u.id and p.item=i.id
     where i.room=r.id and (k='all' or k=i.kind or (k='pins' and i.pinned) or (k='saved' and p.saved))
       and (coalesce((d->>'before')::int,0)=0 or i.id<(d->>'before')::int)
       and strpos(lower(i.body),lower(left(coalesce(d->>'q',''),100)))>0
     order by i.id desc limit 61
   ) page;
   return (to_jsonb(r)-'code') || jsonb_build_object('now',sec,
     'code',case when r.owner=u.id then r.code end,'more',jsonb_array_length(payload)>60,
     'rows',payload - 60,'members',(select jsonb_object_agg(s.id,s.name)
       from members m join students s on s.id=m.student where m.room=r.id));
 end if;

 -- Serialize writes per student and then per room. Failed invite guesses count too.
 update students set actions=case when bucket=sec/60 then actions+1 else 1 end,
   joins=(case when bucket=sec/60 then joins else 0 end)+(case when a in ('create','join') then 1 else 0 end),
   bucket=sec/60 where id=u.id returning * into u;
 if u.actions>90 or u.joins>12 then return '{"error":429}'; end if;
 if a='create' then
   t:=btrim(coalesce(d->>'title',''));
   if length(t) not between 1 and 60 then return '{"error":400}'; end if;
   insert into rooms(owner,title) values(u.id,t) returning * into r;
 elsif a='join' then
   select * into r from rooms where code=upper(btrim(d->>'code')) for update;
   if not found then return '{"error":404}'; end if;
 else
   select * into r from rooms where id=(d->>'room')::int for update;
   if not found or not exists(select from members where room=r.id and student=u.id)
     then return '{"error":403}'; end if;
 end if;
 if a in ('create','join') then
   insert into members values(r.id,u.id) on conflict do nothing;
 elsif a='leave' then
   if u.id=r.owner then return '{"error":403}'; end if;
   target_id:=u.id;
 elsif a in ('rotate','close','remove','goal','timer') then
   if u.id<>r.owner then return '{"error":403}'; end if;
   if a='goal' then
     if length(t)>180 then return '{"error":400}'; end if;
     update rooms set goal=t where id=r.id;
   elsif a='timer' then
     minutes:=coalesce((d->>'minutes')::int,-1);
     if minutes not in (0,5,25,50) then return '{"error":400}'; end if;
     update rooms set until=case when minutes=0 then 0 else sec+minutes*60 end,
        mode=case when minutes=5 then 'Break' else 'Focus' end where id=r.id;
   elsif a in ('rotate','remove') then
     if a='remove' then
       target_id:=(d->>'target')::int;
       if target_id is null or target_id=r.owner then return '{"error":400}'; end if;
     end if;
     update rooms set code=invite() where id=r.id;
   end if;
 elsif a='add' then
   if k is null or k not in ('chat','task','note','link','poll','question','card')
     or length(t) not between 1 and 4000 or length(x)>1500
     or (k='link' and x !~ '^https://[a-zA-Z0-9.-]+([/?#][^[:space:]]*)?$')
     or (k='card' and x='') then return '{"error":400}'; end if;
   if k='task' and x<>'' then x:=(x::date)::text; end if;
   if d->>'parent' is not null and not exists(select from items where room=r.id and id=(d->>'parent')::int)
     then return '{"error":400}'; end if;
   insert into items(room,author,kind,body,extra,stamp,parent)
    values(r.id,u.id,k,t,x,sec,(d->>'parent')::int);
 else
   select * into it from items where room=r.id and id=(d->>'id')::int;
   if not found then return '{"error":404}'; end if;
   if a='delete' and u.id in (it.author,r.owner) then
     delete from items where id=it.id;
   elsif a='edit' and u.id=it.author and length(t) between 1 and 4000 then
     update items set body=t,edited=true where id=it.id;
     if it.kind='poll' then update progress set vote=null where item=it.id; end if;
   elsif a='pin' and r.owner=u.id then
     update items set pinned=not pinned where id=it.id;
   elsif a='done' and it.kind in ('task','question') then
     update items set done=not done where id=it.id;
   elsif a='save' then
     insert into progress(item,student,saved) values(it.id,u.id,true)
     on conflict(item,student) do update set saved=not progress.saved;
   elsif a='vote' and it.kind='poll' and d->>'choice' in ('yes','no') then
     insert into progress(item,student,vote) values(it.id,u.id,d->>'choice')
     on conflict(item,student) do update set vote=excluded.vote;
   elsif a='review' and it.kind='card' then
     insert into progress(item,student) values(it.id,u.id) on conflict do nothing;
     update progress set level=case when (d->>'known')::boolean then least(level+1,5) else 0 end
       where item=it.id and student=u.id;
     update progress set due=sec+(array[60,86400,259200,604800,1209600,2592000])[level+1]
       where item=it.id and student=u.id;
   else return '{"error":403}';
   end if;
 end if;
 update rooms set version=version+1 where id=r.id;
 -- Notify removed members as well, so their open view closes immediately.
 insert into public.lockin_signal(account,room)
   select s.account,r.id from students s join members m on m.student=s.id
   where m.room=r.id and (a not in ('save','review') or s.id=u.id) order by s.account
   on conflict(account) do update set room=excluded.room,revision=gen_random_uuid();
 if target_id is not null then delete from members where room=r.id and student=target_id; end if;
 if a='close' then delete from rooms where id=r.id; end if;
 return jsonb_build_object('room',r.id);
end $$;
revoke all on all tables in schema lockin from public,anon,authenticated;
revoke all on all functions in schema lockin from public,anon,authenticated;
revoke all on function public.lockin_request(jsonb) from public,anon;
grant execute on function public.lockin_request(jsonb) to authenticated;
commit;
