-- Adminkonto und Auswertung für admin.html. Ergänzt nur, die Live-App läuft damit unverändert weiter.
-- Wer Admin ist, steht in app_admins und wird nur im SQL Editor eingetragen.

-- Läufe zählen: Ein Vorgang (etwa ein Anschreiben) besteht aus mehreren KI-Aufrufen mit derselben run_id.
alter table public.ai_usage add column if not exists run_id text not null default '';

-- Adminrechte gelten nur nach der Anmeldung in zwei Schritten (aal2). Das prüft die Datenbank, nicht die Oberfläche.
create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (select 1 from public.app_admins where user_id = auth.uid());
$$;
-- Nur für die Anmeldung: Muss dieses Konto den zweiten Schritt machen? Gibt keine Rechte.
create or replace function public.is_admin_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

-- Tageszähler: welche Funktion wie oft, welcher Fehler wie oft. Keine Inhalte, keine Uhrzeiten je Klick.
create table if not exists public.app_events (
  user_id uuid        not null references auth.users(id) on delete cascade,
  day     date        not null default current_date,
  kind    text        not null check (kind in ('use', 'error')),
  name    text        not null,
  detail  text        not null default '',
  version text        not null default '',
  n       integer     not null default 1,
  last_at timestamptz not null default now(),
  primary key (user_id, day, kind, name, detail, version)
);
alter table public.app_events enable row level security;
revoke all on public.app_events from anon, authenticated;
grant select, delete on public.app_events to service_role; -- "Delete my data"

-- Einziger Weg für die App, etwas zu zählen. Höchstens 100 verschiedene Einträge je Nutzer und Tag.
create or replace function public.log_event(p_kind text, p_name text, p_detail text default '', p_version text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); v_name text := left(btrim(p_name), 60); v_detail text := left(coalesce(p_detail, ''), 200); v_version text := left(coalesce(p_version, ''), 20);
begin
  if u is null or p_kind is null or p_kind not in ('use', 'error') or coalesce(v_name, '') = '' then return; end if;
  update public.app_events set n = n + 1, last_at = now()
    where user_id = u and day = current_date and kind = p_kind and name = v_name and detail = v_detail and version = v_version;
  if found or (select count(*) from public.app_events where user_id = u and day = current_date) >= 100 then return; end if;
  insert into public.app_events (user_id, kind, name, detail, version) values (u, p_kind, v_name, v_detail, v_version)
    on conflict (user_id, day, kind, name, detail, version) do update set n = public.app_events.n + 1, last_at = now();
end $$;

-- Protokoll der Sperrungen, schreibt nur die Edge Function admin
create table if not exists public.admin_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  admin_id  uuid,
  action    text        not null,
  target_id uuid
);
alter table public.admin_log enable row level security;
revoke all on public.admin_log from anon, authenticated;
grant select, insert on public.admin_log to service_role;
grant select on public.app_admins to service_role; -- ein Admin kann nicht gesperrt werden

