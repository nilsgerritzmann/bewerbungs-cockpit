-- Bewerbungs-Cockpit: Datenmodell
-- Ein generischer Dokumentenspeicher mit Pfaden wie 'apps/abc' oder 'meta/zeit'.
-- Jeder Nutzer sieht nur seine eigenen Zeilen (Row-Level-Security).

create table public.documents (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  path       text        not null,                -- z. B. 'apps/abc123', 'meta/profile'
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, path)
);

alter table public.documents enable row level security;

create policy "own rows: select" on public.documents for select using (user_id = auth.uid());
create policy "own rows: insert" on public.documents for insert with check (user_id = auth.uid());
create policy "own rows: update" on public.documents for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows: delete" on public.documents for delete using (user_id = auth.uid());

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger documents_touch before update on public.documents
for each row execute function public.touch_updated_at();

-- Teil-Update wie bei Firestore: nur die genannten Felder ändern.
create or replace function public.doc_update(p_path text, p_patch jsonb)
returns void language sql security invoker as $$
  update public.documents set data = data || p_patch where user_id = auth.uid() and path = p_path;
$$;

-- Realtime für Live-Updates im Browser
alter publication supabase_realtime add table public.documents;

-- Geheimnisse pro Nutzer (Gemini-Key, Google-Tokens).
-- RLS ist an und es gibt KEINE Policy: der Browser kann nichts lesen oder schreiben.
-- Nur Edge Functions mit dem Service-Role-Key kommen heran, und die Werte sind verschlüsselt.
create table public.user_secrets (
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('gemini_key', 'google_tokens')),
  ciphertext text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);

alter table public.user_secrets enable row level security;
revoke all on public.user_secrets from anon, authenticated;

-- Welche Verbindungen sind eingerichtet? (ohne die Werte preiszugeben)
create or replace function public.my_connections()
returns table(kind text, updated_at timestamptz)
language sql security definer set search_path = public as $$
  select kind, updated_at from public.user_secrets where user_id = auth.uid();
$$;
revoke all on function public.my_connections() from public, anon;
grant execute on function public.my_connections() to authenticated;
