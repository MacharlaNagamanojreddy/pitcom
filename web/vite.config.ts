import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Builds straight into the Python package so `pitwall` serves it.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: "../pitwall/static", emptyOutDir: true, chunkSizeWarningLimit: 800 },
  server: { proxy: { "/api": "http://127.0.0.1:8765" } },
});
