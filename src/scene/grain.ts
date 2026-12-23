import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
} from "three";

/** Tile side, in mm and in pixels. */
export const TILE_SIZE_MM = 32;
const TILE_SIZE_PX = 512;

/** Seeded random: the texture is identical on every visit and in every capture. */
function createRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gradient noise that repeats every `cells`. */
function createPeriodicNoise(cells: number, random: () => number) {
  const gx = new Float32Array(cells * cells);
  const gy = new Float32Array(cells * cells);
  for (let i = 0; i < gx.length; i++) {
    const a = random() * 2 * Math.PI;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (u: number, v: number) => {
    const x = u * cells;
    const y = v * cells;
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - x0, y - y0];
    const cornerValue = (dx: number, dy: number) => {
      const i = ((y0 + dy) % cells) * cells + ((x0 + dx) % cells);
      return gx[i]! * (fx - dx) + gy[i]! * (fy - dy);
    };
    const [sx, sy] = [fade(fx), fade(fy)];
    const top = cornerValue(0, 0) + (cornerValue(1, 0) - cornerValue(0, 0)) * sx;
    const base = cornerValue(0, 1) + (cornerValue(1, 1) - cornerValue(0, 1)) * sx;
    return top + (base - top) * sy;
  };
}

/**
 * Print-bed grain, similar to leather. RG = surface slope, B = slope energy, A = height. In the
 * mipmaps the average slope tends to zero and B records how much was lost: that becomes roughness
 * when the guitar is far away, with no moiré.
 */
export function createGrainTexture(): DataTexture {
  const random = createRandom(7);
  const coarse = createPeriodicNoise(38, random);
  const medium = createPeriodicNoise(67, random);
  const fine = createPeriodicNoise(150, random);
  const heights = new Float32Array(TILE_SIZE_PX * TILE_SIZE_PX);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const [u, v] = [x / TILE_SIZE_PX, y / TILE_SIZE_PX];
      const n = coarse(u, v) * 0.8 + medium(u, v);
      // The smooth step separates rounded grains from narrow valleys.
      const t = Math.min(1, Math.max(0, (n + 0.28) / 0.5));
      heights[y * TILE_SIZE_PX + x] = t * t * (3 - 2 * t) + fine(u, v) * 0.16;
    }
  }

  const pixels = new Uint8Array(TILE_SIZE_PX * TILE_SIZE_PX * 4);
  const heightAt = (x: number, y: number) =>
    heights[
      ((y + TILE_SIZE_PX) % TILE_SIZE_PX) * TILE_SIZE_PX + ((x + TILE_SIZE_PX) % TILE_SIZE_PX)
    ]!;
  const byte = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 255);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * 1.7;
      const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * 1.7;
      const i = (y * TILE_SIZE_PX + x) * 4;
      pixels[i] = byte(dx * 0.5 + 0.5);
      pixels[i + 1] = byte(dy * 0.5 + 0.5);
      pixels[i + 2] = byte(dx * dx + dy * dy);
      pixels[i + 3] = byte(heightAt(x, y));
    }
  }

  const texture = new DataTexture(pixels, TILE_SIZE_PX, TILE_SIZE_PX, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
