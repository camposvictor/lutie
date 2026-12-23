/**
 * The distance from each point to the guitar: it is what lets the ink print its outlines and echoes.
 * MARGIN, in art widths, is the room measured around the artwork; the shader in ink.ts uses it too.
 */
export const MARGIN = 0.5;
const ART_WIDTH = 320;
const ART_HEIGHT = 160;
const BORDER = ART_WIDTH * MARGIN;
export const WIDTH = ART_WIDTH + BORDER * 2;
export const HEIGHT = ART_HEIGHT + BORDER * 2;

/** Squared Euclidean distance along a line (Felzenszwalb and Huttenlocher). */
function measureLine(f: Float32Array, n: number, output: Float32Array) {
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  let k = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const r = v[k]!;
      s = (f[q]! + q * q - (f[r]! + r * r)) / (2 * q - 2 * r);
    } while (s <= z[k]! && --k > -1);
    v[++k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    output[q] = (q - v[k]!) ** 2 + f[v[k]!]!;
  }
}

/** Replaces 0 (inside) and 1e6 (outside) with the distance to what is inside, in cells. */
export function measureDistances(field: Float32Array, width: number, height: number) {
  const column = new Float32Array(height);
  const row = new Float32Array(width);
  const f = new Float32Array(height);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = field[y * width + x]!;
    measureLine(f, height, column);
    for (let y = 0; y < height; y++) field[y * width + x] = column[y]!;
  }
  for (let y = 0; y < height; y++) {
    measureLine(field.slice(y * width, (y + 1) * width), width, row);
    for (let x = 0; x < width; x++) field[y * width + x] = Math.sqrt(row[x]!);
  }
}

/** The same, for a picture with transparency: distances in hundredths of the artwork width. */
export async function measureSilhouette(url: string): Promise<Float32Array> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(image, BORDER, BORDER, ART_WIDTH, ART_HEIGHT);
  const { data } = g.getImageData(0, 0, WIDTH, HEIGHT);
  const field = new Float32Array(WIDTH * HEIGHT);
  for (let i = 0; i < field.length; i++) field[i] = data[i * 4 + 3]! > 110 ? 0 : 1e6;
  measureDistances(field, WIDTH, HEIGHT);
  for (let i = 0; i < field.length; i++) field[i] = (field[i]! / ART_WIDTH) * 100;
  return field;
}
