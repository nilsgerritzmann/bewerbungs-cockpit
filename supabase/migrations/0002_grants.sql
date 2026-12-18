-- Angemeldete Nutzer dürfen ihre Dokumente lesen und schreiben (die RLS-Regeln begrenzen auf die eigenen Zeilen).
-- Nicht angemeldete Besucher (anon) bekommen nichts.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.documents to authenticated;
grant execute on function public.doc_update(text, jsonb) to authenticated;
revoke all on public.documents from anon;
revoke execute on function public.doc_update(text, jsonb) from anon, public;
-- user_secrets bleibt für Clients komplett gesperrt.
