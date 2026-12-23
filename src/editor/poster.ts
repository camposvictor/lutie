import { loadScene } from "./sceneClient";

/** Photo of the guitar in the editing studio: portrait on phones, landscape on desktop. */
export const capturePoster = async (): Promise<Blob> =>
  (await loadScene()).capturePNG({ studio: true });
