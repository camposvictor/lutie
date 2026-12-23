/** The site follows the visitor's language; a shop stays in its own (see src/state/languageChoice). */
import { expect, test } from "../configurator.ts";

const CODE = "1.33.6-0.311.2b-b5.Um9jaw";
/** Words and letters that only show up when a sentence was left without translation. */
const PORTUGUESE = /[ãõç]|\b(Cor|Corpo|Cores|Peças?|Botões|Nome|Voltar|Sem|Com|braço|sua|uma)\b/;
const NAV = {
  en: { label: "Steps", steps: ["Body", "Headstock", "Colors", "Parts", "Frets", "Name"] },
  es: { label: "Pasos", steps: ["Cuerpo", "Pala", "Colores", "Piezas", "Botones", "Nombre"] },
};

for (const [language, { label, steps }] of Object.entries(NAV))
  test(`has no Portuguese left in "${language}"`, async ({ app, page }) => {
    await page.goto(`./?lang=${language}#g=${CODE}`);
    const nav = page.getByRole("navigation", { name: label });
    await expect(nav).toBeVisible({ timeout: 90_000 });
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    const readPage = () =>
      page.evaluate(() => {
        const attributes = ["aria-label", "title", "placeholder"];
        const labels = [...document.querySelectorAll("#root *")]
          // Each language is listed under its own name.
          .filter((el) => el.tagName !== "OPTION")
          .flatMap((el) => attributes.map((name) => el.getAttribute(name) ?? ""));
        return [document.title, document.body.innerText, ...labels].filter(Boolean).join("\n");
      });
    const check = async (where: string) =>
      expect((await readPage()).replaceAll("Português", ""), where).not.toMatch(PORTUGUESE);
    for (const step of steps) {
      await nav.getByRole("button", { name: step, exact: true }).click();
      await check(step);
    }
    await page.getByRole("button", { name: /^(Examples|Ejemplos)$/ }).click();
    await check("examples");
    await page.getByRole("button", { name: /^(Finish|Finalizar)$/ }).click();
    const details = page.getByRole("button", { name: /^(See details|Ver detalles)$/ });
    await expect(details).toBeVisible();
    await app.settle();
    await check("final screen");
    await details.click();
    await check("details");
  });

test("switches while editing, keeps the guitar and remembers the choice", async ({ app, page }) => {
  await app.open("1.33.6-0.311");
  await app.goTo("Cores");
  await app.header.getByLabel("Idioma").selectOption("en");
  const nav = page.getByRole("navigation", { name: "Steps" });
  await expect(nav.getByRole("button", { name: "Colors", exact: true })).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect(page).toHaveTitle("Lutiê | Build your guitar in 3D");
  await expect(
    page.getByRole("region", { name: "Your guitar in 3D" }).getByRole("img"),
  ).toHaveAccessibleName(/^Warlock Guitar/);
  await app.expectCode("1.33.6-0.311");
  await page.reload();
  await expect(nav).toBeVisible({ timeout: 90_000 });
});

test.describe("a visitor whose language the site does not have", () => {
  test.use({ locale: "fr-FR" });
  test("gets English", async ({ page, app }) => {
    await page.goto("./");
    await expect(page.getByRole("navigation", { name: "Steps" })).toBeVisible({ timeout: 90_000 });
    await app.settle();
  });
});
