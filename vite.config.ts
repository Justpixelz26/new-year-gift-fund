import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:8788" } },
  build: { target: "es2022", rollupOptions: { output: { manualChunks: (id: string) => (id.includes("node_modules/three") ? "three" : undefined) } } },
});
