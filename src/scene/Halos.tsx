import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, ShaderMaterial } from "three";
import type { Appearance } from "../design/types";
import { litVectorUniform, environmentUniforms } from "./environment";
import type { Part } from "./loader";
import { getFinish, getLightColors } from "./materials";

/** Reach of the light beyond the edge of the part, in mm. */
const REACH = 17;
/** Kept out of the contact shadow, which only sees layer 0. */
export const HALO_LAYER = 1;

const VERTEX_SHADER = /* glsl */ `
attribute vec3 aColor;
attribute vec4 aLocal;
attribute float aStrength;
attribute float aLedIndex;
uniform float uLitLeds[6];
varying vec3 vColor;
varying vec4 vLocal;
varying float vX;
varying float vStrength;
void main() {
  vX = position.x;
  vStrength = aStrength * uLitLeds[int(aLedIndex + 0.5)];
  vColor = aColor;
  vLocal = aLocal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT_SHADER = /* glsl */ `
varying vec3 vColor;
varying vec4 vLocal;
varying float vX;
varying float vStrength;
uniform float uEdge;
uniform float uDark;
void main() {
  vec2 outside = max(abs(vLocal.xy) - vLocal.zw + 4.0, 0.0);
  float d = clamp((length(outside) - 4.0) / ${REACH.toFixed(1)}, 0.0, 1.0);
  float glow = pow(1.0 - d, 3.0) * smoothstep(0.0, 5.0, uEdge - abs(vX));
  // Normal blending, not additive: on a white body the sum clips and the color disappears.
  gl_FragColor = vec4(vColor, glow * vStrength * (1.0 + 0.35 * uDark));
  #include <colorspace_fragment>
}`;

interface Props {
  parts: Part[];
  appearance: Appearance;
}

/** Glow around the LEDs: one rectangle per lit part, all in a single draw call. */
export function Halos({ parts, appearance }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uEdge: { value: 0 }, uLitLeds: litVectorUniform, ...environmentUniforms },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const geometry = useMemo(() => {
    const [positions, colors, localCoords, strengths, ledIndices, indices]: number[][] = [
      [],
      [],
      [],
      [],
      [],
      [],
    ];
    // Light only shows where there is plastic to receive it: no glow in the empty space beside the
    // neck.
    const edge =
      Math.max(...parts.filter((p) => p.group === "neckFront").map((p) => p.bounds.max.x)) - 2;
    material.uniforms.uEdge!.value = edge;
    const heightOf = (group: string) =>
      Math.max(...parts.filter((p) => p.group === group).map((p) => p.bounds.max.z));
    for (const { key, group, bounds } of parts) {
      const { light } = getFinish(appearance, key);
      if (!light) continue;
      const { base, tip } = getLightColors(key, light);
      const z = heightOf(group === "strumBar" ? "strumBarBezel" : "neckFront") + 0.4;
      const [mx, my] = [(bounds.max.x - bounds.min.x) / 2, (bounds.max.y - bounds.min.y) / 2];
      const [cx, cy] = [(bounds.max.x + bounds.min.x) / 2, (bounds.max.y + bounds.min.y) / 2];
      // The strum bar bezel is right against the LED and would blow out at the strength used for
      // the frets.
      const strength = group === "strumBar" ? 0.45 : 0.6;
      const start = positions!.length / 3;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const x = sx * Math.min(mx + REACH, edge - sx * cx);
        const y = sy * (my + REACH);
        positions!.push(cx + x, cy + y, z);
        localCoords!.push(x, y, mx, my);
        colors!.push(...(sy < 0 ? base : tip).toArray());
        strengths!.push(strength);
        ledIndices!.push(key.startsWith("fret-") ? Number(key.slice(5)) : 5);
      }
      indices!.push(...[0, 1, 2, 0, 2, 3].map((i) => i + start));
    }
    return new BufferGeometry()
      .setAttribute("position", new BufferAttribute(new Float32Array(positions!), 3))
      .setAttribute("aColor", new BufferAttribute(new Float32Array(colors!), 3))
      .setAttribute("aStrength", new BufferAttribute(new Float32Array(strengths!), 1))
      .setAttribute("aLedIndex", new BufferAttribute(new Float32Array(ledIndices!), 1))
      .setAttribute("aLocal", new BufferAttribute(new Float32Array(localCoords!), 4))
      .setIndex(indices!);
  }, [parts, appearance, material]);

  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    invalidate();
    return () => geometry.dispose();
  }, [geometry, invalidate]);

  return (
    <mesh
      geometry={geometry}
      material={material}
      renderOrder={2}
      layers={HALO_LAYER}
      raycast={() => null}
    />
  );
}
