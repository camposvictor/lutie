import { INITIAL_DESIGN } from "../design/defaults";
import { readStartup, startPersistence, type Startup } from "./persistence";
import { useDesign } from "./store";

let startup: Startup = { design: INITIAL_DESIGN, source: "default", isLinkInvalid: false };

/** Where the guitar came from on opening. `isLinkInvalid` calls for a notice in the interface. */
export const getStartup = (): Startup => startup;

/** Opens the guitar of the link or the saved one. The shop's catalog must be complete by now. */
export function startDesign(): void {
  startup = readStartup();
  useDesign.setState({ design: startup.design });
  startPersistence(useDesign);
}
