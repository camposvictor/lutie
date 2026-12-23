/**
 * What a shop's own Vite project reuses from this one: `layeredPublic` puts the shop's models and
 * files over the ones here, `preloadScene` keeps the 3D fast to open and `licenseNotices` ships the
 * notices of the libraries in the build.
 */
import { createReadStream } from "node:fs";
import { cp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import type { Plugin } from "vite";
import type { Manifest } from "./src/models/manifest";

export const MANIFEST = "models/manifest.json";
/** The model sets a layer adds or replaces. Never published: it goes into the manifest. */
export const OVERLAY = "models/manifest.overlay.json";

type ManifestOverlay = Pick<Manifest, "modelSets">;

/** A set in the overlay replaces the whole set: fields are never mixed. */
export function mergeManifests(base: Manifest, overlay: ManifestOverlay): Manifest {
  return { ...base, modelSets: { ...base.modelSets, ...overlay.modelSets } };
}

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

const sizeOf = (path: string): Promise<number | null> =>
  stat(path).then(
    (info) => (info.isFile() ? info.size : null),
    (error: unknown) => {
      if (isMissing(error)) return null;
      throw error;
    },
  );

const readJson = async <T>(path: string): Promise<T | null> => {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
};

/** The path of `file` in the last layer that has it. */
export async function findInLayers(layers: string[], file: string): Promise<string | null> {
  for (const layer of layers.toReversed()) {
    const root = resolve(layer);
    const path = resolve(root, file);
    if (!path.startsWith(root + sep)) return null;
    if ((await sizeOf(path)) !== null) return path;
  }
  return null;
}

/**
 * One manifest out of all layers. A GLB and its entry must come from the same export: a missing file
 * or a different size stops the build, instead of a guitar with parts missing.
 */
export async function buildManifest(layers: string[]): Promise<Manifest> {
  const path = await findInLayers(layers, MANIFEST);
  let manifest = path && (await readJson<Manifest>(path));
  if (!manifest) throw new Error(`No ${MANIFEST} in ${layers.join(", ")}`);
  for (const layer of layers) {
    const overlay = await readJson<ManifestOverlay>(join(layer, OVERLAY));
    if (overlay) manifest = mergeManifests(manifest, overlay);
  }
  for (const [id, { file, bytes }] of Object.entries(manifest.modelSets)) {
    const model = await findInLayers(layers, `models/${file}`);
    const size = model && (await sizeOf(model));
    if (size === null) throw new Error(`${id}: ${file} is in no layer`);
    if (size !== bytes)
      throw new Error(`${id}: ${file} has ${size} bytes, and the manifest says ${bytes}`);
  }
  return manifest;
}

/** Copies the layers in order, so the last one wins. */
export async function copyLayers(layers: string[], outDir: string): Promise<void> {
  const manifest = await buildManifest(layers);
  for (const layer of layers)
    for (const entry of await readdir(layer, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || entry.name === ".DS_Store") continue;
      const source = join(entry.parentPath, entry.name);
      const file = source.slice(join(layer, sep).length);
      if (file === join(OVERLAY)) continue;
      await mkdir(dirname(join(outDir, file)), { recursive: true });
      await cp(source, join(outDir, file));
    }
  await writeFile(join(outDir, MANIFEST), JSON.stringify(manifest));
}

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css",
  ".glb": "model/gltf-binary",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/**
 * Public folders from the bottom up, relative to the project root. Vite takes a single `publicDir`,
 * so this plugin replaces it: use it with `publicDir: false`.
 */
export function layeredPublic(layers: string[]): Plugin {
  let roots: string[] = [];
  let outDir = "";
  return {
    name: "layered-public",
    configResolved({ root, build }) {
      roots = layers.map((layer) => resolve(root, layer));
      outDir = resolve(root, build.outDir);
    },
    configureServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        const serve = async () => {
          const file = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname).slice(
            1,
          );
          const type = CONTENT_TYPES[extname(file)];
          if (!type || file === OVERLAY) return next();
          if (file === MANIFEST) {
            response.setHeader("Content-Type", type);
            return void response.end(JSON.stringify(await buildManifest(roots)));
          }
          const path = await findInLayers(roots, file);
          if (!path) return next();
          response.setHeader("Content-Type", type);
          createReadStream(path).pipe(response);
        };
        serve().catch(next);
      });
    },
    async writeBundle() {
      await copyLayers(roots, outDir);
    },
  };
}

/**
 * The scene loads via import(): without this, only after the main chunk downloads and runs. `page`:
 * the HTML file with the editor, when the project has others.
 */
export function preloadScene({ page = "index.html" } = {}): Plugin {
  let base = "";
  return {
    name: "preload-scene",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      handler(html, { path, bundle = {} }) {
        if (path !== `/${page}`) return [];
        const chunks = Object.values(bundle).filter((p) => p.type === "chunk");
        const sceneChunk = chunks.find((p) => p.facadeModuleId?.endsWith("/src/scene/index.tsx"));
        if (!sceneChunk) throw new Error("The scene chunk is not in the build");
        const files = new Set([sceneChunk.fileName]);
        // The Set grows during the loop, so chunks imported by the imported ones get in too.
        for (const file of files)
          for (const p of chunks)
            if (p.fileName === file) for (const imported of p.imports) files.add(imported);
        return [...files]
          .filter((file) => !html.includes(file))
          .map((file) => ({
            tag: "link",
            attrs: {
              rel: "modulepreload",
              crossorigin: true,
              fetchpriority: "low",
              href: `${base}${file}`,
            },
            injectTo: "head" as const,
          }));
      },
    },
  };
}

const MIT = (owner: string) => `MIT License

Copyright (c) ${owner}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Packages that declare MIT without the license file, and code copied inside other packages. */
const MISSING_NOTICES: Record<string, string> = {
  "@react-three/fiber": MIT("Poimandres"),
};
const EMBEDDED_NOTICES: Record<string, string> = {
  "meshoptimizer, inside three": MIT("2016-2026 Arseny Kapoulkine"),
  "react-reconciler, inside @react-three/fiber": MIT("Meta Platforms, Inc. and affiliates."),
};

/**
 * Writes `third-party-licenses.txt` with the license of every library in the build. A library
 * without one stops the build.
 */
export function licenseNotices(): Plugin {
  return {
    name: "license-notices",
    apply: "build",
    async generateBundle(_options, bundle) {
      const folders = new Map<string, string>();
      for (const chunk of Object.values(bundle))
        for (const id of chunk.type === "chunk" ? chunk.moduleIds : []) {
          const [, folder, name] = /^\0?(.*\/node_modules\/((?:@[^/]+\/)?[^/?]+))\//.exec(id) ?? [];
          if (folder && name && !name.startsWith(".")) folders.set(name, folder);
        }
      const notices = { ...EMBEDDED_NOTICES };
      for (const [name, folder] of folders) {
        const { version } = JSON.parse(await readFile(join(folder, "package.json"), "utf8")) as {
          version: string;
        };
        const file = (await readdir(folder)).find((entry) => /^licen[sc]e/i.test(entry));
        const text = file ? await readFile(join(folder, file), "utf8") : MISSING_NOTICES[name];
        if (!text) throw new Error(`${name} has no license file: add its notice to vite.shared.ts`);
        notices[`${name} ${version}`] = text;
      }
      const source = Object.entries(notices)
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([title, text]) => `${title}\n${"=".repeat(title.length)}\n\n${text.trim()}\n`)
        .join("\n\n");
      this.emitFile({ type: "asset", fileName: "third-party-licenses.txt", source });
    },
  };
}
