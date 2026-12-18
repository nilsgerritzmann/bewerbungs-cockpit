# Bewerbungs-Cockpit als Web-App

Statisches Frontend (`web/`) mit Supabase für Konten und Daten. KI über Gemini mit dem
eigenen kostenlosen Key jedes Nutzers. Gmail und Kalender über Google-Login.

## Online
Die App liegt als statische Seite auf GitHub Pages (Ordner `web/`, Deployment per Action bei jedem Push auf `main`).
Daten und Konten liegen in Supabase. Auf dem Handy: Seite öffnen, dann "Zum Home-Bildschirm" (iPhone, Safari) bzw. "App installieren" (Android, Chrome).

## Stand
- [x] Datenmodell mit Row-Level-Security (`supabase/migrations/`), getestet mit `supabase/tests/rls_test.sql`
- [x] Edge Functions: `gemini` (Proxy), `save-gemini-key`, `manage-account` (Key, Daten, Konto löschen)
- [x] Anmeldung, Einrichtungsassistent und Einstellungen (Konto, Gemini-Key, Stellenprofil, Profil, Daten)
- [x] Datenadapter und Gemini-Adapter für den bestehenden Cockpit-Code
- [x] Hosting über GitHub Pages, installierbar als Handy-App
- [ ] Gmail und Kalender über Google-Login (OAuth als Edge Functions)
- [ ] Websuche für Briefings (Gemini mit Google-Suche)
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
