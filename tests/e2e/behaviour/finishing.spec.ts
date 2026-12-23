import { readFile } from "node:fs/promises";
import { expect, test } from "../configurator.ts";

const CODE = "1.33.6-0.311..Um9jaw";

test("the summary lists the guitar and its price, and browser Back returns to editing", async ({
  app,
  page,
}) => {
  await app.open(CODE);
  await app.goTo("Cores");
  await app.finish();
  await expect(app.summary.getByRole("heading")).toHaveText("Faça o seu pedido");
  await expect(app.summary.getByText("R$ 1154", { exact: true })).toBeVisible();
  await expect(app.summary.getByText(`Pedido ${CODE}, total 1154`)).toBeVisible();
  await app.openDetails();
  for (const [term, value] of [
    ["Corpo", "Warlock, sólido com whammy bar"],
    ["Headstock", "Warlock"],
    ["Cores", "Vermelho e Preto"],
    ["Botões", "Com LED"],
    ["Nome", "Rock"],
    ["Guitarra", "R$ 1000"],
    ["Headstock", "+ R$ 100"],
    ["LED nos botões", "+ R$ 20"],
    ["Corpo sólido com whammy bar", "+ R$ 30"],
    ["Nome no braço", "+ R$ 4"],
  ] as const)
    await app.expectSummaryLine(term, value);
  await expect(app.summary.getByText("Total estimado, sem frete")).toBeVisible();
  await expect(app.summary.getByText("R$ 1154", { exact: true })).toBeVisible();
  await expect(app.steps).toHaveCount(0);
  await app.summary.getByRole("button", { name: "Voltar ao pedido" }).click();
  await expect(app.summary.getByRole("heading")).toHaveText("Faça o seu pedido");

  await page.goBack();
  await app.expectStep("Cores");
  await expect(app.summary).toHaveCount(0);
  await app.expectCode(CODE);
  await app.expectGuitar("Guitarra Warlock", "nome Rock");

  await app.settle();
  await page.goForward();
  await app.expectSummary();
  await page.getByRole("button", { name: "Voltar e mudar" }).click();
  await app.expectStep("Cores");
  await app.option("Cor de: Cor principal", "Lilás").click();
  await app.expectGuitar("primária Lilás");
});

test("items without a listed price appear as such", async ({ app }) => {
  await app.open("1.44.1-0.1102");
  await app.finish();
  await app.openDetails();
  await app.expectSummaryLine("Modelo", "Cavaquinho, braço curto");
  await app.expectSummaryLine("Corpo", "Machado Marceline, sólido");
  await app.expectSummaryLine("Botões em cinco cores", "a consultar");
  await expect(app.summary.getByText("Sem frete, a partir de")).toBeVisible();
  await expect(app.summary.getByText("R$ 850", { exact: true })).toBeVisible();
});

test("plays the presentation with motion on, and it can be skipped", async ({ app, page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await app.open(CODE);
  await app.finishButton().click();
  const skip = page.getByRole("button", { name: "Pular" });
  await expect(skip).toBeVisible();
  // A second click right after Finalizar is deliberately ignored.
  await expect(async () => {
    if (await skip.isVisible()) await skip.click({ timeout: 1000 });
    await expect(skip).toHaveCount(0, { timeout: 500 });
  }).toPass();
  await app.expectSummary();
  await page.goBack();
  await app.expectStep("Corpo");
  await expect(app.summary).toHaveCount(0);

  // Now all the way through, without skipping.
  await app.finishButton().click();
  await expect(skip).toBeVisible();
  await expect(skip).toHaveCount(0, { timeout: 90_000 });
  await app.expectSummary();
});

test("copies the summary and the link", async ({ app, page, context, isMobile }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await app.open(CODE);
  await app.finish();
  await app.openDetails();
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await app.summary.getByRole("button", { name: "Copiar resumo" }).click();
  await expect(page.getByText("Resumo copiado, com preço e link")).toBeVisible();
  const text = await clipboard();
  expect(text).toContain(
    "Guitarra Loja de Teste\nModelo: Guitarra\nCorpo: Warlock\nTipo de corpo: Sólido",
  );
  expect(text).toContain("Frente do corpo: Vermelho");
  expect(text).toContain("Total: R$ 1154, sem frete");
  expect(text.trim().endsWith(`#g=${CODE}`)).toBe(true);

  // On touch screens, sharing opens the system sheet, which has no headless equivalent.
  if (isMobile) return;
  await app.summary.getByRole("button", { name: "Compartilhar", exact: true }).click();
  await expect(page.getByText("Link copiado")).toBeVisible();
  expect(new URL(await clipboard()).hash).toBe(`#g=${CODE}`);
});

test("downloads the picture of the guitar", async ({ app, page }) => {
  await app.open(CODE);
  await app.finish();
  await app.openDetails();
  const download = page.waitForEvent("download");
  await app.summary.getByRole("button", { name: "Baixar imagem" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("guitarra-de-teste.png");
  const image = await readFile(await file.path());
  expect(image.subarray(1, 4).toString()).toBe("PNG");
  // A blank picture of this size compresses to a few kB.
  expect(image.length).toBeGreaterThan(200_000);
});
