import { describe, expect, it } from "vitest";
import { encodeDesign, decodeDesign, readFragment, buildShareLink } from "../design/shareLink";
import {
  COLORS,
  BODIES,
  PART_GROUP_INFO,
  HEADSTOCKS,
  toMaterialHex,
  toPickerHex,
} from "../design/catalog";
import { saveDesign, readStartup, type BrowserWindow } from "./persistence";
import { INITIAL_DESIGN } from "../design/defaults";
import { resolveAppearance } from "../design/rules";
import {
  PART_GROUPS,
  type BodyId,
  type Design,
  type PartGroup,
  type HeadstockId,
} from "../design/types";

/**
 * Links customers may already have saved. The texts are written by hand, never computed: if a test
 * here fails, someone's guitar has changed. Fix the code, not the link. When renaming an id, change
 * only the id: the link, label and hex on that line stay the same.
 */

/** The design of "1.00.6-1.011", spelled out so it does not depend on the code's default. */
const BASE: Design = {
  size: "guitar",
  body: "stratocaster",
  headstock: "stratocaster",
  primary: "red",
  secondary: "white",
  colors: {},
  frets: "secondary",
  ledLit: true,
  whammy: true,
  fill: "solid",
  engravedName: "",
};

function expectLinkMatches(link: string, changes: Partial<Design>) {
  const design = { ...BASE, ...changes };
  expect(decodeDesign(link)).toEqual(design);
  expect(encodeDesign(design)).toBe(link);
}

const BODY_LINKS: [string, BodyId, string][] = [
  ["1.00.6-1.011", "stratocaster", "Stratocaster"],
  ["1.10.6-1.011", "xplorer", "XPlorer"],
  ["1.20.6-1.011", "les-paul", "Les Paul"],
  ["1.30.6-1.011", "warlock", "Warlock"],
  ["1.40.6-1.011", "marceline", "Machado Marceline"],
];

const HEADSTOCK_LINKS: [string, HeadstockId, string][] = [
  ["1.00.6-1.011", "stratocaster", "Stratocaster"],
  ["1.01.6-1.011", "xplorer", "XPlorer"],
  ["1.02.6-1.011", "les-paul", "Les Paul"],
  ["1.03.6-1.011", "warlock", "Warlock"],
  ["1.04.6-1.011", "marceline", "Machado Marceline"],
];

/** Link with the color as primary, link with it as secondary, id, label and hex. */
const COLOR_LINKS: [string, string, string, string, string][] = [
  ["1.00.0-1.011", "1.00.6-0.011", "black", "Preto", "#11171e"],
  ["1.00.1-1.011", "1.00.6-1.011", "white", "Branco", "#ffffff"],
  ["1.00.2-1.011", "1.00.6-2.011", "gray", "Cinza", "#5b6770"],
  ["1.00.3-1.011", "1.00.6-3.011", "hot-pink", "Rosa Pink", "#b916a3"],
  ["1.00.4-1.011", "1.00.6-4.011", "dark-purple", "Roxo Escuro", "#502d6d"],
  ["1.00.5-1.011", "1.00.6-5.011", "lilac", "Lilás", "#ac97dc"],
  ["1.00.6-1.011", "1.00.6-6.011", "red", "Vermelho", "#e00500"],
  ["1.00.7-1.011", "1.00.6-7.011", "orange", "Laranja", "#fe6821"],
  ["1.00.8-1.011", "1.00.6-8.011", "yellow", "Amarelo", "#fedc00"],
  ["1.00.9-1.011", "1.00.6-9.011", "avocado-green", "Verde Abacate", "#b7bf11"],
  ["1.00.a-1.011", "1.00.6-a.011", "military-green", "Verde Militar", "#125840"],
  ["1.00.b-1.011", "1.00.6-b.011", "mint-green", "Verde Menta", "#81dfa6"],
  ["1.00.c-1.011", "1.00.6-c.011", "aqua-green", "Verde Água", "#24bd9f"],
  ["1.00.d-1.011", "1.00.6-d.011", "dark-blue", "Azul Escuro", "#1a1c8f"],
  ["1.00.e-1.011", "1.00.6-e.011", "light-blue", "Azul Claro", "#01b1d3"],
];

