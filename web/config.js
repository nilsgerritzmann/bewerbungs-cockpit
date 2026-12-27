// Öffentliche Werte aus Supabase: Project Settings, API. Der anon-Key darf im Browser stehen,
// die Sicherheit kommt von den Row-Level-Security-Regeln. NIE den service_role-Key hier eintragen.
export const SUPABASE_URL = "https://ntunbjyfpvtfbyzttvog.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_Pf06YXb65Dvrz-vilEC2fg_YkrpGLrI";

// Captcha (Cloudflare Turnstile) bei Anmeldung, Registrierung und "Forgot password". Der Site Key ist öffentlich.
// Leer = aus. Erst hier eintragen und veröffentlichen, danach in Supabase unter Authentication, Attack Protection
// das Captcha mit dem Secret Key einschalten. Andersherum kann sich niemand mehr anmelden.
export const CAPTCHA_SITE_KEY = "";
