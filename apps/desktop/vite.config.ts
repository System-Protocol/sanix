// Vite builds and serves the user interface.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Keep Tauri's messages visible in the terminal.
  clearScreen: false,
  // Tauri expects the dev server on a fixed port (see `devUrl` in tauri.conf.json).
  server: { port: 1420, strictPort: true },
});
