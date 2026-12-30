import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import webPackage from "./package.json";

export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_ACTIONS ? "/sold-out-manager/" : "/",
  define: { __APP_VERSION__: JSON.stringify(webPackage.version) },
  build: { outDir: "dist", emptyOutDir: true }
});
