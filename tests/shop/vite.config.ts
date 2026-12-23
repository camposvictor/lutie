import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { layeredPublic, licenseNotices, preloadScene } from "../../vite.shared.ts";

export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  publicDir: false,
  build: { outDir: resolve(import.meta.dirname, "../../dist-shop"), emptyOutDir: true },
  plugins: [react(), layeredPublic(["../../public", "public"]), preloadScene(), licenseNotices()],
});
