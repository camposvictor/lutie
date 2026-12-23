import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import {
  BufferAttribute,
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  PlaneGeometry,
} from "three";
import type { Finish } from "../design/types";
import { fitEngravedName } from "./nameFitting";
import type { Manifest } from "../models/manifest";
import { createPrintedMaterial, paintMaterial } from "./materials";

/** Fira Sans ExtraBold Italic, SIL OFL 1.1: license in public/fonts/engraved-name/OFL-FiraSans.txt. */
const FONT_FAMILY = "Fira Sans Engraved";
const FONT_URL = `${import.meta.env.BASE_URL}fonts/engraved-name/fira-sans-extrabold-italic-latin.woff2`;
const CANVAS_WIDTH = 2048;

let font: Promise<unknown> | undefined;
const loadFont = () => {
  if (!font) {
    const face = new FontFace(FONT_FAMILY, `url("${FONT_URL}")`, {
      weight: "800",
      style: "italic",
    });
    document.fonts.add(face);
    font = face.load().catch(() => {
      // Without the font, the name is drawn in the system one; the next mount tries again.
      document.fonts.delete(face);
      font = undefined;
    });
  }
  return font;
};

function draw(canvas: HTMLCanvasElement, engravedName: string, length: number, width: number) {
  const ctx = canvas.getContext("2d")!;
  const scale = canvas.width / length;
  const fontAt = (px: number) => `italic 800 ${px}px "${FONT_FAMILY}", "Arial Black", sans-serif`;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const referenceSize = 100;
  ctx.font = fontAt(referenceSize);
  const m = ctx.measureText(engravedName);
  const fit = fitEngravedName(
    {
      size: referenceSize,
      left: m.actualBoundingBoxLeft,
      right: m.actualBoundingBoxRight,
      ascent: m.actualBoundingBoxAscent,
      descent: m.actualBoundingBoxDescent,
    },
    length,
    width,
  );
  ctx.font = fontAt(fit.size * scale);
  ctx.fillStyle = "#fff";
  ctx.fillText(engravedName, canvas.width / 2 + fit.x * scale, canvas.height / 2 - fit.y * scale);
}

interface Props {
  engravedName: string;
  area: Manifest["engravedNameArea"];
  finish: Finish;
}

/**
 * Text flush with the neck, read from the body to the headstock, with the same grain as the part.
 */
export function EngravedName({ engravedName, area, finish }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const { center, length, width } = area;

  const { geometry, texture, canvas, material } = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_WIDTH;
    canvas.height = Math.round((CANVAS_WIDTH * width) / length);
    const texture = new CanvasTexture(canvas);
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = 8;

    // In mm of the assembled guitar, like the other parts: the text's +X becomes +Y and its top
    // becomes -X.
    const geometry = new PlaneGeometry(length, width);
    geometry.setAttribute("aTextUv", geometry.attributes.uv!);
    geometry.rotateZ(Math.PI / 2).translate(center[0], center[1], center[2] + 0.06);
    const total = geometry.attributes.position!.count;
    const normal = new Int8Array(total * 4).map((_, i) => (i % 4 === 2 ? 127 : 0));
    geometry.setAttribute("aAxis", new BufferAttribute(normal, 4, true));
    // The fourth number says that the face touched the print bed.
    const bedNormal = normal.map((v, i) => (i % 4 === 3 ? 127 : v));
    geometry.setAttribute("aBed", new BufferAttribute(bedNormal, 4, true));
    return { canvas, texture, geometry, material: createPrintedMaterial({ text: texture }) };
  }, [center, length, width]);

  useEffect(
    () => () => {
      geometry.dispose();
      texture.dispose();
      material.dispose();
    },
    [geometry, texture, material],
  );

  useEffect(() => {
    let isCurrent = true;
    void loadFont().then(() => {
      if (!isCurrent) return;
      draw(canvas, engravedName, length, width);
      texture.needsUpdate = true;
      invalidate();
    });
    return () => {
      isCurrent = false;
    };
  }, [engravedName, canvas, texture, length, width, invalidate]);

  useLayoutEffect(() => {
    paintMaterial(material, "engravedName", finish);
    invalidate();
  }, [material, finish, invalidate]);

  return (
    <mesh
      geometry={geometry}
      material={material}
      receiveShadow
      renderOrder={1}
      userData={{ group: "engravedName" }}
    />
  );
}
