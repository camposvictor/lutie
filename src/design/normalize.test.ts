import { describe, expect, it } from "vitest";
import { normalizeDesign, normalizeEngravedName } from "./normalize";
import { DEFAULT_DESIGN } from "./defaults";

describe("normalizeEngravedName", () => {
  it("limits to 15 characters and keeps accents and spaces", () => {
    expect(normalizeEngravedName("João da Silva Santos")).toBe("João da Silva S");
    expect(normalizeEngravedName("Ana ")).toBe("Ana ");
    expect(normalizeEngravedName("Joa\u0303o")).toBe("João");
  });

  it("removes control characters, direction overrides and lone surrogates", () => {
    expect(normalizeEngravedName("a\u0000b\n\u202ec\ud83dd")).toBe("abcd");
  });

  it("does not cut an emoji in half", () => {
    expect(normalizeEngravedName("12345678901234🎸")).toBe("12345678901234🎸");
    expect(normalizeEngravedName("1234567890👨‍👩‍👧‍👦")).toBe("1234567890");
  });

  it("also limits a single character with too many marks", () => {
    expect(normalizeEngravedName(`a${"\u0301".repeat(500)}`)).toBe("");
  });
});

describe("normalizeDesign", () => {
  it.each([null, undefined, 3, "x", [], {}])("returns the default for %j", (input) => {
    expect(normalizeDesign(input)).toEqual(DEFAULT_DESIGN);
  });

  it("replaces an invalid color with the default and drops an invalid override", () => {
    const d = normalizeDesign({
      ...DEFAULT_DESIGN,
      primary: "url(x)",
      secondary: "#ABCDEF",
      colors: { strumBar: "none", controls: "black", madeUp: "black" },
    });
    expect(d.primary).toBe(DEFAULT_DESIGN.primary);
    expect(d.secondary).toBe("#abcdef");
    expect(d.colors).toEqual({ controls: "black" });
  });

  it.each([
    [{ size: "guitar", fill: "solid", whammy: false }, true],
    [{ size: "guitar", fill: "hollow", whammy: true }, false],
    [{ size: "cavaquinho", fill: "solid", whammy: true }, false],
  ])("decides the whammy by the body: %j", (body, whammy) => {
    expect(normalizeDesign({ ...DEFAULT_DESIGN, ...body }).whammy).toBe(whammy);
  });

  it("neither inherits from nor pollutes the prototype", () => {
    const d = normalizeDesign(JSON.parse('{"colors":{"__proto__":{"strumBar":"black"}}}'));
    expect(d.colors).toEqual({});
    expect(({} as Record<string, unknown>).strumBar).toBeUndefined();
  });
});
