-- Eigene Word- und PDF-Dateien der Nutzer. Privat, jeder sieht nur seinen eigenen Ordner (<Nutzer-ID>/...).
-- Von Nils am 26.12.2026 im SQL Editor ausgeführt.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 5242880, array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Höchstens 400 Dateien je Konto, damit ein einzelnes Konto den Speicher nicht füllt.
create or replace function public.files_left() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 400 from storage.objects where bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text;
$$;
revoke all on function public.files_left() from public, anon;
grant execute on function public.files_left() to authenticated;

create policy "files: read own"   on storage.objects for select to authenticated using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "files: add own"    on storage.objects for insert to authenticated with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text and public.files_left());
create policy "files: change own" on storage.objects for update to authenticated using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "files: delete own" on storage.objects for delete to authenticated using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
