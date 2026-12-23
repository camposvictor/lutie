import { expect, FULL, STEPS, test } from "../configurator.ts";

const DEFAULT_CODE = "1.22.0-c.311";

test("opens the default guitar with a clean console and network", async ({ app, page }) => {
  await app.open();
  await expect(page).toHaveTitle("Loja de Teste");
  await app.expectGuitar(
    "Guitarra Les Paul, primária Preto e secundária Verde Água",
    "corpo sólido, headstock Les Paul, botões: translúcidos com led, com whammy bar, sem nome",
  );
  await app.expectPrice(1150, "preço estimado");
  await expect(app.title.getByRole("heading")).toHaveText("Les Paul");
  await app.expectStep("Corpo");
});

test("changes the body and keeps the headstock", async ({ app }) => {
  await app.open();
  for (const [option, name, code] of [
    ["Stratocaster", "Stratocaster", "1.02.0-c.311"],
    ["XPlorer", "XPlorer", "1.12.0-c.311"],
    ["Warlock", "Warlock", "1.32.0-c.311"],
    ["Marceline", "Machado Marceline", "1.42.0-c.311"],
  ] as const) {
    await app.option("Formato do corpo", option).click();
    await expect(app.option("Formato do corpo", option)).toHaveAttribute("aria-pressed", "true");
    await expect(app.title.getByRole("heading")).toHaveText(name);
    await app.expectGuitar(`Guitarra ${name}, primária`, "headstock Les Paul");
    await app.expectCode(code);
  }
  await app.ready();
});

test("removes and swaps the headstock", async ({ app }) => {
  await app.open();
  await app.goTo("Headstock");
  await app.option("Headstock", "Sem headstock").click();
  await app.expectGuitar("sem headstock");
  await app.expectPrice(1050, "preço estimado");
  await app.expectCode("1.2x.0-c.311");
  await app.option("Headstock", "Warlock").click();
  await app.expectGuitar("Guitarra Les Paul", "headstock Warlock");
  await app.expectPrice(1150, "preço estimado");
  await app.expectCode("1.23.0-c.311");
});

test("paints the primary and the secondary colour", async ({ app, page }) => {
  await app.open();
  await app.goTo("Cores");
  await app.option("Cor de: Cor principal", "Vermelho").click();
  await app.expectGuitar("primária Vermelho e secundária Verde Água");
  await app.option("O que pintar", "Detalhes").click();
  await expect(app.title.getByRole("heading")).toHaveText("Cor dos detalhes");
  await app.option("Cor de: Cor dos detalhes", "Amarelo").click();
  await app.expectGuitar("primária Vermelho e secundária Amarelo");
  await app.expectCode("1.22.6-8.311");

  // Only the chart's colours can be made.
  await expect(app.options.getByLabel(/^Outra cor/)).toHaveCount(0);
  await app.expectPrice(1150, "preço estimado");
  await expect(page.getByRole("status").filter({ hasText: "peça" })).toHaveCount(0);
});

test("the full customization has the whole chart per part", async ({ app }) => {
  await app.open("1.22.6-8.311", FULL);
  await app.goTo("Cores");
  await expect(app.options.getByLabel(/^Outra cor/)).toHaveCount(0);
  await app.goTo("Peças");
  await app.option("Peças da guitarra", "Frente do braço").click();
  await app.option("Cor de: Frente do braço", "Laranja").click();
  await expect(app.title).toContainText("Cor própria, preço a consultar.");
  await app.expectPrice(1150, "+ itens a consultar");
  await app.expectCode("1.22.6-8.311.27");
  await app.goTo("Botões");
  await app.option("Botões do braço", /^Outra cor/).click();
  await app.option("Cor de: Botões do braço", "Lilás").click();
  await app.expectGuitar("botões: cor própria");
});

test("parts are not an option outside the full customization", async ({ app }) => {
  await app.open("1.22.0-c.311.2c");
  await expect(app.step("Peças")).toHaveCount(0);
  await app.goTo("Cores");
  await expect(app.options.getByText("1 peça com a cor trocada.")).toBeVisible();
  await app.options.getByRole("button", { name: "Voltar às cores de origem" }).click();
  await expect(app.options.getByText("As peças voltaram às cores de origem.")).toBeVisible();
  await app.expectCode(DEFAULT_CODE);
});

