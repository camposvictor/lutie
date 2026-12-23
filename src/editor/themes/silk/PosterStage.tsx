import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadScene } from "../../sceneClient";
import type { Act } from "../../useFinale";
import type { Inks } from "./inks";
import { createPoster, type Poster } from "./posterCanvas";

/** Fraction of the width past which the summary is beside the guitar, not below it. */
const BESIDE = 0.25;

/**
 * The finale background in Silk. It compiles during editing, behind the backdrop. Without WebGL 2,
 * the flat color of finale.css is used.
 */
export function PosterStage({ act, inks }: { act: Act; inks: Inks }) {
  const container = useRef<HTMLDivElement>(null);
  const [poster, setPoster] = useState<Poster | null>(null);
  useEffect(() => {
    const root = container.current!;
    // A canvas that lost its context does not recover: each mount creates its own.
    const canvas = document.createElement("canvas");
    root.append(canvas);
    /** Where the crowd stands: the top of the summary, or the foot of the screen if it is beside. */
    const tableTop = () => {
      const summary = root.closest(".editor")?.querySelector<HTMLElement>(".editor-summary");
      return summary && summary.offsetLeft < root.clientWidth * BESIDE
        ? summary.offsetTop
        : root.clientHeight - 10;
    };
    let isAlive = true;
    let created: Poster | null = null;
    const handleContextLost = () => setPoster(null);
    loadScene().then(
      (scene) => {
        if (!isAlive) return;
        created = createPoster(canvas, scene, tableTop);
        setPoster(created);
        canvas.addEventListener("webglcontextlost", handleContextLost, { once: true });
      },
      () => undefined,
    );
    return () => {
      isAlive = false;
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      created?.dispose();
      canvas.remove();
      setPoster(null);
    };
  }, []);

  const { field, deep, outline } = inks;
  useLayoutEffect(() => {
    poster?.setInks({ field, deep, outline });
  }, [poster, field, deep, outline]);
  useLayoutEffect(() => {
    poster?.goTo(act);
  }, [poster, act]);

  return <div ref={container} className="editor-show-stage" data-ready={poster ? "" : undefined} />;
}
