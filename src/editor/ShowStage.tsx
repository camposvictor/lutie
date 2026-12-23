import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Margin } from "../scene/index";
import {
  createShowStage,
  WISPS_SIZE,
  type StageColors,
  type StageFraming,
} from "../scene/showStage";
import { createConductor, stageUnits, type Conductor } from "./conductor";
import type { Act } from "./useFinale";

function getStageFraming(root: HTMLElement, margin: Margin): StageFraming {
  const { clientWidth: width, clientHeight: height } = root;
  const { toPoint, half } = stageUnits(width, height);
  const [x0, x1] = [margin.left, width - margin.right];
  const [y0, y1] = [margin.top, height - margin.base];
  const [w, h] = [x1 - x0, y1 - y0];
  const nameElement = root.querySelector<HTMLElement>(".editor-stage-screen")!;
  const [nx, ny] = [nameElement.offsetWidth, nameElement.offsetHeight];
  // In landscape, the guitar runs from corner to corner; in portrait, it rises from the bottom of
  // the screen.
  const [foot, tip] = w > h ? [0.12, 0.92] : [0.28, 0.9];
  return {
    center: toPoint((x0 + x1) / 2, (y0 + y1) / 2),
    foot: toPoint(x0 + w * foot, y0 + h * 0.76),
    tip: toPoint(x0 + w * tip, y0 + h * 0.12),
    area: [toPoint((x0 + x1) / 2, 0)[0], half(w + 60)],
    calmZones: [
      [
        ...toPoint(nameElement.offsetLeft + nx / 2, nameElement.offsetTop + ny / 2),
        half(nx) * 1.05,
        half(ny) * 1.3,
      ],
      [...toPoint(96, 32), half(190), half(70)],
    ],
  };
}

const WISP_HEIGHT = 72;
/** Smoke that drifts in front of the letters: painted once up front, then it only slides. */
function paintWisps(canvas: HTMLCanvasElement, wisps: Uint8ClampedArray, start: number) {
  const [width, height] = [WISPS_SIZE, WISP_HEIGHT];
  Object.assign(canvas, { width: width, height: height });
  const image = new ImageData(width, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const v = wisps[((y + start) % WISPS_SIZE) * WISPS_SIZE + x]! / 255;
      const k = Math.min(1, Math.max(0, (v - 0.12) / 0.34));
      // Fades out at the edges and at the top of the letters.
      const edgeFade = Math.sin((Math.PI * x) / width) ** 0.7 * Math.sin((Math.PI * y) / height);
      image.data.set([14, 15, 19, 74 * k * k * (3 - 2 * k) * edgeFade], i * 4);
    }
  canvas.getContext("2d")?.putImageData(image, 0, 0);
}

interface Props {
  act: Act;
  margin: Margin;
  colors: StageColors;
}

/**
 * Light and smoke behind the guitar, from Finalizar to the summary. Compiles and draws once during
 * editing, behind the backdrop; without WebGL 2, or if it is not ready in time, the finale.css
 * stage is used.
 */
export function ShowStage({ act, margin, colors }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [conductor, setConductor] = useState<Conductor | null>(null);
  const latest = useRef({ act, margin });
  useLayoutEffect(() => {
    latest.current = { act, margin };
  });

  useEffect(() => {
    const root = containerRef.current?.parentElement;
    if (!root) return;
    // A canvas that lost its context does not recover: each mount creates its own.
    const canvas = document.createElement("canvas");
    containerRef.current!.append(canvas);
    let isAlive = true;
    let newConductor: Conductor | null = null;
    const shutDown = () => {
      isAlive = false;
      newConductor?.stop();
      setConductor(null);
      canvas.remove();
      for (const f of root.querySelectorAll(".editor-wisps")) f.remove();
    };
    canvas.addEventListener("webglcontextlost", () => isAlive && shutDown(), { once: true });
    void createShowStage(canvas)
      .catch(() => null)
      .then((stage) => {
        if (!stage || !isAlive) return stage?.dispose();
        const wisps = [20, 110].map((start) => {
          const f = Object.assign(document.createElement("canvas"), { className: "editor-wisps" });
          paintWisps(f, stage.wisps, start);
          root.querySelector(".editor-stage-screen")?.append(f);
          return f;
        });
        newConductor = createConductor(
          stage,
          canvas,
          () => getStageFraming(root, latest.current.margin),
          (time) =>
            wisps.forEach((f, i) => {
              const x = Math.sin(time * (0.16 + 0.05 * i) + i * 2) * 5;
              f.style.transform = `translate3d(${x.toFixed(3)}%, 0, 0)`;
            }),
        );
        setConductor(newConductor);
      });
    return () => {
      if (isAlive) shutDown();
    };
  }, []);

  const { color, accentColor, isDark, strength } = colors;
  const { top, right, base, left } = margin;
  useEffect(() => {
    conductor?.applyLook({ color, accentColor, isDark, strength });
  }, [conductor, color, accentColor, isDark, strength, top, right, base, left, act]);

  // Only takes over while the backdrop is in front: if it becomes ready mid-sequence, it waits for
  // the next one.
  const [activeConductor, setActiveConductor] = useState<Conductor | null>(null);
  if (activeConductor !== conductor && (conductor === null || act === "editing"))
    setActiveConductor(conductor);
  useLayoutEffect(() => {
    activeConductor?.goToAct(act);
  }, [activeConductor, act]);

  return (
    <div
      ref={containerRef}
      className="editor-show-stage"
      data-ready={activeConductor ? "" : undefined}
    />
  );
}
