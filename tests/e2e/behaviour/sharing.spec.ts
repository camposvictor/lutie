import { expect, FULL, test } from "../configurator.ts";

/** Links already out there. The codes are a public contract and must never change meaning. */
const SHARED = [
  {
    title: "the reference guitar",
    code: "1.00.6-1.011",
    guitar:
      "Guitarra Stratocaster, primária Vermelho e secundária Branco, corpo sólido, headstock Stratocaster, botões: cor dos detalhes, com whammy bar, sem nome",
    price: 1130,
    onRequest: false,
  },
  {
    title: "colours per part and game-coloured buttons",
    code: "1.11.1-1.111.20-30-40-50-b0",
    guitar:
      "Guitarra XPlorer, primária Branco e secundária Branco, corpo sólido, headstock XPlorer, botões: cinco cores do jogo, com whammy bar, sem nome",
    price: 1130,
    onRequest: true,
  },
  {
    title: "a hollow body with the LED off",
    code: "1.44.4-7.3001",
    guitar:
      "Guitarra Machado Marceline, primária Roxo Escuro e secundária Laranja, corpo vazado, headstock Machado Marceline, botões: translúcidos com led, sem whammy bar, sem nome",
    price: 1120,
    onRequest: false,
  },
  {
    title: "a body without headstock",
    code: "1.2x.a-b.011",
    guitar:
      "Guitarra Les Paul, primária Verde Militar e secundária Verde Menta, corpo sólido, sem headstock, botões: cor dos detalhes, com whammy bar, sem nome",
    price: 1030,
    onRequest: false,
  },
  {
    title: "a free colour, own-coloured buttons and an engraved name",
    code: "1.31.ff8800-d.211.c8-d1.Sm_Do28",
    guitar:
      "Guitarra Warlock, primária Cor livre #FF8800 e secundária Azul Escuro, corpo sólido, headstock XPlorer, botões: cor própria, com whammy bar, nome João",
    price: 1134,
    onRequest: true,
  },
  {
    title: "a solid cavaquinho",
    code: "1.44.e-2.0102",
    guitar:
      "Cavaquinho Machado Marceline, primária Azul Claro e secundária Cinza, corpo sólido, headstock Machado Marceline, botões: cor dos detalhes, sem whammy bar, sem nome",
    price: 850,
    onRequest: false,
  },
  {
    title: "a hollow cavaquinho with a mixed headstock",
    code: "1.31.3-9.3103",
    guitar:
      "Cavaquinho Warlock, primária Rosa Pink e secundária Verde Abacate, corpo vazado, headstock XPlorer, botões: translúcidos com led, sem whammy bar, sem nome",
    price: 820,
    onRequest: false,
  },
] as const;

for (const { title, code, guitar, price, onRequest } of SHARED)
  test(`a shared link opens ${title}, and is written back identically`, async ({ app }) => {
    await app.open(code);
    await expect(app.canvas).toHaveAccessibleName(guitar);
    await app.expectPrice(price, onRequest ? "+ itens a consultar" : "preço estimado");
    await app.expectCode(code);
    // Any change rewrites the address; undoing it must produce the very same text.
    await app.goTo("Headstock");
    await app.option("Headstock", "Les Paul").click();
    await expect.poll(() => new URL(app.page.url()).hash).not.toBe(`#g=${code}`);
    await app.undo().click();
    await app.expectCode(code);
    await expect(app.canvas).toHaveAccessibleName(guitar);
  });

test("the discontinued solid guitar without whammy opens with one", async ({ app }) => {
  await app.open("1.00.6-1.010");
  await app.expectGuitar("corpo sólido", "com whammy bar");
  await app.expectPrice(1130, "preço estimado");
});

test("the full customization survives sharing", async ({ app, page, context, isMobile }) => {
  test.skip(isMobile, "sharing opens the system sheet");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await app.open("1.00.6-1.011.b5", FULL);
  await app.finish();
  await app.summary.getByRole("button", { name: "Compartilhar a guitarra" }).click();
  await expect(page.getByText("Link copiado")).toBeVisible();
  const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  expect(link.search + link.hash).toBe(`${FULL}#g=1.00.6-1.011.b5`);
});

test("a link pasted in the same tab replaces the guitar and can be undone", async ({
  app,
  page,
}) => {
  await app.open();
  await page.goto("./#g=1.00.6-1.011");
  await app.expectGuitar("Guitarra Stratocaster, primária Vermelho");
  await app.undo().click();
  await app.expectGuitar("Guitarra Les Paul, primária Preto");
});

for (const [title, code] of [
  ["an invalid link", "9.zz.nope"],
  ["a link to a body this site does not have", "1.52.6-1.011"],
] as const)
  test(`${title} opens the default guitar with a warning`, async ({ app, page }) => {
    await app.open(code);
    const warning = page.getByText(
      "Este link não é válido ou é antigo. Abrimos a guitarra padrão.",
    );
    await expect(warning).toBeVisible();
    await app.expectGuitar("Guitarra Les Paul, primária Preto");
    await page.getByRole("button", { name: "Fechar aviso" }).click();
    await expect(warning).toHaveCount(0);
  });

test("an invalid link pasted in the same tab keeps the guitar", async ({ app, page }) => {
  await app.open("1.00.6-1.011");
  await page.goto("./#g=1.00.6-1.999");
  await expect(
    page.getByText("Este link não é válido ou é antigo. Mantivemos a sua guitarra."),
  ).toBeVisible();
  await app.expectGuitar("Guitarra Stratocaster, primária Vermelho");
  await app.expectCode("1.00.6-1.011");
});

test("reloading, and coming back without the link, keep the guitar", async ({ app, page }) => {
  await app.open();
  await app.option("Formato do corpo", "Warlock").click();
  await app.expectCode("1.32.0-c.311");
  await page.reload();
  await app.ready();
  await app.expectGuitar("Guitarra Warlock");

  await page.goto("about:blank");
  await app.open();
  expect(new URL(page.url()).hash).toBe("");
  await app.expectGuitar("Guitarra Warlock");
});

test("a guitar saved by an earlier version of the site is still there", async ({ app, page }) => {
  // The key is in the browsers of whoever has already used the site.
  await page.addInitScript(() => localStorage.setItem("polybar:design", "1.33.7-0.111..Um9jaw"));
  await app.open();
  await app.expectGuitar("Guitarra Warlock, primária Laranja e secundária Preto", "nome Rock");
});
