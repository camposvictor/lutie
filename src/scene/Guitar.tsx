import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MathUtils, type Group, type PerspectiveCamera } from "three";
import { isGroupColorVisible, resolveAppearance, hasEngravedName, type PartGroup } from "../design";
import { useDesign } from "../state/index";
import { Camera } from "./Camera";
import type { MaterialKey, Part } from "./loader";
import { Outline } from "./Outline";
import { computeFreeArea, tiltPoint, findBestTilt, type Margin } from "./framing";
import { Halos } from "./Halos";
import type { Manifest, Vector3Tuple } from "../models/manifest";
import {
  getFinish,
  createPrintedMaterial,
  depthMaterial,
  paintMaterial,
  type PrintedMaterial,
} from "./materials";
import { litUniforms, glowUniforms } from "./environment";
import { Backdrop, type BackdropOptions } from "./Backdrop";
import { registry } from "./registry";
import { EngravedName } from "./EngravedName";
import { Show } from "./Show";
import { ContactShadow } from "./Shadow";
import type { Assembly } from "./useModelSets";

/** Maximum movement, in px, for a touch to still count as a click. */
const TOLERANCE = { mouse: 5, pen: 8, touch: 12 } as Record<string, number>;

interface Props {
  assembly: Assembly;
  manifest: Manifest;
  margin: Margin;
  backdrop?: BackdropOptions;
  onHover?: (group: PartGroup | null) => void;
  onReady: () => void;
}

export function Guitar({ assembly, manifest, margin, backdrop, onHover, onReady }: Props) {
  const design = useDesign((s) => s.design);
  const focus = useDesign((s) => s.focus);
  const setFocus = useDesign((s) => s.setFocus);
  const [request, setRequest] = useState(0);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const { width, height } = useThree((s) => s.size);
  const { top, right, base: bottom, left } = margin;
  // By the numbers, not the object: the caller may create the margin on every render.
  const { lens, offset } = useMemo(
    () =>
      computeFreeArea(width, height, MathUtils.degToRad(camera.fov), {
        top,
        right,
        base: bottom,
        left,
      }),
    [width, height, camera, top, right, bottom, left],
  );
  const appearance = useMemo(() => resolveAppearance(design), [design]);

  const { base, body, headstock, whammy } = assembly;
  const hasNoHeadstock = headstock === null;
  const parts = useMemo(
    () =>
      [base, body, headstock, whammy]
        .flatMap((c) => c?.parts ?? [])
        .filter((p) => !p.onlyWithoutHeadstock || hasNoHeadstock),
    [base, body, headstock, whammy, hasNoHeadstock],
  );
  // The hollow body has the same outline as the solid one: switching between them does not move the
  // camera.
  const silhouette = `${base?.id} ${body?.id.replace("-hollow", "")} ${headstock?.id}`;
  const version = `${base?.id} ${body?.id} ${headstock?.id} ${whammy?.id}`;

  // The tilt and the full view do not depend on the whammy: turning it on must not move the camera.
  const outline = useMemo(
    () => parts.filter((p) => !p.id.includes("whammy")).flatMap((p) => p.points),
    // Only with the silhouette: differences of tenths between solid and hollow would change the
    // tilt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [silhouette],
  );
  const angle = useMemo(() => findBestTilt(outline, lens), [outline, lens]);
  const points = useMemo(() => outline.map((p) => tiltPoint(p, angle)), [outline, angle]);

  const axis = useMemo(() => {
    const y = outline.map((p) => p[1]);
    const [foot, tip] = [Math.min(...y), Math.max(...y)];
    return {
      foot,
      tip,
      endpoints: [tiltPoint([0, foot, 0], angle), tiltPoint([0, tip, 0], angle)],
    };
  }, [outline, angle]);

  const showsName = hasEngravedName(design);
  const focusPoints = useMemo(() => {
    if (!focus) return null;
    const rawPoints =
      focus === "engravedName"
        ? showsName
          ? getNameCorners(manifest.engravedNameArea)
          : []
        : parts.filter((p) => p.group === focus).flatMap((p) => p.points);
    return rawPoints.map((p) => tiltPoint(p, angle));
  }, [focus, parts, angle, manifest, showsName]);

  const shadow = useMemo(() => {
    const axis = (i: 0 | 1 | 2) => points.map((p) => p[i]);
    const [x, y] = [axis(0), axis(1)];
    const [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    return {
      center: [(x0 + x1) / 2, (y0 + y1) / 2] as [number, number],
      side: Math.ceil(Math.max(x1 - x0, y1 - y0) + 160),
      backZ: Math.min(...axis(2)),
      // Clearance for the whammy bar, which lies outside the outline.
      top: Math.max(...axis(2)) + 6,
    };
  }, [points]);

  useEffect(onReady, [onReady]);

  const getGroup = (e: ThreeEvent<MouseEvent>) => {
    const group = e.object.userData.group as PartGroup | undefined;
    // The hollow body has no front to pick; one only shows up if its model does not exist yet.
    return group === "bodyFront" && !isGroupColorVisible(design, group) ? undefined : group;
  };

  const hovered = useRef<PartGroup | null>(null);
  const highlight = (group: PartGroup | null) => {
    if (group === hovered.current) return;
    hovered.current = group;
    registry.highlight?.(group);
    onHover?.(group);
  };
  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.pointerType === "touch") return;
    e.stopPropagation();
    // With the button down the person is orbiting, not picking.
    highlight(e.buttons === 0 ? (getGroup(e) ?? null) : null);
  };

  const guitar = useRef<Group>(null);

  useEffect(() => {
    registry.frameGroup = (group) => {
      const exists = group === "engravedName" ? showsName : parts.some((p) => p.group === group);
      if (!exists || (group === "bodyFront" && !isGroupColorVisible(design, group))) return;
      setRequest((n) => n + 1);
    };
    return () => {
      registry.frameGroup = null;
    };
  }, [design, parts, showsName]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    const pointerType = (e.nativeEvent as PointerEvent).pointerType || "mouse";
    if (e.delta > (TOLERANCE[pointerType] ?? 5)) return;
    e.stopPropagation();
    const group = getGroup(e);
    if (!group) return;
    setFocus(group);
    setRequest((n) => n + 1);
  };

  return (
    <>
      <group
        ref={guitar}
        rotation-z={-angle}
        onClick={handleClick}
        onPointerMove={handlePointerMove}
        onPointerOut={() => highlight(null)}
      >
        {parts.map((part) => (
          <PaintedPart key={part.id} part={part} finish={getFinish(appearance, part.key)} />
        ))}
        {showsName && (
          <EngravedName
            engravedName={design.engravedName.trim()}
            area={manifest.engravedNameArea}
            finish={appearance.groups.engravedName}
          />
        )}
        {design.frets === "led" && design.ledLit && <Halos parts={parts} appearance={appearance} />}
      </group>
      <ContactShadow version={version} {...shadow} />
      <Camera
        axis={axis.endpoints as [Vector3Tuple, Vector3Tuple]}
        lens={lens}
        offset={offset}
        points={points}
        focusPoints={focusPoints}
        focus={focus}
        silhouette={silhouette}
        request={request}
      />
      {/* After the camera: this is what ends the show, and the camera still needs its last pose. */}
      <Show foot={axis.foot} tip={axis.tip} />
      {backdrop && (
        <Backdrop {...backdrop} points={points} lens={lens} margin={margin} version={version} />
      )}
      <Outline guitar={guitar} focus={focus} request={request} />
    </>
  );
}

