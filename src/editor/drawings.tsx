import type { Design, PartGroup } from "../design";
import { getStrumBarColor, getFretColors } from "../design/visibleParts";
import { pickerHexFor } from "./shapes";
import { bodyDrawingId, getHeadstockExtents, getBodyExtents } from "./geometry";
import { getBodyDrawing, getHeadstockDrawing } from "./silhouettes";

/** 24-unit grid, a single 1.8 stroke with round caps and a margin of 4 all around. */
const ICON_PATHS = {
  undo: "M8.5 4.5 4 9l4.5 4.5M4 9h10.5a5.25 5.25 0 0 1 0 10.5H10",
  redo: "M15.5 4.5 20 9l-4.5 4.5M20 9H9.5a5.25 5.25 0 0 0 0 10.5H14",
  // Looks the same after half a turn: the flip button relies on it.
  flip: "M4 11.5a8 8 0 0 1 14-4.8L20 9M20 4v5h-5M20 12.5a8 8 0 0 1-14 4.8L4 15M4 20v-5h5",
  light:
    "M9.5 17.5h5M10 20.5h4M9.5 17.5c0-1.2-.4-1.9-1.2-2.7a5.75 5.75 0 1 1 7.4 0c-.8.8-1.2 1.5-1.2 2.7",
  shuffle:
    "M4 7h2.5c1.5 0 2.5.7 3.3 1.9l3.4 6.2c.8 1.2 1.8 1.9 3.3 1.9H20M4 17h2.5c1.5 0 2.5-.7 3.3-1.9M13.2 8.9C14 7.7 15 7 16.5 7H20M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5",
  close: "M6 6l12 12M18 6 6 18",
  examples: [
    "M5 4.5h4.5a.5.5 0 0 1 .5.5v4.5a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5z",
    "M14.5 4.5H19a.5.5 0 0 1 .5.5v4.5a.5.5 0 0 1-.5.5h-4.5a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5z",
    "M5 14h4.5a.5.5 0 0 1 .5.5V19a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5v-4.5a.5.5 0 0 1 .5-.5z",
    "M14.5 14H19a.5.5 0 0 1 .5.5V19a.5.5 0 0 1-.5.5h-4.5a.5.5 0 0 1-.5-.5v-4.5a.5.5 0 0 1 .5-.5z",
  ],
  back: "M10 6l-6 6 6 6M4 12h16",
} as const;
type IconName = keyof typeof ICON_PATHS;

export function Icon({ name }: { name: IconName }) {
  const paths: readonly string[] = [ICON_PATHS[name]].flat();
  return (
    <svg
      className="editor-icon"
      data-icon={name}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** The whole guitar lying down, with the design's body, headstock and colors. */
export function Thumbnail({ design }: { design: Design }) {
  const color = (group: PartGroup) => pickerHexFor(design, group);
  const body = bodyDrawingId(design, design.body);
  const { outline, front } = getBodyDrawing(body);
  const isHollow = design.fill === "hollow";
  const headstock = design.headstock && getHeadstockDrawing(design.headstock).outline;
  // Same scale for all, each centered on its own length.
  const foot = getBodyExtents(body).base;
  // The cavaquinho loses the plain stretch in the middle of the neck, and the frets move closer to
  // fit.
  const isShort = design.size === "cavaquinho";
  const neckShift = isShort ? 186 : 0;
  const neckTop = neckShift - 398;
  const top = neckShift + (design.headstock ? getHeadstockExtents(design.headstock).top : -398);
  const viewBox = `${(-top - foot) / 2 - 384} -154 768 308`;
  return (
    <svg className="editor-thumbnail" viewBox={viewBox} aria-hidden="true" focusable="false">
      <g transform="rotate(90)">
        <g className="editor-hairline" fill="none" strokeWidth="24">
          <path d={outline} />
          <rect x="-19" y={neckTop} width="38" height={89 - neckTop} />
          {headstock && <path d={headstock} transform={`translate(0 ${neckShift})`} />}
        </g>
        <path
          d={outline}
          fill={isHollow ? "none" : color("bodyOutline")}
          stroke={color("bodyOutline")}
          strokeWidth={isHollow ? 14 : 9}
        />
        {!isHollow && <path d={front} fill={color("bodyFront")} />}
        {headstock && (
          <path
            d={headstock}
            transform={`translate(0 ${neckShift})`}
            fill={color("headstockFront")}
            stroke={color("tuners")}
            strokeWidth="5"
          />
        )}
        <rect x="-19" y={neckTop} width="38" height={89 - neckTop} fill={color("neckFront")} />
        <rect x="-19" y={neckTop} width="38" height="9" fill={color("tuners")} />
        {getFretColors(design).map((hex, i) => (
          <rect
            key={i}
            className="editor-mini-fret"
            style={{ transitionDelay: `${i * 25}ms`, animationDelay: `${i * 25}ms` }}
            x="-15"
            y={neckTop + (isShort ? 16 + i * 24 : 22 + i * 30)}
            width="30"
            height={isShort ? 19 : 24}
            rx="5"
            fill={hex}
          />
        ))}
        <rect
          className="editor-minor"
          x="-15"
          y="-70"
          width="30"
          height="24"
          rx="5"
          fill={color("joystickBezel")}
        />
        <rect x="-15" y="-41" width="30" height="82" rx="6" fill={color("strumBarBezel")} />
        <rect x="-8" y="-34" width="16" height="68" rx="2" fill={getStrumBarColor(design)} />
        <rect
          className="editor-minor"
          x="-15"
          y="46"
          width="30"
          height="32"
          rx="6"
          fill={color("buttonBezel")}
        />
        {design.whammy && (
          <>
            <rect x="36" y="51" width="31" height="52" rx="7" fill={color("whammyBezel")} />
            <rect x="44" y="23" width="15" height="58" rx="3" fill={color("controls")} />
          </>
        )}
      </g>
    </svg>
  );
}
