-- Zugriffstest für 0006_admin.sql. Alles läuft in einer Transaktion und wird zurückgerollt.
-- Erwartet: "ALLE TESTS BESTANDEN".
begin;
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ad-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ad-admin@test.invalid');
insert into public.app_admins values ('00000000-0000-0000-0000-00000000000c');
insert into public.documents (user_id, path, data) values
  ('00000000-0000-0000-0000-00000000000a', 'apps/1', '{"phase":"beworben","company":"Geheim AG"}'), ('00000000-0000-0000-0000-00000000000a', 'apps/2', '{"phase":"merkliste"}'), ('00000000-0000-0000-0000-00000000000a', 'meta/profile', '{}');
insert into public.ai_usage (user_id, kind, job_id, run_id, input_tokens, output_tokens, cost_usd, at) values
  ('00000000-0000-0000-0000-00000000000a', 'letter', '1', 'r1', 100, 10, 0.01, now()), ('00000000-0000-0000-0000-00000000000a', 'letter', '1', 'r1', 200, 20, 0.02, now()),
  ('00000000-0000-0000-0000-00000000000a', 'letter', '2', 'r2', 300, 30, 0.03, now()),
  ('00000000-0000-0000-0000-00000000000a', 'mail', '', '', 5, 5, 0.001, date_trunc('hour', now())), ('00000000-0000-0000-0000-00000000000a', 'mail', '', '', 5, 5, 0.001, date_trunc('hour', now()));
create temp table t_result(name text, ok boolean) on commit drop;
grant all on t_result to authenticated, anon;
create function pg_temp.denied(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when insufficient_privilege or check_violation then return true; end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","aal":"aal2"}', true);
select public.log_event('use', 'Files'); select public.log_event('use', 'Files'); select public.log_event('error', 'App', 'x is not defined', '1.4.0'); select public.log_event('bad', 'Files');
insert into t_result values
  ('Nutzer bekommt keine Auswertung', pg_temp.denied('select public.admin_data()')),
  ('Nutzer liest app_events nicht', pg_temp.denied('select * from public.app_events')),
  ('Nutzer schreibt app_events nicht direkt', pg_temp.denied($q$insert into public.app_events(user_id, kind, name) values ('00000000-0000-0000-0000-00000000000a', 'use', 'x')$q$)),
  ('Nutzer liest admin_log nicht', pg_temp.denied('select * from public.admin_log')),
  ('Nutzer liest ai_usage nicht', pg_temp.denied('select * from public.ai_usage')),
  ('Nutzer ist kein Admin', not public.is_app_admin() and not public.is_admin_account());

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated","aal":"aal1"}', true);
insert into t_result values
  ('Admin ohne zweiten Schritt bekommt nichts', pg_temp.denied('select public.admin_data()') and not public.is_app_admin()),
  ('Admin wird zum zweiten Schritt geschickt', public.is_admin_account());
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated","aal":"aal2"}', true);
create temp table t_d on commit drop as select public.admin_data(null, '00000000-0000-0000-0000-00000000000a') as d;
insert into t_result select 'Läufe, Aufrufe und Tokens stimmen', (select x ->> 'runs' = '2' and x ->> 'calls' = '3' and x ->> 'input' = '600' and x ->> 'output' = '60' and x ->> 'jobs' = '2' from jsonb_array_elements(d -> 'usage') x where x ->> 'kind' = 'letter') from t_d;
insert into t_result select 'Alte Aufrufe ohne run_id werden gebündelt', (select x ->> 'runs' = '1' and x ->> 'calls' = '2' from jsonb_array_elements(d -> 'usage') x where x ->> 'kind' = 'mail') from t_d;
insert into t_result select 'Summe je Bewerbung stimmt', (d #>> '{total,job_usd}')::numeric = 0.06 and d #>> '{total,jobs}' = '2' and d #>> '{total,runs}' = '3' from t_d;
insert into t_result select 'Funktionen werden gezählt', d -> 'features' = '[{"n": 2, "name": "Files", "users": 1}]' from t_d;
insert into t_result select 'Fehler werden gezählt', d #>> '{errors,0,detail}' = 'x is not defined' and jsonb_array_length(d -> 'errors') = 1 from t_d;
insert into t_result select 'Tageswerte passen zu den Summen', (select sum((x ->> 'usd')::numeric) = 0.062 and sum((x ->> 'errors')::int) = 1 and sum((x ->> 'runs')::int) = 3 from jsonb_array_elements(d -> 'days') x) from t_d;
insert into t_result select 'Verlauf hat 30 Tage bis heute', jsonb_array_length(d -> 'trend') = 30 and d #>> '{trend,29,day}' = (now() at time zone 'UTC')::date::text and (d #>> '{trend,29,active}')::int >= 1 and d #>> '{trend,29,accounts}' = d #>> '{overview,users}' from t_d;
insert into t_result select 'Schritte bis zur Bewerbung', (d #>> '{overview,used_ai}')::int >= 1 and (d #>> '{overview,applied}')::int >= 1 from t_d;
insert into t_result select 'Nutzerliste mit Zahlen, ohne Admins', exists (select 1 from jsonb_array_elements(d -> 'users') x where x ->> 'email' = 'ad-a@test.invalid' and x ->> 'jobs' = '2' and x ->> 'sent' = '1' and (x ->> 'usd')::numeric = 0.062) and d::text not like '%ad-admin@%' from t_d;
insert into t_result select 'Keine Inhalte in der Auswertung', d::text not like '%Geheim%' from t_d;
insert into t_result select 'Zeitraum begrenzt', public.admin_data(now() + interval '2 days') -> 'usage' = '[]';

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into t_result values ('Anonym zählt nichts', pg_temp.denied($q$select public.log_event('use', 'x')$q$)), ('Anonym bekommt nichts', pg_temp.denied('select public.admin_data()'));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select count(public.log_event('use', 'n' || i)) from generate_series(1, 150) i;
reset role;
insert into t_result select 'Höchstens 100 Einträge am Tag', (select count(*) = 100 from public.app_events where user_id = '00000000-0000-0000-0000-00000000000a');
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
insert into t_result select 'Mit dem Konto verschwinden die Zähler', (select count(*) = 0 from public.app_events where user_id = '00000000-0000-0000-0000-00000000000a');

select case when bool_and(ok) then 'ALLE TESTS BESTANDEN' else 'FEHLER' end as ergebnis, string_agg(name, ', ') filter (where not ok) as fehler, count(*) as anzahl from t_result;
rollback;
