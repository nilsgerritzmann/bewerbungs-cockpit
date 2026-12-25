-- Gemeinsamer Recherche-Speicher: öffentliches Wissen über Firmen und Interviewprozesse, einmal recherchiert für alle.
-- Ergänzt nur. Ohne diese Tabellen recherchiert die App wie bisher für jeden Nutzer einzeln.
-- Kein Nutzerbezug: Hier steht nie, wer eine Recherche ausgelöst hat, und nichts aus Profil, Mails oder Notizen.
-- Nur Edge Functions lesen und schreiben. Der Browser hat keinen Zugriff, sonst könnte ein Nutzer allen falsche Inhalte unterschieben.
create table if not exists public.shared_research (
  kind       text        not null check (kind in ('process', 'company', 'news')),
  key        text        not null,                     -- Firmenschlüssel, bei process dazu Stellenart und Land
  data       jsonb       not null,
  sources    jsonb       not null default '[]'::jsonb, -- gelesene Seiten
  ok         boolean     not null default true,        -- false: zu dünn, wird keinem Nutzer gezeigt, zählt nur als Vorarbeit
  version    integer     not null default 1,           -- Aufbau von data
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (kind, key)
);
alter table public.shared_research enable row level security;
revoke all on public.shared_research from anon, authenticated;
grant select, insert, update, delete on public.shared_research to service_role;

-- Verschiedene Schreibweisen derselben Firma. Beide Schlüssel ohne Leerzeichen und Sonderzeichen, klein (companyKey in _shared/company.ts).
create table if not exists public.company_alias (
  alias_key   text primary key,
  company_key text not null,
  name        text not null -- Name für die Suche
);
alter table public.company_alias enable row level security;
revoke all on public.company_alias from anon, authenticated;
grant select, insert, update, delete on public.company_alias to service_role;

insert into public.company_alias (alias_key, company_key, name) values
  ('pg', 'proctergamble', 'Procter & Gamble'),
  ('proctergambleservice', 'proctergamble', 'Procter & Gamble'),
  ('proctergambleservices', 'proctergamble', 'Procter & Gamble'),
  ('procterandgamble', 'proctergamble', 'Procter & Gamble'),
  ('bcg', 'bostonconsultinggroup', 'Boston Consulting Group'),
  ('ey', 'ernstyoung', 'Ernst & Young'),
  ('pwc', 'pricewaterhousecoopers', 'PricewaterhouseCoopers')
on conflict (alias_key) do nothing;
