-- Gemeinsame Stellen für den Job radar: einmal gesucht, für alle Nutzer bewertet.
-- Ergänzt nur. Ohne diese Tabellen zeigt der Job radar wie bisher nur vorhandene Einträge.
-- Kein Nutzerbezug: Bewertung und Auswahl eines Nutzers stehen in documents (radar/<id>, meta/radar).
-- Nur Edge Functions lesen und schreiben. Der Browser hat keinen Zugriff.
create table if not exists public.shared_jobs (
  id          bigint generated always as identity primary key,
  source      text        not null,                     -- 'fantastic' (Karriereseiten über Apify), später 'link'. Der Radar zeigt nur 'fantastic'
  source_id   text        not null,                     -- Nummer der Anzeige bei der Quelle
  url         text        not null,
  url_key     text        not null,                     -- Adresse ohne Zusätze, zum Wiederfinden
  company     text        not null,
  company_key text        not null,                     -- companyKey in _shared/company.ts, verbindet mit shared_research
  title       text        not null,
  cities      text[]      not null default '{}',
  country     text        not null default '',
  level       text        not null default '',
  language    text        not null default '',
  facts       jsonb       not null default '{}'::jsonb, -- Themen, Skills, Abschluss, Arbeitsweise, Kurzfassungen. Keine Ansprechpartner
  data        jsonb,                                    -- strukturierte Anzeige wie apps/<id>.job, sobald jemand sie erstellt
  posted_at   timestamptz,
  valid_until timestamptz,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  gone_at     timestamptz,                              -- nicht mehr online oder auf Wunsch der Firma entfernt
  unique (source, source_id)
);
create index if not exists shared_jobs_url on public.shared_jobs (url_key);
create index if not exists shared_jobs_open on public.shared_jobs (source, posted_at desc) where gone_at is null;
alter table public.shared_jobs enable row level security;
revoke all on public.shared_jobs from anon, authenticated;
grant select, insert, update, delete on public.shared_jobs to service_role;

-- Stand des Suchlaufs, eine Zeile je Quelle. Die Sperre verhindert, dass zwei Nutzer gleichzeitig eine bezahlte Suche starten.
create table if not exists public.shared_jobs_run (
  source       text primary key,
  last_run_id  text        not null default '',          -- zuletzt übernommener Lauf
  imported_at  timestamptz,
  next_start   timestamptz not null default now(),       -- vorher startet keine neue Suche, auch nicht nach einem Fehler
  locked_until timestamptz not null default now(),
  note         text        not null default ''
);
alter table public.shared_jobs_run enable row level security;
revoke all on public.shared_jobs_run from anon, authenticated;
grant select, insert, update, delete on public.shared_jobs_run to service_role;
insert into public.shared_jobs_run (source) values ('fantastic') on conflict (source) do nothing;
