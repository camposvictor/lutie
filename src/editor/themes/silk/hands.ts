/** The crowd in the poster: hands cut out of black paper, redrawn every frame. */
interface Hand {
  /** Place across the screen width, from 0 to 1. */
  x: number;
  /** Palm width and how far it rises above the table, relative to the reference height. */
  size: number;
  rise: number;
  tilt: number;
  mirror: 1 | -1;
  kind: "horns" | "fist" | "open";
}
const WIDE_HANDS: Hand[] = [
  { x: 0.03, size: 0.105, rise: 0.2, tilt: 0.12, mirror: 1, kind: "horns" },
  { x: 0.125, size: 0.08, rise: 0.06, tilt: -0.1, mirror: -1, kind: "fist" },
  { x: 0.43, size: 0.09, rise: 0.1, tilt: 0.08, mirror: 1, kind: "open" },
  { x: 0.54, size: 0.1, rise: 0.12, tilt: -0.06, mirror: -1, kind: "horns" },
  { x: 0.66, size: 0.085, rise: 0.05, tilt: 0.1, mirror: 1, kind: "fist" },
  { x: 0.77, size: 0.105, rise: 0.2, tilt: -0.12, mirror: 1, kind: "horns" },
  { x: 0.88, size: 0.09, rise: 0.19, tilt: 0.1, mirror: -1, kind: "open" },
  { x: 0.975, size: 0.11, rise: 0.24, tilt: -0.14, mirror: -1, kind: "horns" },
];
const NARROW_HANDS: Hand[] = [
  { x: 0.6, size: 0.075, rise: 0.18, tilt: 0.06, mirror: 1, kind: "horns" },
  { x: 0.79, size: 0.07, rise: 0.155, tilt: -0.06, mirror: -1, kind: "open" },
  { x: 0.95, size: 0.08, rise: 0.2, tilt: -0.12, mirror: -1, kind: "horns" },
];

const noise = (n: number) => {
  const s = Math.sin(n * 91.7 + 3.1) * 43758.5453;
  return s - Math.floor(s);
};

/** In palm units: 1 wide, centered on 0,0, fingers up. */
function drawHand(g: CanvasRenderingContext2D, kind: Hand["kind"], spread: number) {
  const stroke = (width: number, ...p: number[]) => {
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
    g.stroke();
  };
  // Arm and palm.
  g.beginPath();
  g.moveTo(-0.3, 0.3);
  g.quadraticCurveTo(-0.24, 0.8, -0.42, 3.4);
  g.lineTo(0.42, 3.4);
  g.quadraticCurveTo(0.3, 0.8, 0.32, 0.3);
  g.fill();
  g.beginPath();
  g.moveTo(-0.5, -0.36);
  g.lineTo(0.5, -0.3);
  g.quadraticCurveTo(0.56, 0.2, 0.3, 0.58);
  g.lineTo(-0.3, 0.6);
  g.quadraticCurveTo(-0.56, 0.2, -0.5, -0.36);
  g.fill();
  const cuts: number[][] = [];
  if (kind === "open") {
    stroke(0.24, -0.37, -0.3, -0.56 - spread, -1.05);
    stroke(0.25, -0.13, -0.34, -0.18 - spread * 0.4, -1.28);
    stroke(0.24, 0.12, -0.32, 0.18 + spread * 0.4, -1.2);
    stroke(0.21, 0.37, -0.24, 0.55 + spread, -0.9);
    stroke(0.26, -0.36, 0.3, -0.82, 0, -0.98 - spread, -0.36);
    cuts.push([-0.3, 0.12, 0, 0.02, 0.34, 0.06], [-0.16, 0.5, -0.12, 0.24, 0.1, 0.16]);
  } else {
    // Middle fingers folded over the palm.
    stroke(0.27, -0.12, -0.34, -0.12, -0.04);
    stroke(0.27, 0.14, -0.34, 0.14, -0.04);
    if (kind === "horns") {
      stroke(0.25, -0.38, -0.2, -0.42 - spread, -0.75, -0.46 - spread * 1.6, -1.32);
      stroke(0.22, 0.39, -0.2, 0.46 + spread, -0.7, 0.54 + spread * 1.6, -1.12);
    } else {
      stroke(0.27, -0.37, -0.32, -0.37, -0.04);
      stroke(0.24, 0.38, -0.26, 0.37, 0);
      cuts.push([-0.25, -0.42, -0.25, 0.02]);
    }
    stroke(0.27, -0.42, 0.34, -0.3, 0.16, 0.16, 0.12);
    cuts.push(
      [0.01, -0.44, 0.01, -0.06],
      [0.27, -0.4, 0.26, 0],
      [-0.28, -0.02, 0.24, -0.04, 0.33, 0.12, 0.2, 0.28, -0.14, 0.34],
    );
    if (kind === "horns") cuts.push([-0.25, -0.36, -0.25, -0.02]);
  }
  // The grooves let the color behind show through, as in a woodcut.
  g.globalCompositeOperation = "destination-out";
  for (const c of cuts) stroke(0.045, ...c);
  g.globalCompositeOperation = "source-over";
}

/** `jumps`: a value from 0 to 1 per hand, for the ones that react to a note. */
export function drawCrowd(
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
  table: number,
  frame: number,
  jumps: number[],
) {
  const isNarrow = width < 700;
  const reference = isNarrow ? 844 : Math.min(height, 1100);
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineCap = "round";
  g.lineJoin = "round";
  (isNarrow ? NARROW_HANDS : WIDE_HANDS).forEach((hand, i) => {
    // Each hand changes pose in its own time.
    const pose = Math.floor((frame + i * 2) / 5);
    const jitter = noise(pose * 7 + i) - 0.5;
    const sway = Math.sin((frame + i * 9) * 0.26);
    const side = hand.size * reference;
    const y = table - hand.rise * reference - (sway * 0.012 + (jumps[i] ?? 0) * 0.05) * reference;
    g.save();
    g.translate(hand.x * width + jitter * 3, y);
    g.rotate(hand.tilt + sway * 0.045 + jitter * 0.03);
    g.scale(side * hand.mirror, side);
    drawHand(g, hand.kind, 0.02 + jitter * 0.05 + (jumps[i] ?? 0) * 0.06);
    g.restore();
  });
}
export const HANDS = WIDE_HANDS.length;
