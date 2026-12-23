import { describe, expect, it } from "vitest";
import { normalizeDesign } from "../normalize";
import { isOutsideColorStandard } from "../rules";
import { PART_GROUPS } from "../types";
import {
  COLORS,
  NOTE_COLORS,
  BODIES,
  PART_GROUP_INFO,
  HEADSTOCKS,
  PRESETS,
  toMaterialHex,
  toPickerHex,
  getColorName,
} from ".";

describe("catalog", () => {
  it("has the palette's 15 colors, with unique unaccented kebab-case ids", () => {
    expect(new Set(COLORS.map((c) => c.id)).size).toBe(15);
    for (const color of COLORS) {
      expect(color.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(color.picker).toMatch(/^#[0-9a-f]{6}$/);
      expect(color.material).toBe(color.picker);
    }
  });

  it("resolves the name and hex of palette and custom colors", () => {
    expect(getColorName("aqua-green")).toBe("Verde Água");
    expect(toPickerHex("aqua-green")).toBe("#24bd9f");
    expect(toMaterialHex("#12ab34")).toBe("#12ab34");
    expect(getColorName("#12ab34")).toBe("Cor livre #12AB34");
  });

  it("has the 5 published models, each with a link code of its own", () => {
    const official = ["stratocaster", "xplorer", "les-paul", "warlock", "marceline"];
    for (const list of [BODIES, HEADSTOCKS]) {
      expect(list.map((model) => model.id)).toEqual(official);
      expect(list.map((model) => model.linkCode)).toEqual(["0", "1", "2", "3", "4"]);
    }
  });

  it("gives each group a label and a unique order", () => {
    const orders = PART_GROUPS.map((g) => PART_GROUP_INFO[g].order).toSorted((a, b) => a - b);
    expect(orders).toEqual(PART_GROUPS.map((_, i) => i + 1));
  });

  it("orders the notes from headstock to body", () => {
    expect(NOTE_COLORS).toEqual(["#1fa84a", "#e00500", "#fedc00", "#1565d8", "#fe6821"]);
  });

  it("has only valid presets, with no engraved name and a different body each", () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(PRESETS.length).toBeLessThanOrEqual(6);
    for (const { design } of PRESETS) {
      expect(normalizeDesign(design)).toEqual(design);
      expect(design.engravedName).toBe("");
      // The normal site only combines the guitar's two colors.
      expect(design.primary).not.toBe(design.secondary);
      expect(isOutsideColorStandard(design)).toBe(false);
    }
    expect(new Set(PRESETS.map((p) => p.design.body)).size).toBe(PRESETS.length);
  });
});
