import { translateName } from "../language";
import type { BodyId, PartGroup, HeadstockId } from "../types";

/** Which bodies already have a 3D model comes from the manifest: models/availability.ts. */
export interface BodyInfo {
  id: BodyId;
  name: string;
  /** For the option buttons, when the name is long. */
  shortName?: string;
  /** Character that stands for it in shared links: unique, and never changed once in use. */
  linkCode: string;
  /** Name at Three Pieces; null when we modeled the mesh ourselves. */
  officialModel: string | null;
  /** The interface shows "modelo aproximado". */
  isApproximate: boolean;
}

export interface HeadstockInfo {
  id: HeadstockId;
  name: string;
  shortName?: string;
  /** Like the body's, but counted apart. */
  linkCode: string;
  isApproximate: boolean;
}

function body(linkCode: string, id: BodyId, name: string, officialModel: string): BodyInfo {
  return { id, name, linkCode, officialModel, isApproximate: false };
}

export const BODIES: readonly BodyInfo[] = [
  body("0", "stratocaster", "Stratocaster", "Maverick"),
  body("1", "xplorer", "XPlorer", "Nomad"),
  body("2", "les-paul", "Les Paul", "Renegade"),
  body("3", "warlock", "Warlock", "Wizard"),
  { ...body("4", "marceline", "Machado Marceline", "Vampire"), shortName: "Marceline" },
];

function headstock(linkCode: string, id: HeadstockId, name: string): HeadstockInfo {
  return { id, name, linkCode, isApproximate: false };
}

export const HEADSTOCKS: readonly HeadstockInfo[] = [
  headstock("0", "stratocaster", "Stratocaster"),
  headstock("1", "xplorer", "XPlorer"),
  headstock("2", "les-paul", "Les Paul"),
  headstock("3", "warlock", "Warlock"),
  { ...headstock("4", "marceline", "Machado Marceline"), shortName: "Marceline" },
];

export const getShortName = ({ name, shortName }: { name: string; shortName?: string }): string =>
  translateName(shortName ?? name);

/**
 * What players call each part. Parts nobody
 * names (bezels, caps) keep a description.
 *
 * `order` starts at 1 and sets the navigation between parts.
 */
export const PART_GROUP_INFO: Readonly<Record<PartGroup, { label: string; order: number }>> = {
  bodyFront: { label: "Frente do corpo", order: 1 },
  bodyOutline: { label: "Contorno e base do corpo", order: 2 },
  neckFront: { label: "Frente do braço", order: 3 },
  neckBack: { label: "Parte de trás do braço", order: 4 },
  headstockFront: { label: "Headstock", order: 5 },
  tuners: { label: "Tarraxas e tampa do braço", order: 6 },
  frets: { label: "Botões do braço (frets)", order: 7 },
  engravedName: { label: "Nome no braço (nametag)", order: 8 },
  controlPlate: { label: "Base dos controles", order: 9 },
  strumBar: { label: "Palheta (strum bar)", order: 10 },
  strumBarBezel: { label: "Moldura da palheta", order: 11 },
  controls: { label: "Joystick, Start/Select e whammy bar", order: 12 },
  joystickBezel: { label: "Moldura do joystick", order: 13 },
  buttonBezel: { label: "Moldura do Start/Select", order: 14 },
  bottomCap: { label: "Tampa inferior", order: 15 },
  whammyBezel: { label: "Moldura da whammy bar", order: 16 },
};
