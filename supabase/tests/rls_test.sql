-- Zugriffstest. Im SQL Editor ausführen. Alles läuft in einer Transaktion und wird am Ende zurückgerollt.
-- Erwartet: eine Zeile "ALLE TESTS BESTANDEN". Bei einem Fehler bricht die Query mit einer Meldung ab.
begin;

-- Zwei Scheinnutzer (nur innerhalb dieser Transaktion)
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-b@test.invalid');

create temp table t_result(name text, ok boolean) on commit drop;
grant all on t_result to authenticated, anon;

-- Nutzer A schreibt
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
insert into public.documents(path, data) values ('apps/x1', '{"company":"Geheim AG"}');
select public.doc_update('apps/x1', '{"phase":"Interview"}');
insert into t_result select 'A sieht eigenes Dokument inkl. Teil-Update',
  (select count(*) = 1 and bool_and(data->>'phase' = 'Interview') from public.documents);

-- A darf nicht für B schreiben
do $$ begin
  begin
    insert into public.documents(user_id, path, data) values ('00000000-0000-0000-0000-00000000000b', 'apps/fake', '{}');
    insert into t_result values ('A kann nicht in B schreiben', false);
  exception when others then
    insert into t_result values ('A kann nicht in B schreiben', true);
  end;
end $$;

-- Geheimnisse: Client darf nichts lesen
do $$ begin
  begin
    perform 1 from public.user_secrets;
    insert into t_result values ('Client kann user_secrets nicht lesen', false);
  exception when others then
    insert into t_result values ('Client kann user_secrets nicht lesen', true);
  end;
end $$;

-- Nutzer B sieht nichts von A und kann A's Dokument weder ändern noch löschen
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
insert into t_result select 'B sieht nichts von A', (select count(*) = 0 from public.documents);
select public.doc_update('apps/x1', '{"phase":"gehackt"}');
delete from public.documents where path = 'apps/x1';

-- Anonym: kein Zugriff
set local role anon;
do $$ begin
  begin
    perform 1 from public.documents;
    insert into t_result values ('Anonym kann nichts lesen', false);
  exception when others then
    insert into t_result values ('Anonym kann nichts lesen', true);
  end;
end $$;

-- Gegenprobe: A's Dokument ist unverändert
reset role;
insert into t_result select 'A-Dokument blieb unverändert',
  (select count(*) = 1 and bool_and(data->>'phase' = 'Interview') from public.documents where user_id = '00000000-0000-0000-0000-00000000000a');

select case when bool_and(ok) then 'ALLE TESTS BESTANDEN' else 'FEHLER' end as ergebnis,
       jsonb_agg(jsonb_build_object('test', name, 'ok', ok)) as details
from t_result;

rollback;
