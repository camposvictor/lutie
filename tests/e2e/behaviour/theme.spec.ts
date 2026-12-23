import { expect, test, type Configurator } from "../configurator.ts";

const picker = (app: Configurator) => app.header.getByLabel("Tema da tela");

test("starts on the default theme, switches while editing and remembers the choice", async ({
  app,
  page,
}) => {
  await app.open("1.33.6-0.311");
  await expect(picker(app)).toHaveValue("original");
  await app.goTo("Cores");
  await picker(app).selectOption("Cartaz");
  await app.expectStep("Cores");
  await app.expectGuitar("Guitarra Warlock");
  await page.reload();
  await app.ready();
  await expect(picker(app)).toHaveValue("silk");
});

test("the summary works in the poster theme, and the theme can change between two finales", async ({
  app,
  page,
}) => {
  await page.goto("./?tema=silk#g=1.33.6-0.311..Um9jaw");
  await app.ready();
  await app.finish();
  await expect(app.summary.getByText("R$ 1154", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Voltar e mudar" }).click();
  await app.expectStep("Corpo");
  await app.settle();
  await picker(app).selectOption("Palco");
  await app.finish();
  await expect(app.summary.getByText("R$ 1154", { exact: true })).toBeVisible();
});
