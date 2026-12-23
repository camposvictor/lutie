import { t, translateName } from "../design/language";
import { useLayoutEffect, useRef, useState } from "react";
import { BODIES, PRESETS, getShortName } from "../design/catalog/index";
import { formatPrice, hasEngravedName, type Design } from "../design";
import { useDesign, useShop } from "../state/index";
import { encodeDesign } from "../design/shareLink";
import { announce } from "./notifications";
import { Icon, Thumbnail } from "./drawings";

/** The name belongs to the person who wrote it: switching examples does not erase it. */
const withName = (example: Design, engravedName: string): Design => ({ ...example, engravedName });

export const findCurrentExample = (design: Design) =>
  PRESETS.find(
    (p) => encodeDesign(withName(p.design, design.engravedName)) === encodeDesign(design),
  );

const getBodyName = ({ body }: Design): string => {
  const info = BODIES.find((b) => b.id === body);
  return info ? getShortName(info) : "";
};

/**
 * What lights up behind the guitar: the user's name, the name of an untouched example, or the
 * model's.
 */
export const getStageName = (design: Design): string =>
  hasEngravedName(design)
    ? design.engravedName.trim()
    : translateName(findCurrentExample(design)?.name ?? "") || getBodyName(design);

export function Examples({ onShapeChange }: { onShapeChange: () => void }) {
  const design = useDesign((e) => e.design);
  const prices = useShop((s) => s.prices);
  const { replace, randomize } = useDesign.getState();
  const current = findCurrentExample(design);
  /** A newly chosen example confirms once; one that was already current does not. */
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [randomizeCount, setRandomizeCount] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  // On phones the list scrolls sideways: it opens with the current example in view.
  useLayoutEffect(() => {
    const marked = list.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (list.current && marked)
      list.current.scrollLeft =
        marked.offsetLeft - (list.current.clientWidth - marked.offsetWidth) / 2;
  }, []);
  return (
    <div className="editor-examples" ref={list} role="group" aria-label={t("Exemplos prontos")}>
      {PRESETS.map((p) => {
        const example = withName(p.design, design.engravedName);
        return (
          <button
            key={p.id}
            type="button"
            className="editor-option editor-example"
            aria-pressed={p === current}
            data-applied={(p === current && p.id === appliedId) || undefined}
            onClick={() => {
              if (p === current) return;
              onShapeChange();
              replace(example);
              setAppliedId(p.id);
              announce(t("Exemplo {name} aplicado", { name: translateName(p.name) }));
            }}
          >
            <Thumbnail design={example} />
            <span>
              {translateName(p.name)}{" "}
              <small>{prices ? formatPrice(example, prices) : getBodyName(example)}</small>
            </span>
          </button>
        );
      })}
      <button
        type="button"
        className="editor-option editor-example editor-randomize"
        onClick={() => {
          randomize();
          setRandomizeCount((n) => n + 1);
          announce(t("Cores sorteadas"));
        }}
      >
        {/* The user's guitar, repainted right here on every shuffle. */}
        <span className="editor-randomize-preview">
          <Thumbnail design={design} />
          <i style={{ rotate: `${randomizeCount * 180}deg` }}>
            <Icon name="shuffle" />
          </i>
        </span>
        <span>
          {t("Sortear cores")} <small>{t("no corpo atual")}</small>
        </span>
      </button>
    </div>
  );
}
