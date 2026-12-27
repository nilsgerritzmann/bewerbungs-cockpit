# Application Tracker als Web-App

Statisches Frontend (`web/`) mit Supabase für Konten und Daten. KI über Gemini mit dem
eigenen kostenlosen Key jedes Nutzers. Gmail und Kalender auf Wunsch über Google-Login.

## Online
Die App liegt als statische Seite auf GitHub Pages (Ordner `web/`, Deployment per Action bei jedem Push auf `main`).
Daten und Konten liegen in Supabase. Auf dem Handy: Seite öffnen, dann "Zum Home-Bildschirm" (iPhone, Safari) bzw. "App installieren" (Android, Chrome).

## Testversion
Jedes Update geht zuerst auf den Branch `test` und erscheint unter `…/bewerbungs-cockpit/test/`. Erst nach der Freigabe kommt es auf `main` und damit zu allen.
1. `git checkout test && git merge origin/main`, Änderung einbauen, `scripts/release.sh <version>`, commit, push auf `test`.
2. In der Testversion mit dem Testkonto prüfen. Oben steht „Test version“.
3. Freigeben: `git checkout main && git merge --ff-only origin/test && git push`. Live bekommt genau den getesteten Stand mit derselben Nummer.

Was auf `test` liegt, geht zusammen live. Eilige Reparaturen dürfen direkt auf `main`, danach `main` in `test` mergen.

- Getrennt: Oberfläche, Anmeldung im Browser, Server-Funktionen (Kopien mit der Endung `-test`).
- Gemeinsam: Datenbank, Konten, Secrets und `google-auth-callback`. SQL-Änderungen wirken sofort für alle, deshalb nur ergänzen, nie umbauen oder löschen, solange die Live-Version das Alte braucht.

## Umzug auf die eigene Domain (Cloudflare)
`.github/workflows/cloudflare.yml` lädt dieselbe Seite zu Cloudflare hoch, sobald die Repo-Secrets `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID` gesetzt sind.
1. Domain in Cloudflare aktiv haben (Nameserver zeigen auf Cloudflare).
2. `scripts/set-domain.sh <domain>`, dann Version, commit und push auf `main` und `test`. Ab dann laufen alte und neue Adresse nebeneinander.
3. Supabase, Authentication, URL Configuration: Site URL `https://<domain>/`, Redirect URLs zusätzlich `https://<domain>/` und `https://<domain>/test/`. Ist das Secret `ALLOWED_ORIGIN` gesetzt, anpassen.
4. Google Cloud, Branding: Startseite, Datenschutzlink und autorisierte Domain ändern. Die Weiterleitungs-URI bleibt.
5. Auf der neuen Adresse Anmeldung, Google und Passwort-Reset prüfen.
6. `scripts/set-domain.sh --redirect`, commit und push auf `main` und `test`. Die alte Adresse leitet dann nur noch weiter. Rückweg: `scripts/redirect-to.txt` löschen.

`.github/workflows/uptime.yml` ruft die Adresse aus `scripts/site-url.txt` regelmäßig auf und öffnet bei einem Ausfall ein Issue.

## Adminseite
`…/admin.html` zeigt Konten, Nutzung, KI-Kosten, Fehler und Wünsche. Zugriff hat nur, wer in `app_admins` steht und sich in zwei Schritten angemeldet hat. Beides prüft die Datenbank (`supabase/migrations/0006_admin.sql`, Test in `supabase/tests/admin_test.sql`).
- Zahlen kommen aus `admin_data`: KI-Läufe aus `ai_usage`, Funktionen und Fehler aus den Tageszählern `app_events` (gefüllt von `web/js/track.js`, nie mit Inhalten).
- Sperren läuft über die Edge Function `admin` und steht danach in `admin_log`.
- Handy mit der Authenticator-App verloren: im SQL Editor den Eintrag des Kontos in `auth.mfa_factors` löschen, dann fragt die Seite beim nächsten Anmelden neu.

## Job radar

Beim ersten Öffnen kommen die Fragen aus "Job search", erst mit gespeicherter Auswahl (`search.pick`) zeigt und sucht der Radar etwas. Danach liefert beim Öffnen die Funktion `radar` alle passenden Stellen aus der gemeinsamen Tabelle `shared_jobs` (Migration 0008), beste zuerst. Die Auswahl blendet aus, der CV sortiert nur. Bewertet wird per Skript (`jobmatch.ts`, feste Begriffe in `terms.ts`), die KI liest nur den CV, einmal je Fassung. Gespeichert wird eine Stelle erst, wenn jemand sie nimmt oder ausblendet, auf der Adminseite steht unter Usage, wie oft das je Stufe passiert. Neue Stellen holt `_shared/jobfeed.ts` höchstens alle vier Tage für alle über Apify, nur die neuesten und mit Kostengrenze je Lauf. Fachrichtungen, die Nutzer gewählt haben, bekommen dabei zusätzliche Suchtitel (`queryFor`). Jeder zweite Lauf sucht stattdessen nur bei großen Arbeitgebern (`employers.ts`). Firmen, deren Liste gratis gelesen wird, sind von der bezahlten Suche ausgenommen. Dazu liest `_shared/boardfeed.ts` die öffentlichen Stellenlisten vieler Firmen gratis direkt (SmartRecruiters, Personio, Recruitee, Greenhouse, Lever, Ashby, softgarden). Startliste in `boardlist.ts`, neue Firmen kommen aus der Apify-Suche von selbst dazu. Nötig sind das SQL und das Secret `APIFY_TOKEN`, ohne beides zeigt der Radar nur vorhandene Einträge.
Beanstandet eine Firma eine Anzeige: `update shared_jobs set gone_at = now(), facts = facts || '{"blocked":true}' where url = '…';` Sie kommt dann auch bei späteren Suchen nicht wieder.