const PART_GROUP_LINKS: [string, PartGroup, string][] = [
  ["1.00.6-1.011.05", "bodyFront", "Frente do corpo"],
  ["1.00.6-1.011.15", "bodyOutline", "Contorno e base do corpo"],
  ["1.00.6-1.011.25", "neckFront", "Frente do braço"],
  ["1.00.6-1.011.35", "neckBack", "Parte de trás do braço"],
  ["1.00.6-1.011.45", "headstockFront", "Headstock"],
  ["1.00.6-1.011.55", "tuners", "Tarraxas e tampa do braço"],
  ["1.00.6-1.011.65", "joystickBezel", "Moldura do joystick"],
  ["1.00.6-1.011.75", "strumBarBezel", "Moldura da palheta"],
  ["1.00.6-1.011.85", "buttonBezel", "Moldura do Start/Select"],
  ["1.00.6-1.011.95", "whammyBezel", "Moldura da whammy bar"],
  ["1.00.6-1.011.a5", "controls", "Joystick, Start/Select e whammy bar"],
  ["1.00.6-1.011.b5", "strumBar", "Palheta (strum bar)"],
  ["1.00.6-1.011.c5", "frets", "Botões do braço (frets)"],
  ["1.00.6-1.011.d5", "engravedName", "Nome no braço (nametag)"],
  ["1.00.6-1.011.e5", "controlPlate", "Base dos controles"],
  ["1.00.6-1.011.f5", "bottomCap", "Tampa inferior"],
];

const COMPLEX_LINKS: [string, Partial<Design>][] = [
  [
    "1.43.12ab34-e.201.00-3ff8800-b5-c8-fd.Sm_Do28gw4F2aWxh",
    {
      body: "marceline",
      headstock: "warlock",
      primary: "#12ab34",
      secondary: "light-blue",
      frets: "custom",
      ledLit: false,
      colors: {
        bodyFront: "black",
        neckBack: "#ff8800",
        strumBar: "lilac",
        frets: "yellow",
        bottomCap: "dark-blue",
      },
      engravedName: "João Ávila",
    },
  ],
  [
    "1.4x.c-00ff9a.3103.1a.Wm_DqSB-Pz7Dvw",
    {
      size: "cavaquinho",
      body: "marceline",
      headstock: null,
      primary: "aqua-green",
      secondary: "#00ff9a",
      frets: "led",
      whammy: false,
      fill: "hollow",
      colors: { bodyOutline: "military-green" },
      engravedName: "Zoé ~?>ÿ",
    },
  ],
  [
    "1.31.0-c.111.00-11-22-33-44-55-66-77-88-99-aa-bb-cc-dd-ee-f0",
    {
      body: "warlock",
      headstock: "xplorer",
      primary: "black",
      secondary: "aqua-green",
      frets: "notes",
      colors: {
        bodyFront: "black",
        bodyOutline: "white",
        neckFront: "gray",
        neckBack: "hot-pink",
        headstockFront: "dark-purple",
        tuners: "lilac",
        joystickBezel: "red",
        strumBarBezel: "orange",
        buttonBezel: "yellow",
        whammyBezel: "avocado-green",
        controls: "military-green",
        strumBar: "mint-green",
        frets: "aqua-green",
        engravedName: "dark-blue",
        controlPlate: "light-blue",
        bottomCap: "black",
      },
    },
  ],
];