test("undoes and redoes with the buttons", async ({ app, isMobile }) => {
  await app.open();
  // On phones the pair only shows up when there is something to undo.
  for (const button of [app.undo(), app.redo()]) {
    if (isMobile) await expect(button).toBeHidden();
    else await expect(button).toBeDisabled();
  }
  await app.option("Formato do corpo", "Warlock").click();
  await app.goTo("Cores");
  await app.option("Cor de: Cor principal", "Vermelho").click();
  await app.expectGuitar("Guitarra Warlock, primária Vermelho");
  await app.undo().click();
  await app.expectGuitar("Guitarra Warlock, primária Preto");
  await app.undo().click();
  await app.expectGuitar("Guitarra Les Paul, primária Preto");
  await expect(app.undo()).toBeDisabled();
  await app.redo().click();
  await app.redo().click();
  await app.expectGuitar("Guitarra Warlock, primária Vermelho");
  await expect(app.redo()).toBeDisabled();
  await app.expectCode("1.32.6-c.311");
});

test("undoes with Ctrl+Z and redoes with Ctrl+Shift+Z", async ({ app, page }) => {
  await app.open();
  await app.option("Formato do corpo", "XPlorer").click();
  await app.expectGuitar("Guitarra XPlorer");
  await page.keyboard.press("Control+z");
  await app.expectGuitar("Guitarra Les Paul");
  await page.keyboard.press("Control+Shift+z");
  await app.expectGuitar("Guitarra XPlorer");
});

test("opens each step with its number key", async ({ app, page }) => {
  await app.open();
  const headings = ["Les Paul", "Headstock Les Paul", "Cor principal", "Com LED"];
  // From the last to the first, so that every key has something to change.
  for (const [index, step] of [...STEPS.entries()].reverse()) {
    await page.keyboard.press(String(index + 1));
    await app.expectStep(step);
    if (step === "Nome") await expect(app.nameField).toBeVisible();
    else await expect(app.title.getByRole("heading")).toHaveText(headings[index]!);
  }
});

test("engraves the typed name, up to 15 letters", async ({ app, page }) => {
  await app.open();
  await app.goTo("Nome");
  await app.nameField.pressSequentially("Ana 7");
  await app.expectGuitar("nome Ana 7");
  await expect(app.title).toContainText("5 de 15 letras.");
  await app.expectPrice(1154, "preço estimado");
  await app.expectCode("1.22.0-c.311..QW5hIDc");
  // Digits typed in the field are text, not step shortcuts.
  await app.expectStep("Nome");

  await app.nameField.fill("João da Conceição Neto");
  await expect(app.nameField).toHaveValue("João da Conceiç");
  await app.nameField.fill("");
  await app.expectGuitar("sem nome");
  await app.expectPrice(1150, "preço estimado");
  await page.keyboard.press("Enter");
  await expect(app.nameField).not.toBeFocused();
});

test("turns the LED off and on, and swaps it for other buttons", async ({ app }) => {
  await app.open();
  await app.goTo("Botões");
  const lights = app.options.getByRole("switch", { name: "Luzes" });
  await expect(lights).toBeChecked();
  await lights.click();
  await expect(lights).not.toBeChecked();
  await app.expectCode("1.22.0-c.301");
  await lights.click();
  await expect(lights).toBeChecked();
  await app.expectCode(DEFAULT_CODE);

  await app.option("Botões do braço", /^Cores do jogo/).click();
  await app.expectGuitar("botões: cinco cores do jogo");
  await app.expectPrice(1130, "+ itens a consultar");
  await app.option("Botões do braço", /^Como a principal/).click();
  await app.expectPrice(1130, "preço estimado");
  await app.expectCode("1.22.0-c.211.c0");
  await app.option("Botões do braço", /^Como os detalhes/).click();
  await app.expectGuitar("botões: cor dos detalhes");
  await app.expectPrice(1130, "preço estimado");
  await app.option("Botões do braço", /^Com LED/).click();
  await app.expectPrice(1150, "preço estimado");
});

test("switches between solid and hollow bodies", async ({ app, page }) => {
  await app.open();
  const fill = (name: RegExp) =>
    page.getByRole("group", { name: "Tipo de corpo" }).getByRole("button", { name }).click();
  await fill(/^Corpo vazado/);
  await app.expectGuitar("corpo vazado", "sem whammy bar");
  await app.expectPrice(1120, "preço estimado");
  await app.expectCode("1.22.0-c.3101");
  await fill(/^Corpo sólido/);
  await app.expectGuitar("corpo sólido", "com whammy bar");
  await app.expectPrice(1150, "preço estimado");
  await app.expectCode(DEFAULT_CODE);
  await app.ready();
});

