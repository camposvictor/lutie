/** What only the site itself has: no prices, any color, and the summary to take along. */
import { expect, STEPS, test } from "../configurator.ts";

const CODE = "1.33.6-0.311..Um9jaw";
const PRICE_WORDS = /R\$|preço|a consultar|incluso|barat|Soma |Total/i;

test("never mentions prices, on any step or in the summary", async ({ app, page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await app.open("1.33.6-0.111.2b-b5");
  await expect(app.header).toContainText("Lutiê");
  const body = page.locator("body");
  for (const step of [...STEPS, "Peças"] as const) {
    await app.goTo(step);
    await expect(body, step).not.toContainText(PRICE_WORDS);
  }
  await app.goTo("Headstock");
  await app.option("Headstock", "Sem headstock").click();
  await expect(body).not.toContainText(PRICE_WORDS);
  await app.header.getByRole("button", { name: "Exemplos" }).click();
  await expect(body).not.toContainText(PRICE_WORDS);

  await app.finish();
  await expect(app.summary.getByRole("heading")).toHaveText("Esta é a sua.");
  await expect(body).not.toContainText(PRICE_WORDS);
  await app.summary.getByRole("button", { name: "Copiar resumo" }).click();
  await expect(page.getByText("Resumo copiado, com o link")).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/^Guitarra Lutiê\n/);
  expect(text).not.toMatch(PRICE_WORDS);
  await app.openDetails();
  await app.expectSummaryLine("Frente do corpo", "Vermelho");
  await expect(body).not.toContainText(PRICE_WORDS);
});

test("has any color on any part, without a special address", async ({ app }) => {
  await app.open(CODE);
  await app.goTo("Peças");
  await app.option("Peças da guitarra", "Frente do braço").click();
  await app.option("Cor de: Frente do braço", "Laranja").click();
  await app.expectCode("1.33.6-0.311.27.Um9jaw");
});

test("opens the part touched on the 3D guitar", async ({ app, page, isMobile }) => {
  await app.open("1.22.0-c.311");
  // Upper half of the Les Paul body, clear of the controls.
  await (isMobile ? page.touchscreen.tap(100, 425) : page.mouse.click(300, 400));
  await app.expectStep("Peças");
  await expect(app.title.getByRole("heading")).toHaveText("Frente do corpo");
});

test("downloads the picture from the final screen", async ({ app, page }) => {
  await app.open(CODE);
  await app.finish();
  await expect(app.summary.getByRole("heading")).toHaveText("Pronta, e com o seu nome.");
  const download = page.waitForEvent("download");
  await app.summary.getByRole("button", { name: "Baixar imagem" }).click();
  expect((await download).suggestedFilename()).toBe("guitarra-lutie.png");
});

test("a link to an example opens the list with it marked", async ({ app }) => {
  await app.open("1.44.0-1.011");
  await expect(app.title.getByRole("heading")).toHaveText("Fraque");
  await expect(app.option("Exemplos prontos", /^Fraque/)).toHaveAttribute("aria-pressed", "true");
  await expect(app.option("Exemplos prontos", /^Fraque/)).toBeInViewport();
});

test("carries its own name and the licenses of what it uses", async ({ app, page }) => {
  await app.open();
  await expect(page).toHaveTitle("Lutiê | Monte sua guitarra em 3D");
  const licenses = await page.request.get("./third-party-licenses.txt");
  expect(await licenses.text()).toContain("three.js authors");
  expect((await page.request.get("./models/LICENSE.txt")).ok()).toBe(true);
});

test("opens on the black and white XPlorer with the colors of the game", async ({ app }) => {
  await app.open();
  await app.expectStep("Corpo");
  await app.expectGuitar("Guitarra XPlorer, primária Branco e secundária Preto", "cinco cores");
});
