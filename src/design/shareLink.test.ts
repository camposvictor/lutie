import { describe, expect, it } from "vitest";
import { encodeDesign, decodeDesign, readFragment, buildShareLink } from "./shareLink";
import { COLORS, BODIES, HEADSTOCKS, PRESETS } from "./catalog/index";
import { DEFAULT_DESIGN } from "./defaults";
import { PART_GROUPS, type Design } from "./types";

const expectRoundTrip = (d: Design) => expect(decodeDesign(encodeDesign(d))).toEqual(d);

describe("link", () => {
  it("keeps the version 1 format", () => {
    // Links already shared depend on this: if it fails, create another version.
    expect(encodeDesign(DEFAULT_DESIGN)).toBe("1.00.6-1.011");
  });

  it("reopens every body, headstock, color, group and fret mode", () => {
    for (const { id: body } of BODIES) expectRoundTrip({ ...DEFAULT_DESIGN, body });
    for (const { id: headstock } of HEADSTOCKS) expectRoundTrip({ ...DEFAULT_DESIGN, headstock });
    for (const { id } of COLORS)
      expectRoundTrip({ ...DEFAULT_DESIGN, primary: id, secondary: "#00ff9a" });
    for (const group of PART_GROUPS)
      expectRoundTrip({ ...DEFAULT_DESIGN, colors: { [group]: "lilac" } });
    for (const frets of ["secondary", "notes", "custom", "led"] as const)
      expectRoundTrip({ ...DEFAULT_DESIGN, frets, ledLit: false, headstock: null });
    expectRoundTrip({ ...DEFAULT_DESIGN, whammy: false, fill: "hollow" });
    for (const { design } of PRESETS) expectRoundTrip(design);
  });

  it("opens the discontinued solid guitar without whammy as solid with whammy", () => {
    const design = decodeDesign("1.00.6-1.010");
    expect(design).toEqual(DEFAULT_DESIGN);
    expect(encodeDesign(design!)).toBe("1.00.6-1.011");
  });

  it.each(["João Ávila", "🎸 Rock 🤘🏽", "a.b-c_d/e?f#g&h", " ", "日本語"])(
    "reopens the name %j",
    (engravedName) => expectRoundTrip({ ...DEFAULT_DESIGN, engravedName }),
  );

  it("stays short and URL-safe in the worst case", () => {
    const colors = Object.fromEntries(PART_GROUPS.map((g) => [g, "#abcdef"]));
    const d = { ...DEFAULT_DESIGN, colors, engravedName: "🎸".repeat(15) };
    expectRoundTrip(d);
    expect(encodeDesign(d)).toMatch(/^[\w.-]{1,256}$/);
  });

  it.each([
    "",
    "lixo",
    "2.00.6-1.011",
    "1.00.6-1",
    "1.90.6-1.011",
    "1.00.z-1.011",
    "1.00.6-1.012",
    "1.00.6-1.911",
    "1.00.6-1.011.",
    // Hollow with a whammy does not exist.
    "1.00.6-1.0111",
    "1.00.6-1.0100",
    "1.00.6-1.011.b6-b7",
    "1.00.6-1.011.z6",
    "1.00.6-1.011.b#12345",
    "1.00.6-1.011..%%%",
    "1.00.6-1.011..gICA",
    "1.00.6-1.011..QQ.QQ",
    "1.00.GGGGGG-1.011",
    `1.00.6-1.011..${btoa("a".repeat(16))}`,
    "1".repeat(100_000),
    "__proto__",
  ])("rejects invalid input %#", (text) => {
    expect(decodeDesign(text)).toBeNull();
  });

  it("rejects non-strings and withstands any character swap", () => {
    for (const value of [null, undefined, 1, {}]) expect(decodeDesign(value as never)).toBeNull();
    const base = encodeDesign({
      ...DEFAULT_DESIGN,
      colors: { strumBar: "lilac" },
      engravedName: "Zé",
    });
    for (let i = 0; i < base.length; i++) {
      for (let c = 0; c < 256; c++) {
        const text = base.slice(0, i) + String.fromCharCode(c) + base.slice(i + 1);
        const design = decodeDesign(text);
        // The whammy digit of the discontinued solid guitar without one is rewritten.
        if (design) expect(encodeDesign(design)).toBe(text.replace(/\.(\d\d)0\./, ".$11."));
      }
    }
  });

  it("builds and reads the fragment, replacing the previous one", () => {
    const link = buildShareLink(DEFAULT_DESIGN, "https://exemplo.test/app?x=1#g=velho");
    expect(link).toBe("https://exemplo.test/app?x=1#g=1.00.6-1.011");
    expect(readFragment(new URL(link).hash)).toBe("1.00.6-1.011");
    expect(readFragment("#painel&g=abc&y=1")).toBe("abc");
    expect(readFragment("#outra")).toBeNull();
    expect(readFragment("")).toBeNull();
  });
});