test("switches to the cavaquinho and back", async ({ app, page }) => {
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url().split("/").at(-1)!));
  await app.open();
  await page.getByRole("button", { name: /^Cavaquinho/ }).click();
  await app.expectGuitar("Cavaquinho Les Paul", "sem whammy bar");
  await app.expectPrice(870, "preço estimado");
  await app.expectCode("1.22.0-c.3102");
  // A wrong id falls back to the guitar's body without any error.
  await expect.poll(() => requested).toContain("body-les-paul-mini.glb");
  await expect(app.title).toContainText("Braço curto, com uns 50 cm.");
  await app.goTo("Nome");
  await expect(app.title.getByRole("heading")).toHaveText("Sem nome");
  await app.options.getByRole("button", { name: "Mudar para guitarra" }).click();
  await app.expectGuitar("Guitarra Les Paul", "com whammy bar");
  await app.expectCode(DEFAULT_CODE);
});

test("a shop's own model works like the others, and so does its example", async ({ app, page }) => {
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url().split("/").at(-1)!));
  await app.open("1.22.0-c.311..Um9jaw");
  await app.header.getByRole("button", { name: "Exemplos" }).click();
  await expect(app.title.getByRole("heading")).toHaveText("Exemplos prontos");
  await app.option("Exemplos prontos", /^Noite/).click();
  await app.expectGuitar("Guitarra Corpo Lua, primária Azul Escuro", "nome Rock");
  await expect(app.canvas).toBeVisible();
  // The layer maps the shop's body to this file.
  await expect.poll(() => requested).toContain("body-warlock.glb");
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#g=1\.9/);
  await page.reload();
  await app.ready();
  await app.expectGuitar("Guitarra Corpo Lua, primária Azul Escuro", "nome Rock");
});

test("new prices reach the open page", async ({ app, page }) => {
  await app.open();
  await page.evaluate(() =>
    dispatchEvent(new CustomEvent("test:prices", { detail: { base: 2000, extras: { led: 25 } } })),
  );
  await app.expectPrice(2155, "preço estimado");
  await app.goTo("Botões");
  await expect(app.option("Botões do braço", /^Com LED/)).toContainText("+ R$ 25");
});

test("the brand leads to the shop's home page", async ({ app }) => {
  await app.open();
  await expect(app.header.getByRole("link", { name: "Loja de Teste" })).toHaveAttribute(
    "href",
    "./",
  );
});

test("shows the back and the front", async ({ app, page }) => {
  await app.open();
  await page.getByRole("button", { name: "Ver verso" }).click();
  await page.getByRole("button", { name: "Ver frente" }).click();
  await expect(page.getByRole("button", { name: "Ver verso" })).toBeVisible();
});

test("changing the size while on the back returns to the front", async ({ app, page }) => {
  await app.open();
  await page.getByRole("button", { name: "Ver verso" }).click();
  await page.getByRole("button", { name: /^Cavaquinho/ }).click();
  await expect(page.getByRole("button", { name: "Ver verso" })).toBeVisible();
});

test("opens the colour of the part touched on the 3D guitar", async ({ app, page, isMobile }) => {
  await app.open();
  const touch = (x: number, y: number) =>
    isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  // Upper half of the Les Paul body, clear of the controls.
  await (isMobile ? touch(100, 425) : touch(300, 400));
  await app.expectStep("Cores");
  await expect(app.title.getByRole("heading")).toHaveText("Cor principal");
  // The buttons on the neck have a step of their own.
  await app.goTo("Corpo");
  await (isMobile ? touch(251, 222) : touch(981, 271));
  await app.expectStep("Botões");
});

test("a new colour really reaches the 3D", async ({ app, page, isMobile }) => {
  await app.open();
  await app.goTo("Cores");
  // A patch in the middle of the body, with nothing of the interface over it.
  const clip = isMobile
    ? { x: 90, y: 415, width: 20, height: 20 }
    : { x: 280, y: 380, width: 40, height: 40 };
  const patch = async () => (await page.screenshot({ clip })).toString("base64");
  await page.mouse.move(2, 2);
  const black = await patch();
  await app.option("Cor de: Cor principal", "Branco").click();
  await expect.poll(patch).not.toBe(black);
});
