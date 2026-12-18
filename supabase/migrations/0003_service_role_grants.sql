-- Dieses Projekt vergibt Tabellenrechte nicht automatisch (siehe 0002_grants.sql).
-- Die Edge Functions laufen als service_role und brauchen Zugriff auf die Geheimnisse und die Dokumente
-- (Gemini-Key speichern, Google-Tokens speichern, Konto und Daten löschen).
-- service_role ist nur serverseitig erreichbar. Der Browser bekommt weiterhin keinen Zugriff auf user_secrets.
grant select, insert, update, delete on public.user_secrets to service_role;
grant select, insert, update, delete on public.documents to service_role;
