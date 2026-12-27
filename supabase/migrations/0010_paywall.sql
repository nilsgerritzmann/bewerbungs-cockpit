-- Pass: 3 Monate, 30 Bewerbungen. Nur neue Tabellen und Funktionen, an Bestehendem ändert sich nichts.
-- Lesen und schreiben darf hier nur der Server (service_role), kein angemeldeter Nutzer.

-- Jeder gekaufte oder geschenkte Pass. kind: pass = bezahlt, tester = von der Adminseite, test = Probekauf in der Testversion.
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('pass', 'tester', 'test')),
  uses int not null default 30 check (uses between 1 and 1000),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  amount_cents int not null default 0,
  currency text not null default 'eur',
  stripe_session text unique,          -- kommt erst mit der echten Bezahlung, verhindert doppelte Pässe
  consent_at timestamptz,              -- Häkchen "Start my pass now"
  refunded_at timestamptz,             -- zurückgegeben oder zurückgenommen, zählt ab dann nicht mehr
  granted_by uuid,                     -- welcher Admin den Pass vergeben hat
  created_at timestamptz not null default now()
);
create index if not exists purchases_user on public.purchases (user_id, ends_at);

-- Eine Zeile je Bewerbung, für die der Pass benutzt wurde. Dieselbe Bewerbung zählt nie zweimal.
create table if not exists public.unlocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null check (length(job_id) <= 60),
  at timestamptz not null default now(),
  primary key (user_id, job_id)
);

alter table public.purchases enable row level security;
alter table public.unlocks enable row level security;
revoke all on public.purchases, public.unlocks from public, anon, authenticated;
grant select, insert, update, delete on public.purchases, public.unlocks to service_role;

-- Stand eines Kontos. p_test: Probekäufe mitzählen, das fragt nur die Testversion ab.
-- real: mindestens ein laufender Pass ist kein Probekauf. used zählt seit dem Beginn des ältesten laufenden Passes. Läuft keiner, sind until, total und used leer oder 0.
create or replace function public.pass_state(p_user uuid, p_job text, p_test boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (select * from public.purchases where user_id = p_user and refunded_at is null and (kind <> 'test' or p_test)),
       live as (select min(starts_at) as since, max(ends_at) as until, coalesce(sum(uses), 0)::int as total, coalesce(bool_or(kind <> 'test'), false) as real from mine where starts_at <= now() and ends_at > now())
  select jsonb_build_object(
    'until', live.until, 'total', live.total, 'real', live.real,
    'used', (select count(*) from public.unlocks u where u.user_id = p_user and u.at >= live.since),
    'ended', (select max(ends_at) from mine where ends_at <= now()),
    'open', exists (select 1 from public.unlocks u where u.user_id = p_user and u.job_id = p_job),
    'job_usd', (select coalesce(sum(a.cost_usd), 0) from public.ai_usage a where a.user_id = p_user and a.job_id = p_job and p_job <> '' and a.at >= live.since),
    'pass_usd', (select coalesce(sum(a.cost_usd), 0) from public.ai_usage a where a.user_id = p_user and a.at >= live.since),
    'free_usd', (select coalesce(sum(a.cost_usd), 0) from public.ai_usage a where a.user_id = p_user and a.at >= date_trunc('month', now())
                  and a.kind not in ('letter', 'briefing', 'training', 'assistant', 'mail')))
  from live;
$$;

-- Bewerbung auf den Pass schreiben. Antwort: ok, no_pass oder used_up. Gleichzeitige Aufrufe eines Kontos warten aufeinander.
create or replace function public.unlock_job(p_user uuid, p_job text, p_test boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare s jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('unlock:' || p_user::text, 0));
  s := public.pass_state(p_user, p_job, p_test);
  if s ->> 'until' is null then return 'no_pass'; end if;
  if (s ->> 'open')::boolean then return 'ok'; end if;
  if (s ->> 'used')::int >= (s ->> 'total')::int then return 'used_up'; end if;
  insert into public.unlocks (user_id, job_id) values (p_user, p_job);
  return 'ok';
end $$;

-- Pass anlegen. Läuft schon einer, gelten beide bis drei Monate nach dessen Ende, und die Bewerbungen kommen dazu.
-- Dieselbe p_session (Zahlung) legt nur einmal einen Pass an, auch wenn sie doppelt gemeldet wird.
create or replace function public.add_pass(p_user uuid, p_kind text, p_cents int, p_session text, p_consent timestamptz, p_by uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_until timestamptz; v_end timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('unlock:' || p_user::text, 0));
  if p_session is not null then
    select ends_at into v_end from public.purchases where stripe_session = p_session;
    if found then return v_end; end if;
  end if;
  -- Ein Probekauf verlängert nie einen echten Pass, er schließt nur daran an
  select max(ends_at) into v_until from public.purchases
    where user_id = p_user and refunded_at is null and ends_at > now() and (kind <> 'test' or p_kind = 'test');
  v_end := coalesce(v_until, now()) + interval '3 months';
  update public.purchases set ends_at = v_end
    where user_id = p_user and refunded_at is null and ends_at > now() and (kind = 'test') = (p_kind = 'test');
  insert into public.purchases (user_id, kind, ends_at, amount_cents, stripe_session, consent_at, granted_by)
    values (p_user, p_kind, v_end, p_cents, p_session, p_consent, p_by);
  return v_end;
end $$;

revoke all on function public.pass_state(uuid, text, boolean), public.unlock_job(uuid, text, boolean),
  public.add_pass(uuid, text, int, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.pass_state(uuid, text, boolean), public.unlock_job(uuid, text, boolean),
  public.add_pass(uuid, text, int, text, timestamptz, uuid) to service_role;
