import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guards the direction of the imports. Folder -> folders it may import from.
 * If this fails, move the code to the right folder; do not widen the table.
 */
const ALLOWED: Record<string, readonly string[]> = {
  design: [],
  state: ["design"],
  models: ["design"],
  scene: ["design", "state", "models"],
  editor: ["design", "state", "models", "scene"],
  main: ["design", "state", "models", "editor"],
};

const SRC = import.meta.dirname;
const RENDERER = /^(three|@react-three\/)/;
const IMPORT =
  /(?:^|\n)\s*(import|export)\s+(type\s+)?(?:[^"';]*?\sfrom\s+)?"([^"]+)"|\bimport\("([^"]+)"\)/g;

interface Edge {
  to: string;
  kind: "static" | "type" | "dynamic";
}

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file))
  .filter((file) => file !== "architecture.test.ts");
const known = new Set(files);

function resolve(from: string, specifier: string): string {
  if (!specifier.startsWith(".")) return specifier;
  const base = relative(SRC, join(SRC, dirname(from), specifier));
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`];
  return candidates.find((candidate) => known.has(candidate)) ?? base;
}

const graph = new Map<string, Edge[]>(
  files.map((file) => {
    const edges = [...readFileSync(join(SRC, file), "utf8").matchAll(IMPORT)].map(
      ([, , type, specifier, dynamic]): Edge => ({
        to: resolve(file, (specifier ?? dynamic)!),
        kind: dynamic ? "dynamic" : type ? "type" : "static",
      }),
    );
    return [file, edges];
  }),
);

const folderOf = (file: string) => (file.includes("/") ? file.split("/")[0]! : "main");
const isTest = (file: string) => file.includes(".test.");
const staticEdges = (file: string) =>
  (graph.get(file) ?? []).filter((edge) => edge.kind === "static").map((edge) => edge.to);

describe("architecture", () => {
  it("reads the import graph", () => {
    expect(staticEdges("editor/mountEditor.tsx")).toContain("editor/Editor.tsx");
  });

  it("only imports from allowed folders", () => {
    const violations = files.flatMap((file) => {
      const from = folderOf(file);
      if (!ALLOWED[from]) return [`${file}: unknown folder "${from}"`];
      return graph
        .get(file)!
        .filter(({ to }) => known.has(to) && folderOf(to) !== from)
        .filter(({ to }) => !ALLOWED[from]!.includes(folderOf(to)))
        .map(({ to }) => `${file} -> ${to}: ${from}/ may only import ${ALLOWED[from]!.join(", ")}`);
    });
    expect(violations).toEqual([]);
  });

  it("keeps three.js inside scene/ and React out of design/", () => {
    const violations = files
      .filter((file) => !isTest(file))
      .flatMap((file) =>
        graph.get(file)!.flatMap(({ to }) => {
          const folder = folderOf(file);
          if (RENDERER.test(to) && folder !== "scene") return [`${file} -> ${to}`];
          if (/^(react|zustand)/.test(to) && folder === "design") return [`${file} -> ${to}`];
          return [];
        }),
      );
    expect(violations).toEqual([]);
  });

  it("does not load three.js with the first page: reach the scene through import()", () => {
    const paths = new Map([["main.tsx", "main.tsx"]]);
    for (const [file, path] of paths)
      for (const to of staticEdges(file)) if (!paths.has(to)) paths.set(to, `${path} -> ${to}`);
    const heavy = [...paths].filter(([file]) => RENDERER.test(file)).map(([, path]) => path);
    expect(heavy).toEqual([]);
  });

  it("has no import cycles", () => {
    const done = new Set<string>();
    const cycles: string[] = [];
    const visit = (file: string, trail: string[]) => {
      const start = trail.indexOf(file);
      if (start >= 0) return void cycles.push([...trail.slice(start), file].join(" -> "));
      if (done.has(file)) return;
      for (const to of staticEdges(file)) if (known.has(to)) visit(to, [...trail, file]);
      done.add(file);
    };
    for (const file of files) visit(file, []);
    expect(cycles).toEqual([]);
  });
});
