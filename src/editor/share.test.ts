import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DESIGN } from "../design";
import { TEST_SHOP } from "../design/testShop";
import { shareDesign, shareLinkFor } from "./share";

function mockDevice({ isTouch, search = "" }: { isTouch: boolean; search?: string }) {
  const share = vi.fn(async (_data: ShareData) => {});
  const writeText = vi.fn(async (_text: string) => {});
  vi.stubGlobal("window", {
    location: { href: `https://exemplo.test/${search}#g=velho` },
    matchMedia: () => ({ matches: isTouch }),
  });
  vi.stubGlobal("navigator", { share, clipboard: { writeText } });
  return { share, writeText };
}
afterEach(() => vi.unstubAllGlobals());

describe("sharing", () => {
  it("sends the summary and the link on phones, without repeating the link in the text", async () => {
    const { share, writeText } = mockDevice({ isTouch: true });
    await shareDesign(DEFAULT_DESIGN, TEST_SHOP);
    const { title, text, url } = share.mock.calls[0]![0];
    expect(url).toBe(shareLinkFor(DEFAULT_DESIGN));
    expect(title).toBe("Minha guitarra Loja de Teste");
    expect(text).toContain("Corpo: Stratocaster");
    expect(text).toContain("Total: R$");
    expect(text).not.toContain("https://");
    expect(writeText).not.toHaveBeenCalled();
  });
  it("a link shared from the full customization opens in it", () => {
    mockDevice({ isTouch: false, search: "?customizacao=completa" });
    expect(shareLinkFor(DEFAULT_DESIGN)).toMatch(/\/\?customizacao=completa#g=1\./);
  });
  it("copies only the link on desktop", async () => {
    const { share, writeText } = mockDevice({ isTouch: false });
    await shareDesign(DEFAULT_DESIGN, TEST_SHOP);
    expect(share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(shareLinkFor(DEFAULT_DESIGN));
  });
});
