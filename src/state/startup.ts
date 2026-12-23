import { INITIAL_DESIGN } from "../design/defaults";
import { readStartup, startPersistence, type Startup } from "./persistence";
import { useShop } from "./shop";
import { useDesign } from "./store";

let startup: Startup = { design: INITIAL_DESIGN, source: "default", isLinkInvalid: false };

/** Where the guitar came from on opening. `isLinkInvalid` calls for a notice in the interface. */
export const getStartup = (): Startup => startup;

/** The guitar of the link, the saved one or the shop's. Its catalog must be complete by now. */
export function startDesign(): void {
  startup = readStartup(undefined, useShop.getState().initialDesign);
  useDesign.setState({ design: startup.design });
  startPersistence(useDesign);
}
