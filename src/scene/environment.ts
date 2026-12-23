import { Vector3, Vector4, type IUniform } from "three";
import type { GuitarLights } from "./timeline";
import { SPOTLIGHT_COUNT, type StageLight } from "./stageTimeline";

export type Environment = "light" | "dark";

/**
 * These uniforms, shared by every shader in the scene, are all that changes with the environment:
 * switching recompiles nothing. In the light one, each of them is neutral.
 */
export const environmentUniforms = {
  /** 0 = light; 1 = dark. */
  uDark: { value: 0 },
  /** Presence of the studio wall: with it, the contact shadow disappears. */
  uBackdrop: { value: 0 },
  /**
   * Strength of the side rim light, for nearly black backdrops. Fades out together with the wall.
   */
  uRimLight: { value: 0 },
} satisfies Record<string, IUniform>;

/** Finale lights. Outside it, `uShow` is 0 and the shaders do not even read the rest. */
export const showUniforms = {
  uShow: { value: 0 },
  uMainLight: { value: 1 },
  /** x = Y of the rim light, in mm; y = strength; z = trail. */
  uRimSweep: { value: new Vector3() },
} satisfies Record<string, IUniform>;

/**
 * The stage light on the guitar, the same as the beams behind it. With `uStage` at 0 the studio
 * light applies and the shaders do not even read the rest.
 */
export const stageUniforms = {
  uStage: { value: 0 },
  uSpotlights: { value: Array.from({ length: SPOTLIGHT_COUNT }, () => 0) },
  /** Center of the guitar, in mm, and half its length. */
  uGuitarCenter: { value: new Vector4(0, 0, 0, 500) },
} satisfies Record<string, IUniform>;

let spotlightStrength = 1;
/** Strength of the spotlights, which does not change during the sequence. */
export function setSpotlightStrength(strength: number): void {
  spotlightStrength = strength;
}
export function setStageLight(
  { stageBlend, spotlights }: StageLight,
  foot: number,
  tip: number,
): void {
  stageUniforms.uStage.value = stageBlend;
  stageUniforms.uSpotlights.value = spotlights.map((v) => v * spotlightStrength);
  stageUniforms.uGuitarCenter.value.set(0, (foot + tip) / 2, 0, (tip - foot) / 2);
}

/** Each fret's own light, from the tip to the body, with the strum bar last. */
export const litUniforms = [0, 1, 2, 3, 4, 5].map(() => ({ value: 1 }));
/** The same, in a single vector, for the halos. */
export const litVectorUniform = { value: [1, 1, 1, 1, 1, 1] };
export const glowUniforms = [0, 1, 2, 3, 4].map(() => ({ value: 0 }));

/** null restores the usual light. */
export function setGuitarLights(lights: GuitarLights | null, foot = 0, tip = 0): void {
  const { uShow, uMainLight, uRimSweep } = showUniforms;
  uShow.value = lights ? 1 : 0;
  uMainLight.value = lights?.mainLight ?? 1;
  if (lights)
    uRimSweep.value.set(foot + (tip - foot) * lights.rimPosition, lights.strength, lights.trail);
  litUniforms.forEach((u, i) => (u.value = lights?.lit[i] ?? 1));
  litVectorUniform.value = litUniforms.map((u) => u.value);
  glowUniforms.forEach((u, i) => (u.value = lights?.glow[i] ?? 0));
}

export function setEnvironment(environment: Environment): void {
  environmentUniforms.uDark.value = environment === "dark" ? 1 : 0;
}

export const BACKGROUND_COLORS: Record<Environment, string> = { light: "#ECEAE4", dark: "#1C1B19" };
