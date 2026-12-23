import type { ReactElement } from "react";
import type { LanguageId } from "../design/language";

const stripes = (direction: "rows" | "columns", colors: readonly [string, string, string]) =>
  colors.map((fill, i) => (
    <path
      key={fill}
      fill={fill}
      d={direction === "rows" ? `M0 ${i * 6}h27v6H0z` : `M${i * 9} 0h9v18H${i * 9}z`}
    />
  ));

const STAR_ROWS = [1.9, 4.8, 7.7];
const STAR_COLUMNS = [1.9, 4.6, 7.3, 10];

/** Simplified for 27 by 18: no coat of arms, and dots for stars. */
const DRAWINGS: Record<LanguageId, ReactElement | ReactElement[]> = {
  en: (
    <>
      <path fill="#fff" d="M0 0h27v18H0z" />
      <path stroke="#b22234" strokeWidth="2" d="M0 1h27M0 5h27M0 9h27M0 13h27M0 17h27" />
      <path fill="#3c3b6e" d="M0 0h12v10H0z" />
      {STAR_ROWS.flatMap((y) =>
        STAR_COLUMNS.map((x) => <circle key={`${x} ${y}`} cx={x} cy={y} r=".75" fill="#fff" />),
      )}
    </>
  ),
  "pt-BR": (
    <>
      <path fill="#009739" d="M0 0h27v18H0z" />
      <path fill="#fedd00" d="m13.5 2 10.8 7-10.8 7L2.7 9z" />
      <circle cx="13.5" cy="9" r="4.1" fill="#012169" />
      <path fill="none" stroke="#fff" strokeWidth="1" d="M9.6 8.2c2.9-.5 5.7.2 7.7 2.2" />
    </>
  ),
  es: (
    <>
      <path fill="#c60b1e" d="M0 0h27v18H0z" />
      <path fill="#ffc400" d="M0 4.5h27v9H0z" />
    </>
  ),
  fr: stripes("columns", ["#0055a4", "#fff", "#ef4135"]),
  de: stripes("rows", ["#000", "#d00", "#ffce00"]),
  it: stripes("columns", ["#009246", "#fff", "#ce2b37"]),
};

/** Drawn here because Windows shows no flag emoji. Always next to the language's name. */
export const Flag = ({ language }: { language: LanguageId }) => (
  <svg className="editor-flag" viewBox="0 0 27 18" aria-hidden="true" focusable="false">
    {DRAWINGS[language]}
  </svg>
);
