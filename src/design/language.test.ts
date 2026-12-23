import { afterEach, describe, expect, it } from "vitest";
import {
  BODIES,
  COLORS,
  HEADSTOCKS,
  PART_GROUP_INFO,
  PRESETS,
  PRICE_LABELS,
} from "./catalog/index";
import { DEFAULT_DESIGN } from "./defaults";
import { parseLanguage, setLanguage, t, translateName } from "./language";
import { DE } from "./messages/de";
import { EN } from "./messages/en";
import { ES } from "./messages/es";
import { FR } from "./messages/fr";
import { IT } from "./messages/it";
import { buildSummaryText, describeGuitar } from "./summary";

afterEach(() => setLanguage("pt-BR"));

const PROPER_NAMES = ["Stratocaster", "XPlorer", "Les Paul", "Warlock", "Marceline"];
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).toSorted();

describe("languages", () => {
  it("answers in pt-BR until told otherwise, and fills in the values", () => {
    expect(t("{n} peças", { n: 3 })).toBe("3 peças");
    setLanguage("en");
    expect(t("{n} peças", { n: 3 })).toBe("3 parts");
    expect(() => t("{n} peças")).toThrow("{n}");
  });

  it("keeps the same values in every translation", () => {
    for (const messages of [EN, ES, FR, DE, IT])
      for (const [message, translation] of Object.entries(messages)) {
        expect(translation.trim(), message).not.toBe("");
        expect(placeholders(translation), message).toEqual(placeholders(message));
      }
  });

  it("translates every name of the catalog that is not a proper name", () => {
    const names = [
      ...COLORS.map((c) => c.name),
      ...[...BODIES, ...HEADSTOCKS].flatMap((m) => [m.name, m.shortName ?? m.name]),
      ...PRESETS.map((p) => p.name),
      ...Object.values(PART_GROUP_INFO).map((p) => p.label),
      ...Object.values(PRICE_LABELS),
    ];
    expect(names.filter((n) => !(n in EN) && !PROPER_NAMES.includes(n))).toEqual([]);
  });

  it("leaves a shop's own names alone", () => {
    setLanguage("en");
    expect(translateName("Corpo Lua")).toBe("Corpo Lua");
  });

  it("recognises the browser's way of writing a language", () => {
    expect(
      ["pt", "pt-PT", "PT-br", "en-GB", "es_419", "fr-CA", "de-AT", "it"].map(parseLanguage),
    ).toEqual(["pt-BR", "pt-BR", "pt-BR", "en", "es", "fr", "de", "it"]);
    expect([null, "", "ja", "constructor"].map(parseLanguage)).toEqual([null, null, null, null]);
  });

  it("writes the whole summary in the chosen language", () => {
    setLanguage("en");
    const text = buildSummaryText(DEFAULT_DESIGN, { shop: { name: "Lutiê", prices: null } });
    expect(`${text}\n${describeGuitar(DEFAULT_DESIGN)}`).not.toMatch(
      /[ãçõáéíóú]|\b(Corpo|Cor|Sem|Com|de|do)\b/,
    );
  });

  it("has no message left that nobody uses", () => {
    const files = import.meta.glob<string>(
      ["../**/*.{ts,tsx}", "!../**/*.test.*", "!./messages/**"],
      { query: "?raw", import: "default", eager: true },
    );
    const code = Object.values(files).join("\n");
    const isUsed = (m: string) => code.includes(`"${m.replaceAll("\u00a0", "\\u00a0")}"`);
    expect(Object.keys(EN).filter((message) => !isUsed(message))).toEqual([]);
  });
});
