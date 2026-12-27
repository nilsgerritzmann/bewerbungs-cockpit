-- Test für 0010_paywall.sql. Alles läuft in einer Transaktion und wird zurückgerollt.
-- Erwartet: "ALLE TESTS BESTANDEN".
begin;
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pw-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pw-b@test.invalid');
create temp table t_result(name text, ok boolean) on commit drop;
grant all on t_result to authenticated, anon, service_role;
create function pg_temp.denied(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when insufficient_privilege then return true; end $$;
create function pg_temp.st(p_job text default '', p_test boolean default false, p_user uuid default '00000000-0000-0000-0000-00000000000a') returns jsonb language sql as $$ select public.pass_state(p_user, p_job, p_test) $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
insert into t_result values
  ('Nutzer liest purchases nicht', pg_temp.denied('select * from public.purchases')),
  ('Nutzer schenkt sich keinen Pass', pg_temp.denied($q$insert into public.purchases (user_id, kind, ends_at) values ('00000000-0000-0000-0000-00000000000a', 'pass', now() + interval '1 year')$q$)),
  ('Nutzer löscht keine Zählung', pg_temp.denied('delete from public.unlocks')),
  ('Nutzer ruft add_pass nicht auf', pg_temp.denied($q$select public.add_pass('00000000-0000-0000-0000-00000000000a', 'pass', 0, null, null, null)$q$)),
  ('Nutzer ruft unlock_job nicht auf', pg_temp.denied($q$select public.unlock_job('00000000-0000-0000-0000-00000000000a', '1', true)$q$)),
  ('Nutzer liest keinen fremden Stand', pg_temp.denied($q$select public.pass_state('00000000-0000-0000-0000-00000000000b', '', true)$q$));
set local role anon;
insert into t_result values ('Anonym liest nichts', pg_temp.denied('select * from public.purchases') and pg_temp.denied('select * from public.unlocks'));

set local role service_role;
insert into t_result select 'Ohne Pass ist nichts offen', s ->> 'until' is null and s ->> 'total' = '0' and s ->> 'used' = '0' from pg_temp.st() s;
insert into t_result values ('Ohne Pass wird nichts freigeschaltet', public.unlock_job('00000000-0000-0000-0000-00000000000a', '1', false) = 'no_pass');

select public.add_pass('00000000-0000-0000-0000-00000000000b', 'test', 2999, null, now(), null);
insert into t_result values
  ('Probekauf gilt nicht als echter Pass', not (pg_temp.st('', true, '00000000-0000-0000-0000-00000000000b') ->> 'real')::boolean),
  ('Probekauf zählt nur in der Testversion', pg_temp.st('', false, '00000000-0000-0000-0000-00000000000b') ->> 'until' is null and (pg_temp.st('', true, '00000000-0000-0000-0000-00000000000b') ->> 'total') = '30'),
  ('Probekauf schaltet nur in der Testversion frei', public.unlock_job('00000000-0000-0000-0000-00000000000b', '1', false) = 'no_pass' and public.unlock_job('00000000-0000-0000-0000-00000000000b', '1', true) = 'ok');

select public.add_pass('00000000-0000-0000-0000-00000000000a', 'pass', 2999, 'cs_1', now(), null);
insert into t_result values ('Doppelt gemeldete Zahlung zählt einmal', public.add_pass('00000000-0000-0000-0000-00000000000a', 'pass', 2999, 'cs_1', now(), null) = now() + interval '3 months' and (select count(*) = 1 from public.purchases where user_id = '00000000-0000-0000-0000-00000000000a'));
insert into t_result select '30 Bewerbungen gehen', bool_and(public.unlock_job('00000000-0000-0000-0000-00000000000a', i::text, false) = 'ok') from generate_series(1, 30) i;
insert into t_result values
  ('Die 31. geht nicht', public.unlock_job('00000000-0000-0000-0000-00000000000a', '31', false) = 'used_up'),
  ('Eine begonnene Bewerbung geht weiter', public.unlock_job('00000000-0000-0000-0000-00000000000a', '7', false) = 'ok'),
  ('Nichts zählt doppelt', pg_temp.st('7') ->> 'used' = '30' and (pg_temp.st('7') ->> 'open')::boolean and not (pg_temp.st('31') ->> 'open')::boolean);

select public.add_pass('00000000-0000-0000-0000-00000000000a', 'pass', 2999, 'cs_2', now(), null);
insert into t_result select 'Zweiter Pass bringt 3 Monate und 30 dazu', (s ->> 'until')::timestamptz = now() + interval '3 months' + interval '3 months' and s ->> 'total' = '60' and (s ->> 'real')::boolean and s ->> 'used' = '30' from pg_temp.st() s;
insert into t_result values ('Danach geht die 31.', public.unlock_job('00000000-0000-0000-0000-00000000000a', '31', false) = 'ok');

insert into public.ai_usage (user_id, kind, job_id, cost_usd, at) values
  ('00000000-0000-0000-0000-00000000000a', 'letter', '7', 0.05, now()), ('00000000-0000-0000-0000-00000000000a', 'briefing', '7', 0.03, now()),
  ('00000000-0000-0000-0000-00000000000a', 'letter', '8', 0.02, now()), ('00000000-0000-0000-0000-00000000000a', 'radar', '', 0.01, now()),
  ('00000000-0000-0000-0000-00000000000a', 'letter', '7', 9, now() - interval '1 year');
insert into t_result select 'Kosten je Bewerbung, Pass und frei stimmen', (s ->> 'job_usd')::numeric = 0.08 and (s ->> 'pass_usd')::numeric = 0.11 and (s ->> 'free_usd')::numeric = 0.01 from pg_temp.st('7') s;

update public.purchases set refunded_at = now() where user_id = '00000000-0000-0000-0000-00000000000a';
insert into t_result values ('Zurückgegebener Pass gilt nicht mehr', pg_temp.st() ->> 'until' is null and public.unlock_job('00000000-0000-0000-0000-00000000000a', '99', false) = 'no_pass');
insert into public.purchases (user_id, kind, starts_at, ends_at) values ('00000000-0000-0000-0000-00000000000a', 'pass', now() - interval '4 months', now() - interval '1 month');
insert into t_result select 'Abgelaufener Pass wird gemeldet', s ->> 'until' is null and (s ->> 'ended')::timestamptz = now() - interval '1 month' from pg_temp.st() s;
select public.add_pass('00000000-0000-0000-0000-00000000000a', 'tester', 0, null, null, null);
insert into t_result select 'Nach dem Ende beginnt der nächste heute mit 30', (s ->> 'until')::timestamptz = now() + interval '3 months' and s ->> 'total' = '30' from pg_temp.st() s;

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
insert into t_result select 'Mit dem Konto verschwinden Pass und Zählung', not exists (select 1 from public.purchases where user_id = '00000000-0000-0000-0000-00000000000a') and not exists (select 1 from public.unlocks where user_id = '00000000-0000-0000-0000-00000000000a');

select case when bool_and(ok) then 'ALLE TESTS BESTANDEN' else 'FEHLER' end as ergebnis, string_agg(name, ', ') filter (where not ok) as fehler, count(*) as anzahl from t_result;
rollback;
