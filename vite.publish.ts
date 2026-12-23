/**
 * Prepares the build for a public address, given in SITE_URL (the GitHub Pages workflow sets it).
 * Without one the pages keep asking search engines to stay away, so previews are never indexed.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { HtmlTagDescriptor, Plugin } from "vite";

const NOINDEX = /\s*<meta name="robots" content="noindex, nofollow" \/>/;
const SOCIAL_IMAGE = "social.jpg";

/** The address with a slash at the end, so that relative ones resolve inside it. */
export const normalizeSiteUrl = (url: string) => new URL(url.endsWith("/") ? url : `${url}/`).href;

/** What social networks and messengers show for a link. They only accept absolute addresses. */
export function publicHead(html: string, siteUrl: string): HtmlTagDescriptor[] {
  const find = (pattern: RegExp, what: string) => {
    const text = pattern.exec(html)?.[1];
    if (!text) throw new Error(`index.html has no ${what}`);
    return text;
  };
  const og = (property: string, content: string): HtmlTagDescriptor => ({
    tag: "meta",
    attrs: { property: `og:${property}`, content },
    injectTo: "head",
  });
  return [
    { tag: "link", attrs: { rel: "canonical", href: siteUrl }, injectTo: "head" },
    og("type", "website"),
    og("locale", "en_US"),
    og("url", siteUrl),
    og("title", find(/<title>([^<]+)<\/title>/, "title")),
    og("description", find(/name="description"\s+content="([^"]+)"/, "description")),
    og("image", new URL(SOCIAL_IMAGE, siteUrl).href),
    og("image:width", "1200"),
    og("image:height", "630"),
    og("image:alt", "A Clone Hero guitar built in 3D with Lutiê"),
    {
      tag: "meta",
      attrs: { name: "twitter:card", content: "summary_large_image" },
      injectTo: "head",
    },
  ];
}

export const allowIndexing = (html: string) => html.replace(NOINDEX, "");

/** The "not found" page answers at any depth, so its way back has to be absolute. */
export const pointHome = (html: string, siteUrl: string) =>
  html.replace('href="/"', `href="${new URL(siteUrl).pathname}"`);

export function publicSite(address: string | undefined): Plugin | null {
  if (!address) return null;
  const siteUrl = normalizeSiteUrl(address);
  let root = "";
  let outDir = "";
  return {
    name: "public-site",
    apply: "build",
    configResolved(config) {
      root = config.root;
      outDir = resolve(root, config.build.outDir);
    },
    async buildStart() {
      this.emitFile({
        type: "asset",
        fileName: SOCIAL_IMAGE,
        source: await readFile(join(root, "docs/images", SOCIAL_IMAGE)),
      });
    },
    transformIndexHtml: (html) => ({
      html: allowIndexing(html),
      tags: publicHead(html, siteUrl),
    }),
    async writeBundle() {
      const page = join(outDir, "404.html");
      await writeFile(page, pointHome(await readFile(page, "utf8"), siteUrl));
    },
  };
}
