import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  root: path.resolve(__dirname, ".."),
  publicDir: "public",

  // Forward frontend API and uploaded media requests to the local PHP backend.
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },

      // Serve uploaded certificate logos and backgrounds through Vite.
      "/uploads": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },

  // Production build configuration.
  build: {
    outDir: "dist",
  },

  // Resolve project imports.
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "../src"),
    },
  },

  // Existing PostCSS configuration.
  css: {
    postcss: path.resolve(__dirname, "postcss.config.cjs"),
  },
});
