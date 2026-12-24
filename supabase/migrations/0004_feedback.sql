-- Fragen und Wünsche, die Nutzer aus dem Assistenten an den Betreiber der App senden.
-- Nutzer legen nur eigene Einträge an und sehen nur eigene. Alle lesen und abhaken darf nur, wer in app_admins steht.

-- Wer die Wünsche aller Nutzer lesen darf. Clients haben keinen Zugriff, eingetragen wird im SQL Editor.
create table public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

create table public.feedback (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  email      text        not null default coalesce(auth.jwt() ->> 'email', ''), -- setzt der Server, nicht der Browser
  text       text        not null check (char_length(btrim(text)) between 1 and 1000),
  version    text        not null default '' check (char_length(version) <= 20),
  done       boolean     not null default false,
  created_at timestamptz not null default now()
);
create index feedback_user on public.feedback (user_id, created_at);
alter table public.feedback enable row level security;

-- Höchstens 20 Einträge pro Nutzer in 24 Stunden
create or replace function public.feedback_left() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 20 from public.feedback where user_id = auth.uid() and created_at > now() - interval '24 hours';
$$;

create policy "feedback: own insert" on public.feedback for insert to authenticated with check (user_id = auth.uid() and public.feedback_left());
create policy "feedback: own or admin select" on public.feedback for select to authenticated using (user_id = auth.uid() or public.is_app_admin());
create policy "feedback: admin update" on public.feedback for update to authenticated using (public.is_app_admin()) with check (public.is_app_admin());

revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;
grant insert (text, version) on public.feedback to authenticated;
grant update (done) on public.feedback to authenticated;
grant select, delete on public.feedback to service_role; -- "Delete my data"

revoke all on function public.is_app_admin() from public, anon;
revoke all on function public.feedback_left() from public, anon;
grant execute on function public.is_app_admin() to authenticated;
grant execute on function public.feedback_left() to authenticated;
