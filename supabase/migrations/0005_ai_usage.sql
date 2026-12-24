-- Verbrauch je KI-Aufruf, ohne Inhalte. Nur Edge Functions lesen und schreiben, der Browser hat keinen Zugriff.
-- Beim Löschen eines Kontos bleibt die Zeile ohne Nutzer stehen, damit die Monatssumme stimmt.
create table if not exists public.ai_usage (
  id            bigint generated always as identity primary key,
  user_id       uuid        references auth.users(id) on delete set null,
  at            timestamptz not null default now(),
  source        text        not null default '',
  kind          text        not null default '', -- Art des Vorgangs: letter, briefing, job, mail, assistant, training
  job_id        text        not null default '', -- Stelle, zu der der Aufruf gehört
  tier          text        not null default '',
  model         text        not null default '',
  central       boolean     not null default false,
  input_tokens  integer     not null default 0,
  output_tokens integer     not null default 0,
  cost_usd      numeric(12,6) not null default 0
);
create index if not exists ai_usage_at on public.ai_usage (at);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
grant select, insert on public.ai_usage to service_role;

-- Ausgaben mit dem zentralen Schlüssel im laufenden Monat, eigener Anteil und alle zusammen.
create or replace function public.ai_spend(p_user uuid)
returns table(user_usd numeric, total_usd numeric)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(cost_usd) filter (where user_id = p_user), 0), coalesce(sum(cost_usd), 0)
  from public.ai_usage where central and at >= date_trunc('month', now());
$$;
revoke all on function public.ai_spend(uuid) from public, anon, authenticated;
grant execute on function public.ai_spend(uuid) to service_role;
