-- Run only in an empty disposable local PostgreSQL database.
create role anon; create role authenticated;
create publication supabase_realtime;
create schema auth;
create function auth.uid() returns uuid language sql as $$
 select ('00000000-0000-4000-8000-00000000000'||current_setting('test.who'))::uuid $$;
create function auth.jwt() returns jsonb language sql as $$
 select '{"app_metadata":{"provider":"google"},"user_metadata":{"full_name":"Student"}}'::jsonb $$;
grant usage on schema auth to authenticated;
\i supabase/setup.sql
set role authenticated;
do $$
declare
 code text; r jsonb;
begin
 perform set_config('test.who','1',true);
 perform lockin_request('{"action":"me"}');
 perform lockin_request('{"action":"create","title":"Math"}');
 code:=lockin_request('{"action":"read","room":1,"kind":"chat"}')->>'code';
 assert length(code)=8;
 perform set_config('test.who','2',true);
 perform lockin_request('{"action":"me"}');
 assert lockin_request('{"action":"read","room":1}')->>'error'='403';
 perform lockin_request(jsonb_build_object('action','join','code',code));
 assert lockin_request('{"action":"rotate","room":1}')->>'error'='403';
 assert lockin_request('{"action":"read","room":1}')->>'code' is null;
 perform lockin_request('{"room":1,"action":"add","kind":"card","body":"Q","extra":"A"}');
 perform lockin_request('{"room":1,"action":"review","id":1,"known":true}');
 perform lockin_request('{"room":1,"action":"save","id":1}');
 perform lockin_request('{"room":1,"action":"add","kind":"poll","body":"Study?"}');
 perform lockin_request('{"room":1,"action":"vote","id":2,"choice":"yes"}');
 perform lockin_request('{"room":1,"action":"add","kind":"chat","body":"yes","parent":2}');
 r:=lockin_request('{"room":1,"action":"read","kind":"saved"}');
 assert (r#>>'{rows,0,personal,due}')::bigint>0;
 assert (select count(*) from lockin_signal)=1;
 perform set_config('test.who','1',true);
 r:=lockin_request('{"room":1,"action":"read","kind":"all"}');
 assert r#>>'{rows,0,quote}'='Study?';
 assert r#>>'{rows,1,yes}'='1';
 assert r#>>'{rows,2,personal,saved}'='false';
 perform lockin_request('{"room":1,"action":"timer","minutes":25}');
 perform lockin_request('{"room":1,"action":"remove","target":2}');
 perform set_config('test.who','2',true);
 assert lockin_request('{"action":"read","room":1}')->>'error'='403';
 assert lockin_request(jsonb_build_object('action','join','code',code))->>'error'='404';
end $$;
