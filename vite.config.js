import { defineConfig } from "vite";

// Phase 1: Vite dient nur als Dev-Server. Die App wird unverändert aus web/ geladen.
// Das Deployment (GitHub Pages) lädt weiterhin web/ direkt hoch, siehe .github/workflows/pages.yml.
export default defineConfig({
  root: "web",
  server: { port: 5173, strictPort: true },
  build: { outDir: "../dist", emptyOutDir: true },
});
