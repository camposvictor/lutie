/**
 * Serves a production build the way the host does: a real 404 for what is missing, and the headers
 * of `_headers` that apply to every page, including the Content-Security-Policy. `vite preview`
 * answers missing files with index.html, and allows a single process per project.
 *
 *   node tests/e2e/serve.ts <folder> <port>
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const [folder = "dist", port = "4180"] = process.argv.slice(2);
const root = resolve(folder);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/** The indented lines right after the `/*` rule. */
async function commonHeaders(): Promise<[string, string][]> {
  const text = await readFile(join(root, "_headers"), "utf8").catch(() => "");
  const block = /^\/\*\n((?:[ \t]+.*\n?)+)/m.exec(text)?.[1] ?? "";
  return block
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const colon = line.indexOf(":");
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
    });
}

// Fails at once if the build does not exist, instead of testing a blank page.
await readFile(join(root, "index.html"));
const headers = await commonHeaders();

createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
  const file = resolve(join(root, path.endsWith("/") ? `${path}index.html` : path));
  for (const [name, value] of headers) response.setHeader(name, value);
  try {
    if (!file.startsWith(root + sep)) throw new Error("outside the folder");
    const body = await readFile(file);
    response.setHeader("Content-Type", TYPES[extname(file)] ?? "application/octet-stream");
    response.end(body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
  }
}).listen(Number(port), "127.0.0.1");
