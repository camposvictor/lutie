/**
 * The interface and the scene are separate React trees, and either can be late. The view has to
 * come out the same in any order.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "../configurator.ts";

/** Lets a test hold React's scheduler back, as a busy machine does. */
async function allowSlowReact(page: Page) {
  await page.addInitScript(() => {
    const original = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage")!;
    Object.defineProperty(MessagePort.prototype, "onmessage", {
      ...original,
      set(this: MessagePort, handler: ((e: MessageEvent) => void) | null) {
        const late = (e: MessageEvent) => {
          const delay = Number(document.documentElement.dataset.reactDelay ?? 0);
          if (delay) setTimeout(() => handler?.call(this, e), delay);
          else handler?.call(this, e);
        };
        original.set!.call(this, handler && late);
      },
    });
  });
}

const setReactDelay = (page: Page, ms: number) =>
  page.evaluate((value) => {
    document.documentElement.dataset.reactDelay = String(value);
  }, ms);

test("frames the neck the same way on a slow machine", async ({ app, page }) => {
  await allowSlowReact(page);
  const shots: Buffer[] = [];
  for (const delay of [0, 100]) {
    await app.open("1.22.0-c.301");
    await setReactDelay(page, delay);
    await app.goTo("Botões");
    await page.waitForTimeout(delay * 10);
    await setReactDelay(page, 0);
    await app.settle();
    await page.mouse.move(1, 1);
    shots.push(await page.screenshot({ animations: "disabled" }));
    await page.goto("about:blank");
  }
  const difference = await page.evaluate(
    async (images) => {
      const pixels = await Promise.all(
        images.map(async (image) => {
          const bitmap = await createImageBitmap(await (await fetch(image)).blob());
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }),
      );
      const [a, b] = pixels as [Uint8ClampedArray, Uint8ClampedArray];
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) > 8) changed++;
      return changed / (a.length / 4);
    },
    shots.map((s) => `data:image/png;base64,${s.toString("base64")}`),
  );
  expect(difference).toBeLessThan(0.001);
});

test("stays on the next step when Botões is left at once", async ({ app }) => {
  await app.open();
  await app.step("Botões").evaluate((buttons, next) => {
    (buttons as HTMLElement).click();
    const others = buttons.closest("nav")!.querySelectorAll("button");
    [...others].find((b) => b.textContent?.trim() === next)!.click();
  }, "Cores");
  await app.settle();
  await app.expectStep("Cores");
});