const materials = new Map<string, PrintedMaterial>();

/** Where the part is: the LED light starts from its middle. */
function setLightBounds(material: PrintedMaterial, { bounds: { min, max } }: Part) {
  material.userData.uniforms.uBounds!.value.set(
    (min.x + max.x) / 2,
    (min.y + max.y) / 2,
    (max.x - min.x) / 2,
    (max.y - min.y) / 2,
  );
}

/** One material per group and type, reused across body and headstock changes. */
function getMaterial(part: Part, translucent: boolean): PrintedMaterial {
  const key = `${part.key}${translucent ? " translucido" : ""}`;
  let material = materials.get(key);
  if (!material) {
    material = createPrintedMaterial({ translucent });
    // The front of neckBack is always behind neckFront.
    material.userData.uniforms.uInterior!.value = part.key === "neckBack" ? 1 : 0;
    setLightBounds(material, part);
    const ledIndex = part.key === "strumBar" ? 5 : Number(/^fret-(\d)$/.exec(part.key)?.[1] ?? NaN);
    if (litUniforms[ledIndex]) material.userData.uniforms.uLit = litUniforms[ledIndex];
    if (glowUniforms[ledIndex]) material.userData.uniforms.uGlow = glowUniforms[ledIndex];
    materials.set(key, material);
  }
  return material;
}

function PaintedPart({ part, finish }: { part: Part; finish: ReturnType<typeof getFinish> }) {
  const invalidate = useThree((s) => s.invalidate);
  const material = getMaterial(part, finish.translucent);
  useLayoutEffect(() => {
    // On the short neck the frets are somewhere else, with the same material.
    if (part.fret !== null) setLightBounds(material, part);
    paintMaterial(material, part.key as MaterialKey, finish);
    invalidate();
  }, [material, part, finish, invalidate]);
  return (
    <>
      {finish.translucent && (
        <mesh geometry={part.geometry} material={depthMaterial} raycast={() => null} />
      )}
      <mesh
        geometry={part.geometry}
        material={material}
        castShadow={!finish.translucent}
        receiveShadow
        renderOrder={finish.translucent ? 1 : 0}
        userData={{ group: part.group }}
      />
    </>
  );
}

function getNameCorners({
  center: [x, y, z],
  length,
  width,
}: Manifest["engravedNameArea"]): Vector3Tuple[] {
  const [mx, my] = [width / 2, length / 2];
  return [
    [x - mx, y - my, z],
    [x + mx, y - my, z],
    [x - mx, y + my, z],
    [x + mx, y + my, z],
  ];
}
