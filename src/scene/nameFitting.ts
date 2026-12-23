/** Text measurements as reported by the canvas, for a reference font size. */
export interface TextMeasurements {
  size: number;
  left: number;
  right: number;
  ascent: number;
  descent: number;
}

export interface EngravedNameFit {
  /** Font size in mm. */
  size: number;
  /** Text origin (start of the baseline) relative to the center of the area, in mm. */
  x: number;
  y: number;
}

/** Fraction of the neck width the text height may take up. */
const USABLE_HEIGHT = 0.72;
const USABLE_LENGTH = 0.94;

/**
 * Largest size that fits the area, capped so short names don't look oversized.
 * The baseline is centered using a fixed height: "ana" and "Ágata" sit on the same line.
 */
export function fitEngravedName(
  m: TextMeasurements,
  length: number,
  width: number,
): EngravedNameFit {
  const relativeWidth = Math.max((m.left + m.right) / m.size, 1e-3);
  const ascent = m.ascent / m.size;
  const descent = m.descent / m.size;
  const relativeHeight = Math.max(ascent + descent, 0.7);

  const size = Math.min(
    (length * USABLE_LENGTH) / relativeWidth,
    (width * USABLE_HEIGHT) / relativeHeight,
    width * 0.85,
  );
  // Optical center at half the cap height, corrected if an accent or descender leaves the area.
  const limit = width / 2 - width * 0.05;
  let y = -0.345 * size;
  y = Math.min(y, limit - ascent * size);
  y = Math.max(y, -limit + descent * size);
  return { size, x: ((m.left - m.right) / 2) * (size / m.size), y };
}