-- Alle Zahlen der Adminseite in einem Aufruf. p_from und p_user begrenzen usage, features und errors.
-- Adminkonten zählen nicht als Nutzer. Inhalte (Stellen, Briefe, Mails) kommen hier nie heraus.
create or replace function public.admin_data(p_from timestamptz default null, p_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.is_app_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  with people as (
    select u.id, u.email::text as email, u.created_at, coalesce(u.banned_until > now(), false) as blocked,
      d.jobs, d.sent, coalesce(a.usd, 0) as usd,
      greatest(u.last_sign_in_at, d.last_at, a.last_at, e.last_at) as last_at
    from auth.users u
    left join lateral (
      select count(*) filter (where path like 'apps/%') as jobs,
        count(*) filter (where path like 'apps/%' and (data ->> 'phase' in ('beworben', 'test', 'interviews', 'angebot') or coalesce(data ->> 'appliedAt', '') <> '')) as sent,
        max(updated_at) as last_at
      from public.documents where user_id = u.id) d on true
    left join lateral (select sum(cost_usd) as usd, max(at) as last_at from public.ai_usage where user_id = u.id) a on true
    left join lateral (select max(last_at) as last_at from public.app_events where user_id = u.id) e on true
    where not exists (select 1 from public.app_admins x where x.user_id = u.id)
  ), ai as (
    -- Aufrufe ohne run_id (vor dieser Version): gleiche Aufgabe im selben 10-Minuten-Fenster gilt als ein Lauf
    select *, case when kind = '' then 'other' else kind end as k,
      coalesce(nullif(run_id, ''), concat_ws('|', user_id, kind, job_id, floor(extract(epoch from at) / 600))) as run,
      case when job_id <> '' then concat_ws('|', user_id, job_id) end as job
    from public.ai_usage
    where (p_from is null or at >= p_from) and (p_user is null or user_id = p_user)
  ), ev as (
    select * from public.app_events where (p_from is null or day >= (p_from at time zone 'UTC')::date) and (p_user is null or user_id = p_user)
  ), seen as (
    -- an welchen Tagen (UTC) ein Konto aktiv war
    select user_id, day from public.app_events union select user_id, (at at time zone 'UTC')::date from public.ai_usage
  )
  select jsonb_build_object(
    'overview', (select jsonb_build_object('users', count(*), 'new7', count(*) filter (where created_at > now() - interval '7 days'),
        'active7', count(*) filter (where last_at > now() - interval '7 days'), 'started', count(*) filter (where jobs > 0),
        'used_ai', count(*) filter (where usd > 0), 'applied', count(*) filter (where sent > 0),
        'jobs', coalesce(sum(jobs), 0), 'sent', coalesce(sum(sent), 0)) from people)
      || (select jsonb_build_object('month_usd', coalesce(sum(cost_usd), 0), 'month_central_usd', coalesce(sum(cost_usd) filter (where central), 0))
        from public.ai_usage where at >= date_trunc('month', now()))
      || jsonb_build_object('errors7', (select coalesce(sum(n), 0) from public.app_events where kind = 'error' and day > current_date - 7),
        'wishes', (select count(*) from public.feedback where not done)),
    'trend', (select jsonb_agg(jsonb_build_object('day', d::date, -- letzte 30 Tage, ohne Filter
        'accounts', (select count(*) from people where (created_at at time zone 'UTC')::date <= d::date),
        'active', (select count(distinct s.user_id) from seen s join people p on p.id = s.user_id where s.day = d::date),
        'usd', (select coalesce(sum(cost_usd), 0) from public.ai_usage where at >= d at time zone 'UTC' and at < (d + interval '1 day') at time zone 'UTC')) order by d)
        from generate_series((now() at time zone 'UTC')::date - 29, (now() at time zone 'UTC')::date::timestamp, interval '1 day') d),
    'days', (select coalesce(jsonb_agg(to_jsonb(x) order by x.day), '[]') from ( -- nur Tage mit Einträgen, die Seite füllt die Lücken
        select day, sum(usd) as usd, sum(runs) as runs, sum(errors) as errors from (
          select (at at time zone 'UTC')::date as day, sum(cost_usd) as usd, count(distinct k || run) as runs, 0 as errors from ai group by 1
          union all select day, 0, 0, sum(n) from ev where kind = 'error' group by 1) y group by day) x),
    'users', (select coalesce(jsonb_agg(to_jsonb(p) order by p.last_at desc nulls last), '[]') from people p),
    'usage', (select coalesce(jsonb_agg(to_jsonb(x) order by x.usd desc), '[]') from (
        select k as kind, count(distinct run) as runs, count(*) as calls, count(distinct job) as jobs, count(distinct user_id) as users,
          sum(input_tokens) as input, sum(output_tokens) as output, sum(cost_usd) as usd from ai group by k) x),
    'total', (select jsonb_build_object('runs', count(distinct k || run), 'calls', count(*), 'jobs', count(distinct job), 'input', coalesce(sum(input_tokens), 0), 'output', coalesce(sum(output_tokens), 0),
        'usd', coalesce(sum(cost_usd), 0), 'job_usd', coalesce(sum(cost_usd) filter (where job is not null), 0)) from ai),
    'features', (select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc, x.name), '[]') from (
        select name, sum(n) as n, count(distinct user_id) as users from ev where kind = 'use' group by name) x),
    'errors', (select coalesce(jsonb_agg(to_jsonb(x) order by x.last_at desc), '[]') from (
        select name, detail, sum(n) as n, count(distinct user_id) as users, max(last_at) as last_at, (array_agg(version order by last_at desc))[1] as version
        from ev where kind = 'error' group by name, detail order by max(last_at) desc limit 100) x)
  ) into r;
  return r;
end $$;

revoke all on function public.is_app_admin() from public, anon;
revoke all on function public.is_admin_account() from public, anon;
revoke all on function public.log_event(text, text, text, text) from public, anon;
revoke all on function public.admin_data(timestamptz, uuid) from public, anon;
grant execute on function public.is_app_admin() to authenticated;
grant execute on function public.is_admin_account() to authenticated;
grant execute on function public.log_event(text, text, text, text) to authenticated;
grant execute on function public.admin_data(timestamptz, uuid) to authenticated;
