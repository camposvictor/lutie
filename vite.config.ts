import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { publicSite } from "./vite.publish.ts";
import { licenseNotices, preloadScene } from "./vite.shared.ts";

export default defineConfig({
  base: "./",
  plugins: [react(), preloadScene(), licenseNotices(), publicSite(process.env.SITE_URL)],
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "pipeline/**/*.test.ts", "*.test.ts"],
  },
});