## Dateien und PDF

Mit eigenem Brief bleiben dessen Sätze stehen (`features/letteradapt.js`). Der Code erkennt an Name und Ort der alten Firma, welche Sätze zur alten Bewerbung gehören, und nur diese schreibt Gemini neu, dazu höchstens einen im Werdegang. Nennt der Brief keine alte Firma, gibt es keinen eigenen Brief oder scheitert die Antwort, schreibt der Agent in `features/letteragent.js`.

Anschreiben, CV und PDFs liegen im privaten Bucket `files` (Migration 0009), Angaben dazu in den Dokumenten `files/<id>` (`features/ownfiles.js`). Den Text einer Word-Datei tauscht der Browser (`features/docx.js`), das Layout bleibt. PDFs macht Gotenberg auf Google Cloud Run (Dienst `pdf`, höchstens eine Instanz), erreichbar nur über die Function `pdf` mit Anmeldung und Tagesgrenze. Nötig ist das Secret `PDF_SECRET`, dasselbe Passwort wie auf Cloud Run. Ältere Bewerbungen bleiben in Google Drive und laufen weiter über die Function `google`.

## Pass

Drei Monate, 30 Bewerbungen, einmal 29,99 €. Regeln und Kostengrenzen in `_shared/passrules.ts`, Zählung in Migration 0010 (Test in `supabase/tests/paywall_test.sql`), Seite "Pass" in `web/js/passpage.js`. Das Secret `PAYWALL=on` schaltet die Bezahlschranke für alle ein. Ohne Secret gilt sie nur in der Testversion, dort mit Probekäufen ohne Geld, und auch dort erst, wenn Migration 0010 ausgeführt ist. Eine echte Bezahlung gibt es noch nicht. Tester bekommen einen Pass auf der Adminseite unter "Users".

## Stand
- [x] Datenmodell mit Row-Level-Security (`supabase/migrations/`), getestet mit `supabase/tests/rls_test.sql`
- [x] Edge Functions: `gemini` (Proxy), `save-gemini-key`, `manage-account` (Key, Daten, Konto löschen)
- [x] Anmeldung, Einrichtungsassistent und Einstellungen (Konto, Gemini-Key, Stellenprofil, Profil, Daten)
- [x] Datenadapter und Gemini-Adapter für den bestehenden Cockpit-Code
- [x] Hosting über GitHub Pages, installierbar als Handy-App
- [x] Gmail und Kalender über Google-Login (Code fertig, braucht die Google-Zugangsdaten, siehe unten)
- [x] Websuche für Briefings (Gemini mit Google-Suche, nutzt den Key des Nutzers)
- [ ] Eigener Mailversand (SMTP), bevor andere sich registrieren

## Einrichtung Supabase (einmalig, durch dich)
1. Projekt auf supabase.com anlegen. Unter Authentication, Providers die E-Mail-Anmeldung aktiv lassen.
2. SQL aus `supabase/migrations/0001_init.sql` im SQL Editor ausführen.
3. Werte in `web/config.js` eintragen (Project URL und anon key).
4. Geheimschlüssel für die Verschlüsselung erzeugen und als Secret setzen:
   ```bash
   openssl rand -base64 32
   supabase secrets set SECRETS_KEY=<ausgabe>
   ```
5. Functions deployen:
   ```bash
   supabase functions deploy gemini
   supabase functions deploy save-gemini-key
   ```

## Sicherheit
- Der Gemini-Key steht nie im Browser: Er geht einmal an `save-gemini-key`, wird mit AES-GCM
  verschlüsselt und nur von Edge Functions gelesen. Die Tabelle `user_secrets` hat keine Policy für Clients.
- Der `service_role`-Key bleibt in den Functions und wird nie ins Frontend geschrieben.

## Google einrichten (einmalig, Betreiber)
1. console.cloud.google.com: Projekt anlegen, APIs „Gmail API“, „Google Calendar API“, „Google Drive API“ und „Google Docs API“ aktivieren.
2. OAuth-Zustimmungsbildschirm: extern, Status „In Produktion“ (Testnutzer entfallen, ohne Google-Prüfung maximal 100 Nutzer, Startseite und Datenschutzlink sind Pflicht). Bereiche: `drive.file`, `gmail.readonly`, `gmail.compose`, `calendar.events.owned` (Zuordnung in `supabase/functions/_shared/scopes.ts`).
3. Zugangsdaten: OAuth-Client-ID, Typ „Webanwendung“, autorisierte Weiterleitungs-URI `https://<projekt>.supabase.co/functions/v1/google-auth-callback`.
4. Geheimnisse setzen: `npx supabase@latest secrets set GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… --project-ref <ref>`.
5. Deploy: `google`, `google-auth-start`, `google-auth-callback` (diese mit `--no-verify-jwt`), `manage-account`.

Im Status „Testing“ laufen die Google-Tokens nach 7 Tagen ab, in Produktion laut Googles Regeln nicht mehr. Ohne Google-Prüfung sehen Nutzer beim Verbinden eine Warnung. Die Bildanleitung dazu steht in `web/js/gguide.js`.

## Entwicklung
```bash
npm install
npm run dev          # Vite-Dev-Server auf http://localhost:5173 (liefert web/ aus)
npx playwright install chromium   # einmalig
npm run test:e2e     # Smoke-Tests, Supabase ist komplett gemockt
```
Die Tests berühren nie echte Daten. Das Deployment lädt weiterhin `web/` unverändert hoch.
