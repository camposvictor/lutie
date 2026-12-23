import { useEffect, type RefObject } from "react";
import { loadScene } from "../../sceneClient";

const GROUPS =
  ".editor-top-bar h1, .editor-tools, .editor-history, .editor-theme-picker, .editor-price, .editor-title, .editor-tray, .editor-tray .editor-sizes, .editor-steps, .editor-credits";
/** Screen px in each cell of the cutout. */
const CELL = 8;
const INTERVAL_MS = 100;
/** Changing the body changes the drawing without moving the camera. */
const RECHECK_MS = 500;

/** Marks with `data-covered` only the groups with the guitar behind them; the rest stay bare. */
export function useCoverage(root: RefObject<HTMLElement | null>, isActive: boolean) {
  useEffect(() => {
    const { current } = root;
    if (!isActive || !current) return;
    let [previous, measuredAt] = ["", 0];
    let isAlive = true;
    const measure = async () => {
      if (document.hidden) return;
      const scene = await loadScene();
      if (!isAlive) return;
      const groups = [...current.querySelectorAll<HTMLElement>(GROUPS)].map((el) => ({
        el,
        r: el.getBoundingClientRect(),
      }));
      const now =
        scene.getScreenPose() +
        groups.map(({ r }) => `${r.x | 0},${r.y | 0},${r.width | 0}`).join(";");
      if (now === previous && performance.now() - measuredAt < RECHECK_MS) return;
      [previous, measuredAt] = [now, performance.now()];
      const [columns, rows] = [
        Math.round(current.clientWidth / CELL),
        Math.round(current.clientHeight / CELL),
      ];
      const guitar = await scene.cutOutGuitar(columns, rows);
      if (!guitar) previous = "";
      if (!guitar || !isAlive) return;
      const isCovered = (r: DOMRect) => {
        if (!r.width) return false;
        const endX = Math.min(columns - 1, Math.ceil(r.right / CELL));
        const endY = Math.min(rows - 1, Math.ceil(r.bottom / CELL));
        for (let y = Math.max(0, Math.floor(r.top / CELL) - 1); y <= endY; y++)
          for (let x = Math.max(0, Math.floor(r.left / CELL) - 1); x <= endX; x++)
            if (guitar[y * columns + x]! > 40) return true;
        return false;
      };
      for (const { el, r } of groups) el.toggleAttribute("data-covered", isCovered(r));
    };
    // If the scene did not load, the stage already shows the notice.
    const tick = () => void measure().catch(() => {});
    tick();
    const timer = setInterval(tick, INTERVAL_MS);
    return () => {
      isAlive = false;
      clearInterval(timer);
      for (const el of current.querySelectorAll("[data-covered]"))
        el.removeAttribute("data-covered");
    };
  }, [root, isActive]);
}
