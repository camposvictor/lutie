import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLanguage, setLanguage } from "../design/language";
import { chooseLanguage, detectLanguage, startLanguage, useLanguage } from "./languageChoice";

function stubPage(search: string, languages: string[]) {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("location", { search });
  vi.stubGlobal("navigator", { languages });
}

describe("language choice", () => {
  beforeEach(() => stubPage("", ["fr-FR", "pt-BR"]));
  afterEach(() => {
    vi.unstubAllGlobals();
    setLanguage("pt-BR");
  });

  it("follows the browser, and speaks English when it has none of its languages", () => {
    expect(detectLanguage("", ["ja-JP", "es-MX", "pt-BR"])).toBe("es");
    expect(detectLanguage("", ["ko-KR", "ja"])).toBe("en");
    expect(detectLanguage("", [])).toBe("en");
  });

  it("remembers the choice, and the address outranks it", () => {
    chooseLanguage("es");
    expect(getLanguage()).toBe("es");
    expect(document.documentElement.lang).toBe("es");
    expect(detectLanguage("", ["en"])).toBe("es");
    expect(detectLanguage("?lang=pt", ["en"])).toBe("pt-BR");
    expect(detectLanguage("?lang=xx", ["en"])).toBe("es");
  });

  it("keeps a shop that says nothing in pt-BR, whatever the visitor speaks", () => {
    stubPage("?lang=en", ["en-US"]);
    startLanguage({});
    expect(useLanguage.getState().language).toBe("pt-BR");
    startLanguage({ language: "visitor" });
    expect(useLanguage.getState().language).toBe("en");
  });

  it("still works with storage blocked", () => {
    vi.stubGlobal("localStorage", undefined);
    chooseLanguage("en");
    expect(getLanguage()).toBe("en");
  });
});
