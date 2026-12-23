import { describe, expect, it } from "vitest";
import { COLORS, NOTE_COLORS, SILVER_HEX, toMaterialHex } from "./catalog/index";
import { TEST_PRICES } from "./testShop";
import { DEFAULT_DESIGN } from "./defaults";
import {
  calculatePrice,
  formatPrice,
  getGroupColor,
  paintRole,
  paintGroup,
  getPartsWithOwnColor,
  resolveAppearance,
  resetParts,
  randomizeColors,
  isOutsideColorStandard,
  changeRoleColor,
} from "./rules";
import { PART_GROUPS, type Design } from "./types";

const createDesign = (patch: Partial<Design> = {}): Design => ({
  ...DEFAULT_DESIGN,
  primary: "black",
  secondary: "white",
  ...patch,
});

describe("color per group", () => {
  it("follows the two-color table", () => {
    const primaryGroups = PART_GROUPS.filter((g) => getGroupColor(createDesign(), g) === "black");
    expect(primaryGroups).toEqual([
      "bodyFront",
      "neckFront",
      "headstockFront",
      "controls",
      "strumBar",
      "controlPlate",
    ]);
  });

  it("applies the override to that group only, leaving the neck alone", () => {
    const d = createDesign({ colors: { bodyFront: "lilac" } });
    expect(getGroupColor(d, "bodyFront")).toBe("lilac");
    expect(getGroupColor(d, "neckFront")).toBe("black");
    expect(getGroupColor(d, "controlPlate")).toBe("black");
    expect(getGroupColor(d, "headstockFront")).toBe("black");
  });

  it("uses the frets' own color only in custom mode", () => {
    const colors = { frets: "lilac" };
    expect(getGroupColor(createDesign({ colors }), "frets")).toBe("white");
    expect(getGroupColor(createDesign({ colors, frets: "custom" }), "frets")).toBe("lilac");
  });

  it("painting the frets enters custom mode and resetting them leaves it", () => {
    const painted = paintGroup(createDesign(), "frets", "lilac");
    expect(painted.frets).toBe("custom");
    expect(paintGroup(painted, "frets", null)).toEqual(createDesign());
  });
});

describe("color role", () => {
  const paintedDesign = () =>
    createDesign({ colors: { bodyFront: "lilac", neckBack: "red", engravedName: "lilac" } });

  it("also repaints the role's parts that had their own color", () => {
    const d = paintRole(paintedDesign(), "primary", "orange");
    expect(getGroupColor(d, "bodyFront")).toBe("orange");
    expect(getGroupColor(d, "neckBack")).toBe("red");
    expect(d.colors.engravedName).toBe("lilac");
  });

  it("goes back to the two colors without touching the engraved name and frets", () => {
    const d = resetParts({
      ...paintedDesign(),
      frets: "custom",
      colors: { ...paintedDesign().colors, frets: "lilac" },
    });
    expect(d.colors).toEqual({ engravedName: "lilac", frets: "lilac" });
    expect(d.frets).toBe("custom");
  });

  it("lists the visible parts with their own color", () => {
    expect(getPartsWithOwnColor(paintedDesign())).toEqual(["bodyFront", "neckBack"]);
    expect(getPartsWithOwnColor(paintedDesign(), "secondary")).toEqual(["neckBack"]);
    expect(getPartsWithOwnColor(createDesign({ colors: { bodyFront: "black" } }))).toEqual([]);
  });
});

describe("changing one of the guitar's two colors", () => {
  it("carries along the parts switched to it, and keeps the guitar within two colors", () => {
    const d = createDesign({ colors: { bodyFront: "white", tuners: "black" } });
    const changed = changeRoleColor(d, "secondary", "lilac");
    expect(changed).toMatchObject({ primary: "black", secondary: "lilac" });
    expect(changed.colors).toEqual({ bodyFront: "lilac", tuners: "black" });
    expect(isOutsideColorStandard(changed)).toBe(false);
  });

  it("leaves a third color from an old link alone", () => {
    const d = createDesign({ colors: { bodyFront: "orange" } });
    expect(changeRoleColor(d, "primary", "lilac").colors).toEqual({ bodyFront: "orange" });
  });
});

describe("resolveAppearance", () => {
  it("gives the frets the note colors, opaque", () => {
    const { frets } = resolveAppearance(createDesign({ frets: "notes" }));
    expect(frets.map((f) => f.hex)).toEqual(NOTE_COLORS);
    expect(frets.every((f) => !f.translucent && f.light === null)).toBe(true);
  });

  it("makes frets and strum bar translucent and silver with the LED off", () => {
    const a = resolveAppearance(createDesign({ frets: "led", ledLit: false }));
    for (const part of [...a.frets, a.groups.strumBar]) {
      expect(part).toEqual({ hex: SILVER_HEX, translucent: true, light: null });
    }
    expect(a.groups.controls.translucent).toBe(false);
  });

  it("lights the notes and the strum bar with the LED on", () => {
    const a = resolveAppearance(createDesign({ frets: "led", ledLit: true }));
    expect(a.frets.map((f) => f.light)).toEqual(NOTE_COLORS);
    expect(a.groups.strumBar.light).not.toBeNull();
  });

  it("ignores ledLit outside LED mode", () => {
    const a = resolveAppearance(createDesign({ ledLit: true }));
    expect(a.frets[0]).toEqual({ hex: toMaterialHex("white"), translucent: false, light: null });
    expect(a.groups.strumBar.light).toBeNull();
  });
});