describe("links already shared", () => {
  it("have a line here for every catalog item", () => {
    const ids = (list: readonly { id: string }[]) => list.map((i) => i.id).toSorted();
    expect(BODY_LINKS.map(([, id]) => id).toSorted()).toEqual(ids(BODIES));
    expect(HEADSTOCK_LINKS.map(([, id]) => id).toSorted()).toEqual(ids(HEADSTOCKS));
    expect(COLOR_LINKS.map(([, , id]) => id).toSorted()).toEqual(ids(COLORS));
    expect(PART_GROUP_LINKS.map(([, id]) => id).toSorted()).toEqual([...PART_GROUPS].toSorted());
  });

  it.each(BODY_LINKS)("%s opens the body %s", (link, body, label) => {
    expectLinkMatches(link, { body });
    expect(BODIES.find((c) => c.id === decodeDesign(link)?.body)?.name).toBe(label);
  });

  it.each(HEADSTOCK_LINKS)("%s opens the headstock %s", (link, headstock, label) => {
    expectLinkMatches(link, { headstock });
    expect(HEADSTOCKS.find((h) => h.id === decodeDesign(link)?.headstock)?.name).toBe(label);
  });

  it("1.0x.6-1.011 opens without a headstock", () =>
    expectLinkMatches("1.0x.6-1.011", { headstock: null }));

  it.each(COLOR_LINKS)(
    "%s and %s open the color %s",
    (primaryLink, secondaryLink, id, label, hex) => {
      expectLinkMatches(primaryLink, { primary: id });
      expectLinkMatches(secondaryLink, { secondary: id });
      for (const color of [
        decodeDesign(primaryLink)!.primary,
        decodeDesign(secondaryLink)!.secondary,
      ]) {
        expect(COLORS.find((c) => c.id === color)?.name).toBe(label);
        expect(toPickerHex(color)).toBe(hex);
        expect(toMaterialHex(color)).toBe(hex);
      }
    },
  );

  it.each(PART_GROUP_LINKS)("%s paints only %s", (link, group, label) => {
    expectLinkMatches(link, { colors: { [group]: "lilac" } });
    const paintedGroups = Object.keys(decodeDesign(link)!.colors) as PartGroup[];
    expect(paintedGroups.map((g) => PART_GROUP_INFO[g].label)).toEqual([label]);
  });

  // The appearance ties each mode to its effect, even if the ids are renamed.
  it.each([
    ["1.00.6-1.011.c5", "secondary", { hex: "#ffffff", translucent: false }],
    ["1.00.6-1.111.c5", "notes", { hex: "#1fa84a", translucent: false }],
    ["1.00.6-1.211.c5", "custom", { hex: "#ac97dc", translucent: false }],
    ["1.00.6-1.311.c5", "led", { translucent: true, light: "#1fa84a" }],
  ] as const)("%s opens the frets in %s mode", (link, frets, appearance) => {
    expectLinkMatches(link, { frets, colors: { frets: "lilac" } });
    expect(resolveAppearance(decodeDesign(link)!).frets[0]).toMatchObject(appearance);
  });

  it.each<[string, string, Partial<Design>]>([
    ["1.00.6-1.311", "LED lit", { frets: "led", ledLit: true }],
    ["1.00.6-1.301", "LED off", { frets: "led", ledLit: false }],
    ["1.00.6-1.011", "with whammy", { whammy: true }],
    ["1.00.6-1.0101", "hollow", { whammy: false, fill: "hollow" }],
    ["1.00.6-1.0102", "cavaquinho", { whammy: false, size: "cavaquinho" }],
    ["1.00.6-1.0103", "hollow cavaquinho", { whammy: false, fill: "hollow", size: "cavaquinho" }],
  ])("%s opens %s", (link, _, changes) => expectLinkMatches(link, changes));

  it("1.00.6-1.010, the discontinued solid guitar without whammy, opens with one", () => {
    expect(decodeDesign("1.00.6-1.010")).toEqual(BASE);
  });

  it("a model this site does not have makes the link invalid", () => {
    for (const link of ["1.52.6-1.011", "1.05.6-1.011", "1.76.6-1.011"])
      expect(decodeDesign(link), link).toBeNull();
  });

  it.each(COMPLEX_LINKS)("%s opens with everything", expectLinkMatches);
});

describe("where the design is stored", () => {
  const LINK = "1.43.12ab34-e.201.00-3ff8800-b5-c8-fd.Sm_Do28gw4F2aWxh";
  const DESIGN: Design = { ...BASE, ...COMPLEX_LINKS[0]![1] };

  function createFakeWindow(hash: string, saved: Record<string, string>) {
    const local = new Map(Object.entries(saved));
    const win = {
      location: { hash },
      localStorage: {
        getItem: (key: string) => local.get(key) ?? null,
        setItem: (key: string, value: string) => local.set(key, value),
      },
    } as unknown as BrowserWindow;
    return { win, local };
  }

  it('reads and writes "polybar:design"', () => {
    const { win } = createFakeWindow("", { "polybar:design": LINK });
    expect(readStartup(win)).toEqual({ design: DESIGN, source: "local", isLinkInvalid: false });
    const emptyWindow = createFakeWindow("", {});
    saveDesign(DESIGN, emptyWindow.win);
    expect([...emptyWindow.local]).toEqual([["polybar:design", LINK]]);
  });

  it("opens the initial guitar when the link or the saved one has a model this site lacks", () => {
    const initial = { design: INITIAL_DESIGN, source: "default" };
    const fromLink = createFakeWindow("#g=1.52.6-1.011", {}).win;
    expect(readStartup(fromLink)).toEqual({ ...initial, isLinkInvalid: true });
    const fromStorage = createFakeWindow("", { "polybar:design": "1.52.6-1.011" }).win;
    expect(readStartup(fromStorage)).toEqual({ ...initial, isLinkInvalid: false });
  });

  it('opens and builds the fragment "#g="', () => {
    const { win } = createFakeWindow(`#g=${LINK}`, {});
    expect(readStartup(win)).toEqual({ design: DESIGN, source: "link", isLinkInvalid: false });
    expect(readFragment(`#g=${LINK}`)).toBe(LINK);
    expect(buildShareLink(DESIGN, "https://exemplo.test/")).toBe(`https://exemplo.test/#g=${LINK}`);
  });
});
