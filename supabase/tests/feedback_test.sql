-- Zugriffstest für 0004_feedback.sql. Alles läuft in einer Transaktion und wird zurückgerollt.
-- Erwartet: "ALLE TESTS BESTANDEN".
begin;
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fb-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fb-b@test.invalid'),
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fb-admin@test.invalid');
insert into public.app_admins values ('00000000-0000-0000-0000-00000000000c');
create temp table t_result(name text, ok boolean) on commit drop;
grant all on t_result to authenticated, anon;

-- true, wenn der Befehl abgewiesen wird
create function pg_temp.denied(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when insufficient_privilege or check_violation then return true; end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","email":"fb-a@test.invalid"}', true);
insert into public.feedback(text, version) values ('Excel import', '1.4.0');
insert into t_result select 'A sieht den eigenen Wunsch mit eigener Adresse', (select count(*) = 1 and bool_and(email = 'fb-a@test.invalid') from public.feedback);
insert into t_result values
  ('A kann keine fremde Adresse setzen', pg_temp.denied($q$insert into public.feedback(text, email) values ('x', 'fremd@test.invalid')$q$)),
  ('A kann nicht für B schreiben', pg_temp.denied($q$insert into public.feedback(text, user_id) values ('x', '00000000-0000-0000-0000-00000000000b')$q$)),
  ('Leerer Text geht nicht', pg_temp.denied($q$insert into public.feedback(text) values ('  ')$q$)),
  ('A kann app_admins nicht lesen', pg_temp.denied('select * from public.app_admins')),
  ('A kann sich nicht zum Admin machen', pg_temp.denied($q$insert into public.app_admins values ('00000000-0000-0000-0000-00000000000a')$q$)),
  ('A kann nicht löschen', pg_temp.denied('delete from public.feedback')),
  ('A ist kein Admin', not public.is_app_admin());
update public.feedback set done = true;
insert into t_result select 'A kann nicht abhaken', (select bool_and(not done) from public.feedback);
insert into public.feedback(text) select 'n' || i from generate_series(1, 19) i;
insert into t_result values ('Nach 20 Einträgen ist Schluss', pg_temp.denied($q$insert into public.feedback(text) values ('21')$q$));

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated","email":"fb-b@test.invalid"}', true);
insert into t_result select 'B sieht nichts von A', (select count(*) = 0 from public.feedback);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated","aal":"aal2","email":"fb-admin@test.invalid"}', true);
insert into t_result select 'Admin sieht alles', (select count(*) >= 20 from public.feedback);
update public.feedback set done = true where text = 'Excel import';
insert into t_result select 'Admin kann abhaken', (select bool_and(done) from public.feedback where text = 'Excel import');
insert into t_result values ('Admin kann Texte nicht ändern', pg_temp.denied($q$update public.feedback set text = 'neu'$q$));

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into t_result values ('Anonym kann nicht lesen', pg_temp.denied('select * from public.feedback')), ('Anonym kann nicht schreiben', pg_temp.denied($q$insert into public.feedback(text) values ('x')$q$));

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
insert into t_result select 'Mit dem Konto verschwinden die Wünsche', (select count(*) = 0 from public.feedback where user_id = '00000000-0000-0000-0000-00000000000a');

select case when bool_and(ok) then 'ALLE TESTS BESTANDEN' else 'FEHLER' end as ergebnis, string_agg(name, ', ') filter (where not ok) as fehler, count(*) as anzahl from t_result;
rollback;
