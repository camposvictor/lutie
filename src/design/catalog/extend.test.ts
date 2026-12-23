import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BodyInfo, HeadstockInfo } from "./parts";

const moon: BodyInfo = {
  id: "moon",
  name: "Lua",
  linkCode: "9",
  officialModel: null,
  isApproximate: false,
};
const moonHeadstock: HeadstockInfo = {
  id: "moon",
  name: "Lua",
  linkCode: "9",
  isApproximate: false,
};

describe("extendCatalog", () => {
  // The catalog is module state: each test gets its own.
  beforeEach(() => vi.resetModules());

  it("a shop's own model goes through the link, and its examples replace the public ones", async () => {
    const { BODIES, PRESETS, extendCatalog } = await import(".");
    const { DEFAULT_DESIGN } = await import("..");
    const { encodeDesign, decodeDesign } = await import("../shareLink");
    const design = { ...DEFAULT_DESIGN, body: "moon", headstock: "moon" };
    const link = encodeDesign({ ...design, body: "stratocaster" });
    extendCatalog({
      bodies: [moon],
      headstocks: [moonHeadstock],
      presets: [{ id: "night", name: "Noite", design }],
    });
    expect(BODIES.at(-1)).toEqual(moon);
    expect(PRESETS.map((p) => p.id)).toEqual(["night"]);
    expect(decodeDesign(encodeDesign(design))).toEqual(design);
    expect(decodeDesign(link)?.body).toBe("stratocaster");
  });

  it("a known id replaces the entry, in place", async () => {
    const { BODIES, extendCatalog } = await import(".");
    const before = BODIES.map((b) => b.id);
    extendCatalog({ bodies: [{ ...BODIES[1]!, name: "Outro nome" }] });
    expect(BODIES.map((b) => b.id)).toEqual(before);
    expect(BODIES[1]!.name).toBe("Outro nome");
  });

  it("refuses a link code that is taken or does not fit", async () => {
    const { extendCatalog } = await import(".");
    expect(() => extendCatalog({ bodies: [{ ...moon, linkCode: "0" }] })).toThrow("share linkCode");
    for (const linkCode of ["", "10", "x", "A"])
      expect(() => extendCatalog({ bodies: [{ ...moon, linkCode }] }), linkCode).toThrow(
        "needs one letter or digit",
      );
  });
});
