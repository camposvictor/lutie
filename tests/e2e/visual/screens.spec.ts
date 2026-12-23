/**
 * Full-page references of the states that matter. They live outside the repository: see
 * VISUAL_BASELINE_DIR in playwright.config.ts.
 */
import { expect, FULL, test, type Configurator, type Step } from "../configurator.ts";

interface Screen {
  name: string;
  /** Shared link that opens the guitar; none for the default one. */
  code?: string;
  step?: Step;
  /** Pixels that vary between runs of one same build. None unless measured. */
  unstablePixels?: number;
  /** Anything beyond opening the step. */
  arrange?: (app: Configurator) => Promise<void>;
}

const openPart = (part: RegExp) => (app: Configurator) =>
  app.option("Peças da guitarra", part).click();
const showBack = (app: Configurator) => app.page.getByRole("button", { name: "Ver verso" }).click();
const finish = async (app: Configurator) => {
  await app.stageReady();
  await app.finish();
};

const SCREENS: readonly Screen[] = [
  { name: "01-les-paul-led-default" },
  { name: "02-stratocaster-body-step", code: "1.00.6-1.011" },
  {
    name: "03-xplorer-notes-part-colours-parts-step",
    code: "1.11.1-1.111.20-30-40-50-b0",
    step: "Peças",
  },
  { name: "04-warlock-colours-step", code: "1.33.6-0.311", step: "Cores" },
  { name: "05-marceline-hollow-front-step", code: "1.44.4-7.3101", step: "Corpo" },
  { name: "06-les-paul-no-headstock-headstock-step", code: "1.2x.a-b.011", step: "Headstock" },
  { name: "07-xplorer-engraved-name-step", code: "1.11.d-8.011..Sm_Do28", step: "Nome" },
  { name: "08-marceline-notes-buttons-step", code: "1.44.e-1.111", step: "Botões" },
  { name: "09-les-paul-led-off-buttons-step", code: "1.22.0-c.301", step: "Botões" },
  { name: "10-warlock-own-buttons-step", code: "1.33.2-3.211.c8", step: "Botões" },
  { name: "11-cavaquinho-solid", code: "1.22.b-5.0102" },
  { name: "12-cavaquinho-hollow-led", code: "1.00.3-9.3103", step: "Corpo" },
  { name: "13-stratocaster-back", code: "1.00.6-1.011.38-50", arrange: showBack },
  {
    name: "14-one-part-open-free-colour",
    code: "1.44.ff8800-d.011.07-29",
    step: "Peças",
    arrange: openPart(/^Frente do braço/),
  },
  {
    name: "15-examples",
    code: "1.00.6-1.011",
    // One pixel on the edge of the "Peças" drawing, on desktop.
    unstablePixels: 1,
    arrange: (app) => app.page.getByRole("button", { name: "Exemplos" }).click(),
  },
  { name: "16-summary-guitar", code: "1.33.6-0.311..Um9jaw", arrange: finish },
  { name: "17-summary-cavaquinho", code: "1.44.1-0.1102.07", arrange: finish },
];

for (const { name, code, step, unstablePixels = 0, arrange } of SCREENS)
  test(name, async ({ app, page }) => {
    await app.open(code, step === "Peças" ? FULL : "");
    if (step) await app.goTo(step);
    await arrange?.(app);
    // Away from anything that reacts to the mouse.
    await page.mouse.move(1, 1);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    // Takes shots until two in a row are identical, so any easing left over has ended.
    await expect(page).toHaveScreenshot(`${name}.png`, {
      fullPage: true,
      timeout: 90_000,
      maxDiffPixels: unstablePixels,
    });
  });
