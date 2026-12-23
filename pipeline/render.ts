/**
 * Renders the assembly from the final GLBs, for visual checking.
 *
 *   node pipeline/render.ts --out <dir> [--views front,back] [--id] [--models <dir>]
 *
 * --body and --headstock pick the guitar (e.g. --body marceline-hollow --headstock marceline).
 * Uses the system Chrome. --id paints each part a different color, to spot gaps.
 */
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";

const ROOT_DIR = join(import.meta.dirname, "..");
const { values: options } = parseArgs({
  options: {
    out: { type: "string" },
    models: { type: "string", default: join(ROOT_DIR, "public/models") },
    body: { type: "string", default: "stratocaster" },
    headstock: { type: "string", default: "" },
    views: { type: "string", default: "" },
    primary: { type: "string", default: "#e00500" },
    secondary: { type: "string", default: "#24bd9f" },
    background: { type: "string", default: "#c9c9c6" },
    id: { type: "boolean", default: false },
  },
});
if (!options.out) throw new Error("Missing --out <dir>");

type Vec3 = [number, number, number];
const body = options.body.replace("-hollow", "");
const isHollow = options.body.endsWith("-hollow");

interface View {
  target: Vec3;
  /** Direction from the target to the camera. */
  from: Vec3;
  /** Framed height, in mm. */
  height: number;
  up?: Vec3;
  size?: [number, number];
  hidden?: string[];
}
const PORTRAIT_SIZE: [number, number] = [700, 1600];
const VIEWS: Record<string, View> = {
  front: { target: [0, 197, 0], from: [0, 0, 1], height: 830, size: PORTRAIT_SIZE },
  back: { target: [0, 197, 0], from: [0, 0, -1], height: 830, size: PORTRAIT_SIZE },
  "right-side": { target: [0, 197, -12], from: [1, 0, 0], height: 830, size: PORTRAIT_SIZE },
  "left-side": { target: [0, 197, -12], from: [-1, 0, 0], height: 830, size: PORTRAIT_SIZE },
  perspective: { target: [0, 195, 0], from: [0.6, -0.45, 0.8], height: 900, size: [1100, 1300] },
  "body-front": { target: [0, 2, 0], from: [0, 0, 1], height: 300, size: [1200, 1500] },
  "body-back": { target: [0, 2, 0], from: [0, 0, -1], height: 300, size: [1200, 1500] },
  "body-perspective": { target: [10, -10, 0], from: [0.7, -0.6, 0.8], height: 300 },
  "body-back-perspective": { target: [0, 0, -20], from: [0.6, -0.6, -0.8], height: 300 },
  controls: { target: [0, 0, 0], from: [0.35, -0.5, 0.8], height: 190 },
  "controls-front": { target: [0, 0, 0], from: [0, 0, 1], height: 180 },
  whammy: { target: [52, -65, 0], from: [0.4, -0.6, 0.7], height: 95 },
  "no-whammy": { target: [52, -65, 0], from: [0.4, -0.6, 0.7], height: 95, hidden: ["whammy"] },
  frets: { target: [0, 368, 0], from: [0.5, -0.5, 0.7], height: 170 },
  headstock: { target: [0, 498, 0], from: [0.4, -0.5, 0.8], height: 200 },
  "flat-neck-end": {
    target: [0, 433, -10],
    from: [0.5, 0.6, 0.6],
    height: 100,
    hidden: ["headstock"],
  },
  plates: { target: [0, 60, -28], from: [0.3, -0.35, -0.9], height: 300 },
  "sleeve-upper": { target: [0, 100, -10], from: [0.7, 0.6, 0.6], height: 130 },
  "strum-bar-bottom": { target: [0, -32, 5], from: [0.5, -0.7, 0.6], height: 32 },
  "strum-bar-top": { target: [0, 32, 5], from: [-0.5, 0.7, 0.6], height: 32 },
  "strum-bar-corner": { target: [6, -33, 2], from: [0.5, -0.7, 0.6], height: 10 },
  "strum-bar-front": { target: [0, 0, 5], from: [0.2, -0.1, 1], height: 76 },
  "lower-joint": { target: [-15, -115, -20], from: [0, 0, 1], height: 90 },
  joystick: { target: [0, 59, 0], from: [0.7, -0.6, 0.5], height: 45 },
  "neck-gap": { target: [19, 20, -5], from: [0.15, -0.2, 1], height: 60 },
  "plate-edge": { target: [92, -60, -6], from: [0.6, -0.3, 0.7], height: 40 },
  "base-bottom": { target: [0, -110, -15], from: [0.2, -0.9, 0.35], height: 130 },
};

