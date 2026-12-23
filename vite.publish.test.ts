import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allowIndexing, normalizeSiteUrl, pointHome, publicHead } from "./vite.publish";

const page = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
const SITE = "https://exemplo.test/lutie/";

describe("public site", () => {
  it("accepts the address with or without the last slash", () => {
    expect(normalizeSiteUrl("https://exemplo.test/lutie")).toBe(SITE);
    expect(normalizeSiteUrl(SITE)).toBe(SITE);
  });

  it("lets search engines in, and only then", () => {
    expect(page("index.html")).toContain("noindex");
    expect(allowIndexing(page("index.html"))).not.toContain("noindex");
  });

  it("describes the page with absolute addresses", () => {
    const tags = publicHead(page("index.html"), SITE).map(({ attrs }) => attrs);
    expect(tags).toContainEqual({ rel: "canonical", href: SITE });
    expect(tags).toContainEqual({ property: "og:image", content: `${SITE}social.jpg` });
    expect(tags).toContainEqual({
      property: "og:title",
      content: "Lutiê | Build your guitar in 3D",
    });
  });

  it("leads back from a missing page to the site, not to the domain", () => {
    expect(pointHome(page("public/404.html"), SITE)).toContain('<a href="/lutie/">');
  });
});
