import { describe, expect, it } from "vitest";
import { COLORS } from "../../../design/catalog/index";
import { contrastRatio, CREAM, colorDistance, inksFor } from "./inks";

const ALL_COLORS = [
  ...COLORS.map((c) => c.id),
  "#8f0d3a",
  "#d5281b",
  "#808080",
  "#fff0d6",
  "#3a2a10",
];
const hex = (color: string) => COLORS.find((c) => c.id === color)?.picker ?? color;

describe("poster inks", () => {
  it.each(ALL_COLORS)(
    "%s stands out from the background and the outline, with any detail color",
    (color) => {
      for (const other of ALL_COLORS) {
        const { field, deep, outline } = inksFor({ primary: color, secondary: other });
        const label = `${color} ${other}`;
        expect(colorDistance(hex(color), field), label).toBeGreaterThan(0.1);
        expect(colorDistance(hex(color), outline), label).toBeGreaterThan(0.12);
        // The line shows against the background, and the name, in cream, reads over both inks.
        expect(contrastRatio(outline, field), label).toBeGreaterThan(1.6);
        expect(contrastRatio(CREAM, field), label).toBeGreaterThan(3);
        expect(contrastRatio(CREAM, deep), label).toBeGreaterThan(4.5);
      }
    },
  );
  it("falls back to the default inks when the guitar has no color", () => {
    expect(inksFor({ primary: "black", secondary: "white" }).field).toBe("#d5281b");
  });
});