const parts: Record<string, string> = {
  base: "base",
  body: `body-${options.body}`,
  headstock: `headstock-${options.headstock || body}`,
  ...(isHollow ? {} : { whammy: `whammy-${body}`, "no-whammy": `no-whammy-${body}` }),
};

const PAGE_HTML = `<!doctype html><style>body{margin:0}</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
const PRIMARY_GROUPS = new Set(["bodyFront","neckFront","headstockFront","controls","strumBar","controlPlate"]);
const FRET_COLORS = ["#00a040","#e00500","#fedc00","#1a5cd0","#fe6821"];
const manifest = await (await fetch("/models/manifest.json")).json();
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const light = new THREE.DirectionalLight("#fff", 2.2);
light.castShadow = true; light.shadow.mapSize.set(4096, 4096); light.shadow.bias = -0.0005; light.shadow.normalBias = 0.3;
Object.assign(light.shadow.camera, { left: -400, right: 400, top: 400, bottom: -400, near: 1, far: 2000 });
scene.add(light, light.target);
const groups = {};
let n = 0;
window.prepare = async (cfg) => {
  scene.background = new THREE.Color(cfg.background);
  for (const [role, name] of Object.entries(cfg.parts)) {
    const c = manifest.modelSets[name] ?? manifest.modelSets[name.replace(/(whammy)-.*/, "$1")];
    const g = (await loader.loadAsync("/models/" + c.file)).scene;
    for (const m of c.meshes) {
      const o = g.getObjectByName(m.name);
      const color = cfg.id ? new THREE.Color().setHSL((n++ * 0.381966) % 1, 0.75, 0.5)
        : m.fret !== undefined ? FRET_COLORS[m.fret] : PRIMARY_GROUPS.has(m.group) ? cfg.primary : cfg.secondary;
      o.material = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
      o.castShadow = o.receiveShadow = true;
    }
    groups[role] = g; scene.add(g);
  }
};
window.draw = (v) => {
  const [w, h] = v.size ?? [1200, 900];
  renderer.setSize(w, h);
  for (const [name, g] of Object.entries(groups)) g.visible = !(v.hidden ?? []).includes(name);
  if (groups.whammy) groups["no-whammy"].visible = !groups.whammy.visible;
  groups.base.getObjectByName("flat-cap").visible = !groups.headstock.visible;
  const target = new THREE.Vector3(...v.target), direction = new THREE.Vector3(...v.from).normalize();
  const cam = new THREE.PerspectiveCamera(20, w / h, 10, 6000);
  cam.up.set(...(v.up ?? [0, 1, 0]));
  cam.position.copy(target).addScaledVector(direction, v.height / 2 / Math.tan(Math.PI / 18));
  cam.lookAt(target);
  light.target.position.copy(target);
  light.position.copy(target).addScaledVector(direction, 700).add(new THREE.Vector3(-350, 350, 0));
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL("image/png");
};
window.ready = true;
</script>`;

const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".json": "application/json",
};
const server = createServer((req, res) => {
  const urlPath = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
  if (urlPath === "/favicon.ico") return res.writeHead(204).end();
  if (urlPath === "/") return res.setHeader("content-type", "text/html").end(PAGE_HTML);
  try {
    const data = readFileSync(
      urlPath.startsWith("/models/")
        ? join(options.models, urlPath.slice("/models/".length))
        : join(ROOT_DIR, urlPath),
    );
    res
      .setHeader("content-type", CONTENT_TYPES[extname(urlPath)] ?? "application/octet-stream")
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address() as { port: number };
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.on("console", (m) => m.type() === "error" && console.error(m.text()));
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction("window.ready", undefined, { timeout: 20_000 });
  await page.evaluate(`prepare(${JSON.stringify({ ...options, parts })})`);
  mkdirSync(options.out, { recursive: true });
  const requestedViews = options.views ? options.views.split(",") : Object.keys(VIEWS);
  for (const name of requestedViews) {
    const url = (await page.evaluate(`draw(${JSON.stringify(VIEWS[name])})`)) as string;
    writeFileSync(join(options.out, `${name}.png`), Buffer.from(url.split(",")[1]!, "base64"));
  }
  console.log(`${requestedViews.length} views in ${options.out}`);
} finally {
  await browser.close();
  server.close();
}