describe("calculatePrice", () => {
  const plainDesign = createDesign({ headstock: null, whammy: false, fill: "hollow" });

  it("charges only the base without extras", () => {
    expect(calculatePrice(plainDesign, TEST_PRICES)).toEqual({
      base: 1000,
      extras: [],
      total: 1000,
      onRequest: [],
    });
  });

  it.each<[Partial<Design>, number]>([
    [{ headstock: "stratocaster" }, 1100],
    [{ frets: "led", ledLit: false }, 1020],
    [{ whammy: true }, 1030],
    [{ engravedName: "Ana" }, 1004],
    [{ engravedName: "   " }, 1000],
    [{ headstock: "stratocaster", frets: "led", whammy: true, engravedName: "Ana" }, 1154],
  ])("adds up the extras of %j", (patch, total) => {
    expect(calculatePrice({ ...plainDesign, ...patch }, TEST_PRICES).total).toBe(total);
  });

  it.each<[Partial<Design>, string[]]>([
    [{ colors: { strumBar: "lilac", controls: "lilac" } }, ["Fora do padrão de cores"]],
    [{ colors: { neckFront: "lilac", neckBack: "lilac" } }, ["Fora do padrão de cores"]],
    [{ colors: { bodyOutline: "lilac" } }, ["Fora do padrão de cores"]],
    // Swapping between the two colors is within the standard.
    [{ colors: { strumBar: "white", tuners: "black" } }, []],
    [{ frets: "notes" }, ["Botões nas cinco cores"]],
    [{ frets: "custom", colors: { frets: "lilac" } }, ["Fora do padrão de cores"]],
    [{ primary: "#123456", secondary: "#654321" }, ["Fora do padrão de cores"]],
    [{ colors: { strumBar: "#123456" } }, ["Fora do padrão de cores"]],
  ])("puts %j on request, without adding to the total or repeating", (patch, expected) => {
    const price = calculatePrice({ ...plainDesign, ...patch }, TEST_PRICES);
    expect(price.onRequest).toEqual(expected);
    expect(price.total).toBe(1000);
  });

  it("charges the color fee once the shop sets its value", () => {
    const prices = { ...TEST_PRICES, colorFee: 40 };
    const design = { ...plainDesign, colors: { strumBar: "lilac" } };
    expect(calculatePrice(design, prices)).toMatchObject({
      total: 1040,
      extras: [{ label: "Fora do padrão de cores", value: 40 }],
      onRequest: [],
    });
    expect(calculatePrice(plainDesign, prices).total).toBe(1000);
  });

  it('writes the total, with "desde" while something is still to be quoted', () => {
    expect(formatPrice(plainDesign, TEST_PRICES)).toBe("R$\u00a01000");
    expect(formatPrice({ ...plainDesign, frets: "notes" }, TEST_PRICES)).toBe("desde R$\u00a01000");
  });

  it("ignores a color equal to the default or on a part that is not visible", () => {
    const colors = {
      strumBar: "black",
      bodyFront: "lilac",
      whammyBezel: "lilac",
      headstockFront: "lilac",
      engravedName: "lilac",
      frets: "lilac",
    };
    expect(calculatePrice({ ...plainDesign, colors }, TEST_PRICES).onRequest).toEqual([]);
  });
});

describe("randomizeColors", () => {
  it("changes only colors, with a new primary different from the secondary", () => {
    const d = createDesign({ engravedName: "Ana", colors: { strumBar: "lilac" }, frets: "led" });
    for (let i = 0; i < COLORS.length; i++) {
      const s = randomizeColors(d, false, () => i / COLORS.length);
      expect(s.primary).not.toBe(s.secondary);
      expect(s.primary).not.toBe(d.primary);
      expect({ ...s, primary: "black", secondary: "white", colors: d.colors }).toEqual(d);
    }
  });

  it("gives own-colored frets a third color only in the full customization", () => {
    const d = createDesign({ frets: "custom", colors: { frets: "white" } });
    expect(isOutsideColorStandard(randomizeColors(d, false, () => 0.5))).toBe(false);
    const full = randomizeColors(d, true, () => 0);
    expect(full.colors.frets).toBeDefined();
    expect(full.colors.frets).not.toBe(full.secondary);
  });
});
