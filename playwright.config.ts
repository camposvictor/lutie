/**
 * End-to-end safety net. It drives a production build, never the dev server.
 *
 *   E2E_DIST             the site, from `pnpm build` (default: dist)
 *   E2E_SHOP_DIST        the made-up shop of tests/shop, from `pnpm build:shop` (default: dist-shop)
 *   E2E_PORT             port for the site; the shop takes the next one (default: 4180)
 *   VISUAL_BASELINE_DIR  reference screenshots (default: test-results/baseline)
 *
 * Projects, each with -desktop and -mobile: `behaviour` drives the shop, which has prices and its
 * own model, brand and final action; `site` checks what is different without them; `visual`
 * compares the site's screens.
 * References are only written with `--update-snapshots=all`; a missing one is a failure.
 */
import { resolve } from "node:path";
import { defineConfig, type PlaywrightTestOptions } from "@playwright/test";

const { env } = process;
const port = Number(env.E2E_PORT ?? 4180);
const folders = {
  site: resolve(import.meta.dirname, env.E2E_DIST ?? "dist"),
  shop: resolve(import.meta.dirname, env.E2E_SHOP_DIST ?? "dist-shop"),
};
const siteURL = `http://127.0.0.1:${port}/`;
const shopURL = `http://127.0.0.1:${port + 1}/`;
const baselines = resolve(env.VISUAL_BASELINE_DIR ?? "test-results/baseline");

const desktop: Partial<PlaywrightTestOptions> = { viewport: { width: 1440, height: 900 } };
const mobile: Partial<PlaywrightTestOptions> = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
};
const behaviour = { testMatch: "behaviour/*.spec.ts" };
const site = { testMatch: "site/*.spec.ts" };
const visual = { testMatch: "visual/*.spec.ts" };

export default defineConfig({
  testDir: "tests/e2e",
  // By port, so that two runs at once do not erase each other's evidence.
  outputDir: `test-results/${port}`,
  snapshotPathTemplate: `${baselines}/{projectName}/{arg}{ext}`,
  updateSnapshots: "none",
  fullyParallel: true,
  // Software rendering takes several cores per page: on 8 cores, more than two pages starve.
  workers: 2,
  retries: 0,
  forbidOnly: Boolean(env.CI),
  // Generous on purpose: a busy machine is slow, not wrong.
  timeout: 240_000,
  reporter: [["list"]],
  expect: {
    timeout: 45_000,
    toHaveScreenshot: {
      // Software rendering repeats to the last bit, except for one level out of 255 in a few pixels
      // behind the summary. This accepts one level, not two, and not a single pixel beyond that.
      threshold: 0.005,
      maxDiffPixels: 0,
    },
  },
  use: {
    baseURL: siteURL,
    channel: "chrome",
    headless: true,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    colorScheme: "light",
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader"] },
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "behaviour-desktop", ...behaviour, use: { ...desktop, baseURL: shopURL } },
    { name: "behaviour-mobile", ...behaviour, use: { ...mobile, baseURL: shopURL } },
    { name: "site-desktop", ...site, use: desktop },
    { name: "site-mobile", ...site, use: mobile },
    { name: "visual-desktop", ...visual, use: desktop },
    { name: "visual-mobile", ...visual, use: mobile },
  ],
  webServer: [
    [folders.site, port, siteURL] as const,
    [folders.shop, port + 1, shopURL] as const,
  ].map(([folder, folderPort, url]) => ({
    command: `node tests/e2e/serve.ts "${folder}" ${folderPort}`,
    url,
    // Never test whatever build happens to be on the port already.
    reuseExistingServer: false,
  })),
});
