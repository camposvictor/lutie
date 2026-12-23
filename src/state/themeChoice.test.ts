import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SHOP } from "../design/shop";
import { readInitialTheme, readTheme, saveTheme } from "./themeChoice";

const KEY = DEFAULT_SHOP.themeStorageKey;

function stubStorage(saved: Record<string, string> = {}) {
  const values = new Map(Object.entries(saved));
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
}

describe("theme choice", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts on the default theme", () => {
    stubStorage();
    expect(readInitialTheme("", DEFAULT_SHOP)).toBe(DEFAULT_SHOP.defaultTheme);
  });
  it("remembers the choice, and the address outranks it without replacing it", () => {
    stubStorage();
    expect(saveTheme(KEY, "silk")).toBe(true);
    expect(readInitialTheme("", DEFAULT_SHOP)).toBe("silk");
    expect(readInitialTheme("?tema=original", DEFAULT_SHOP)).toBe("original");
    expect(readTheme(KEY)).toBe("silk");
  });
  it("ignores a theme that does not exist", () => {
    stubStorage({ [KEY]: "neon" });
    expect(readInitialTheme("?tema=neon", DEFAULT_SHOP)).toBe(DEFAULT_SHOP.defaultTheme);
  });
  it("a shop that locks the theme ignores the address and the saved choice", () => {
    stubStorage({ [KEY]: "original" });
    const shop = { ...DEFAULT_SHOP, defaultTheme: "silk", lockTheme: true } as const;
    expect(readInitialTheme("?tema=original", shop)).toBe("silk");
  });
  it("still works with storage blocked", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(saveTheme(KEY, "silk")).toBe(false);
    expect(readInitialTheme("", DEFAULT_SHOP)).toBe(DEFAULT_SHOP.defaultTheme);
  });
});
