import globals from "globals";

// Fängt vor allem Zugriffe auf undeklarierte Variablen, die im strikten Modul-Modus brechen.
export default [
  {
    files: ["web/js/**/*.js"],
    languageOptions: { ecmaVersion: 2023, sourceType: "module", globals: { ...globals.browser, cockpit: "writable", claude: "readonly" } },
    rules: { "no-undef": "error", "no-redeclare": "error", "no-dupe-args": "error", "no-dupe-keys": "error" },
  },
];
