/**
 * Shared fixture. Selectors use only roles, accessible names and visible pt-BR text, so the suite
 * does not depend on how the code is named or organised.
 */
import { expect, test as base, type Locator, type Page } from "@playwright/test";

export const STEPS = ["Corpo", "Headstock", "Cores", "Botões", "Nome"] as const;
/** The address with any colour on any part, in a shop that sells two. */
export const FULL = "?customizacao=completa";
/** Painting part by part only exists there. */
export type Step = (typeof STEPS)[number] | "Peças";

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Everything the browser complained about while the test ran. */
function watchHealth(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("requestfailed", (r) => {
    const reason = r.failure()?.errorText ?? "";
    // Leaving or reloading the page cancels what was still on its way.
    if (reason !== "net::ERR_ABORTED") problems.push(`request failed: ${r.url()} ${reason}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
    // Some servers, vite preview among them, answer a missing file with index.html and status 200.
    const html = r.headers()["content-type"]?.includes("text/html");
    if (html && r.request().resourceType() !== "document") problems.push(`missing: ${r.url()}`);
  });
  return problems;
}

export class Configurator {
  readonly canvas: Locator;
  readonly header: Locator;
  readonly title: Locator;
  readonly options: Locator;
  readonly steps: Locator;
  readonly summary: Locator;
  readonly nameField: Locator;

  constructor(readonly page: Page) {
    this.canvas = page.getByRole("region", { name: "Sua guitarra em 3D" }).getByRole("img");
    this.header = page.getByRole("banner");
    this.title = page.getByRole("region", { name: "Escolha atual" });
    this.options = page.getByRole("region", { name: "Opções" });
    this.steps = page.getByRole("navigation", { name: "Passos" });
    this.summary = page.getByRole("complementary", { name: "Resumo da guitarra" });
    this.nameField = page.getByRole("textbox", { name: "Nome na guitarra, até 15 letras" });
  }

  /** Opens the site, optionally on a shared guitar, and waits for the 3D to be on screen. */
  async open(code?: string, search = "") {
    await this.page.goto(`./${search}${code ? `#g=${code}` : ""}`);
    await this.ready();
  }

  async ready() {
    await expect(this.canvas).toBeVisible({ timeout: 90_000 });
    await expect(this.page.getByText("Preparando a sua guitarra")).toHaveCount(0, {
      timeout: 90_000,
    });
    await this.page.waitForLoadState("networkidle");
    await expect(this.page.getByText("Uma peça não carregou.")).toHaveCount(0);
  }

  step(name: Step) {
    return this.steps.getByRole("button", { name, exact: true });
  }

  async goTo(name: Step) {
    await this.step(name).click();
    await this.expectStep(name);
  }

  async expectStep(name: Step) {
    await expect(this.step(name)).toHaveAttribute("aria-current", "step");
  }

  /** Lets work with nothing visible to wait for finish, by the page's own clock and frames. */
  async settle() {
    await this.page.evaluate(async () => {
      await new Promise((done) => setTimeout(done, 600));
      for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done));
    });
  }

  /** `name` may be only the start: some options carry their price in the accessible name. */
  option(group: string, name: string | RegExp) {
    return this.options
      .getByRole("group", { name: group, exact: true })
      .getByRole("button", { name, exact: typeof name === "string" });
  }

  undo = () => this.header.getByRole("button", { name: "Desfazer" });
  redo = () => this.header.getByRole("button", { name: "Refazer" });

  /** The canvas describes the current guitar to screen readers, part by part. */
  async expectGuitar(...parts: (string | RegExp)[]) {
    for (const part of parts) {
      const pattern = typeof part === "string" ? new RegExp(escape(part)) : part;
      await expect(this.canvas).toHaveAccessibleName(pattern);
    }
  }

  async expectPrice(reais: number, note: "preço estimado" | "+ itens a consultar") {
    await expect(this.header.getByText(`R$ ${reais}`, { exact: true })).toBeVisible();
    await expect(this.header.getByText(note)).toBeVisible();
  }

  /** The address follows the guitar after a short pause. */
  async expectCode(code: string) {
    await expect.poll(() => new URL(this.page.url()).hash).toBe(`#g=${code}`);
  }

  /**
   * The lit stage behind the summary is compiled while editing; if it is late, a plain backdrop
   * takes its place for good. Nothing accessible tells: only its canvases (light, and two wisps of
   * smoke) next to the guitar's.
   */
  async stageReady() {
    await expect
      .poll(() => this.page.evaluate(() => document.querySelectorAll("canvas").length))
      .toBe(4);
    await this.settle();
  }

  /** The shop's own label, or the site's. */
  finishButton = () => this.header.getByRole("button", { name: /^(Encomendar|Finalizar)$/ });

  async finish() {
    await this.finishButton().click();
    await this.expectSummary();
  }

  async openDetails() {
    await this.summary.getByRole("button", { name: "Ver detalhes" }).click();
    await expect(this.summary.getByRole("heading")).toHaveText("A sua guitarra");
  }

  async expectSummary() {
    await expect(this.summary.getByRole("button", { name: "Ver detalhes" })).toBeVisible();
    // Focus lands on the heading once the summary is ready to be used.
    await expect(this.summary.getByRole("heading")).toBeFocused();
    // While the fade that brought it is still on, Back and Forward are ignored on purpose.
    await this.settle();
  }

  async expectSummaryLine(term: string, value: string) {
    await expect(
      this.summary.getByRole("definition").filter({ hasText: value }).first(),
      `${term}: ${value}`,
    ).toBeVisible();
    await expect(this.summary.getByRole("term").filter({ hasText: term }).first()).toBeVisible();
  }
}

export const test = base.extend<{ app: Configurator }>({
  app: async ({ page }, provide) => {
    const problems = watchHealth(page);
    await provide(new Configurator(page));
    expect(problems, "console, page and network must stay clean").toEqual([]);
  },
});

export { expect };
