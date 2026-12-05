import { defineConfig } from "vite";

export default defineConfig({
  base: "./", // relative paths: works on Netlify, sub-paths and inside a Wix iframe
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
} as never);
