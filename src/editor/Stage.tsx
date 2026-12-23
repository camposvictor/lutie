import { t } from "../design/language";
import {
  Component,
  lazy,
  memo,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { Margin, BackdropOptions } from "../scene/index";
import { type PartGroup } from "../design";
import { useDesign, useLanguage } from "../state/index";
import { loadScene } from "./sceneClient";
import { describeGuitar } from "../design/summary";
import { Thumbnail } from "./drawings";
import { showPart, prefersReducedMotion, useCamera } from "./editorLogic";
import { isDarkGuitar, backdropLightFor } from "./tint";
import type { Inks } from "./themes/silk/inks";
import type { Act } from "./useFinale";

/** Front light: off, backlight only, half-light while a part is swapped, full. */
export type LightMood = "off" | "backlight" | "half" | "lit";

type ShowStageProps = ComponentProps<(typeof import("./ShowStage"))["ShowStage"]>;
type PosterStageProps = ComponentProps<(typeof import("./themes/silk/PosterStage"))["PosterStage"]>;

/**
 * Only loads once the guitar is on screen: kept out of the main bundle. If it never arrives, the
 * finale.css stage is used.
 */
const ShowStage = lazy(() =>
  import("./ShowStage").then(
    (m): { default: ComponentType<ShowStageProps> } => ({ default: m.ShowStage }),
    () => ({ default: () => null }),
  ),
);

/** The finale background in Silk. Without it, the flat color of its finale.css. */
const PosterStage = lazy(() =>
  import("./themes/silk/PosterStage").then(
    (m): { default: ComponentType<PosterStageProps> } => ({ default: m.PosterStage }),
    () => ({ default: () => null }),
  ),
);

interface Props {
  act: Act;
  margin: Margin;
  lightMood: LightMood;
  /** Written on the stage screen, behind the guitar. */
  screenText: string;
  /** Color of the spotlight behind the guitar. */
  light: string;
  /** Backdrop used while editing, with 3D light and shadow. */
  backdrop: BackdropOptions;
  /** Inks of the finale poster; null keeps the stage of light and smoke. */
  inks: Inks | null;
  onHover: (group: PartGroup | null) => void;
  onReady: () => void;
}

/** Compared by value: the editor creates `margin` and `backdrop` on every render. */
const isDeepEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const [x, y] = [Object.entries(a), Object.entries(b)];
  return (
    x.length === y.length && x.every(([k, v]) => isDeepEqual(v, (b as Record<string, unknown>)[k]))
  );
};

/** Hovering options or changing steps re-renders the page, but not the guitar. */
export const Stage = memo(function Stage({
  act,
  margin,
  lightMood,
  screenText,
  light,
  backdrop,
  inks,
  onHover,
  onReady,
}: Props) {
  // `memo` keeps the editor's redraw out.
  useLanguage();
  const design = useDesign((e) => e.design);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<"none" | "scene" | "drawing">("none");
  const [failure, setFailure] = useState<{ retry: () => void } | null>(null);
  // `lazy` caches a failed import: each attempt needs a new one.
  const Scene = useMemo(
    () => lazy(async () => ({ default: (await loadScene()).Scene })),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [attempt],
  );
  const isEditing = act === "editing" || act === "arriving";
  const pointerDownAt = useRef<[number, number]>([0, 0]);
  const handleReady = (kind: "scene" | "drawing") => {
    setView(kind);
    onReady();
  };

  return (
    <section
      className="editor-stage"
      aria-label={t("Sua guitarra em 3D")}
      onPointerDown={(e) => {
        pointerDownAt.current = [e.clientX, e.clientY];
      }}
      onPointerMove={(e) => {
        const [x, y] = pointerDownAt.current;
        if (e.buttons > 0 && Math.hypot(e.clientX - x, e.clientY - y) > 6)
          useCamera.setState({ isFree: true });
      }}
      onWheel={() => useCamera.setState({ isFree: true })}
      // Outside editing, neither clicks nor mouse hover reach the scene, which would select or
      // outline the part. Orbit and zoom do.
      onClickCapture={(e) => {
        if (!isEditing && (e.target as Element).closest(".editor-canvas")) e.stopPropagation();
      }}
      onPointerMoveCapture={(e) => {
        if (!isEditing && e.buttons === 0) e.stopPropagation();
      }}
      onClick={(e) => {
        // Tapping the same part again would zoom in on it, and the guitar would pass behind the
        // text.
        const [x, y] = pointerDownAt.current;
        const { focus } = useDesign.getState();
        if (focus && Math.hypot(e.clientX - x, e.clientY - y) < 6) showPart(focus, true);
      }}
    >
      {/* Outside the background: the push-in scales it, and growing smoke looks like zoom. */}
      {view === "scene" && inks && (
        <Suspense fallback={null}>
          <PosterStage act={act} inks={inks} />
        </Suspense>
      )}
      {view === "scene" && !inks && (
        <Suspense fallback={null}>
          <ShowStage
            act={act}
            margin={margin}
            colors={{
              color: light,
              accentColor: backdropLightFor({ primary: design.secondary }),
              isDark: isDarkGuitar({ primary: design.primary, secondary: design.primary }),
              strength: design.frets === "led" && design.ledLit ? 0.7 : 1,
            }}
          />
        </Suspense>
      )}
      <div className="editor-background" aria-hidden="true">
        <div className="editor-spotlight">
          <Spotlight color={light} />
        </div>
        <div className="editor-floor" />
        <StageScreen text={screenText} margin={margin} />
        <div className="editor-grain" />
      </div>
      <div className="editor-canvas" data-light-mood={lightMood}>
        <StageErrorBoundary
          key={attempt}
          onFailure={() => setFailure({ retry: () => setAttempt((n) => n + 1) })}
        >
          <Suspense>
            <Scene
              background="transparent"
              environment="light"
              margin={margin}
              backdrop={backdrop}
              description={describeGuitar(design)}
              fallback={<WebGLFallback onMount={() => handleReady("drawing")} />}
              onReady={() => handleReady("scene")}
              onFailure={({ retry }) => setFailure({ retry: retry })}
              onHover={onHover}
            />
          </Suspense>
        </StageErrorBoundary>
      </div>
      {view === "none" && !failure && (
        <p className="editor-loading" role="status">
          <Thumbnail design={design} />
          <span>{t("Preparando a sua guitarra")}</span>
        </p>
      )}
      {failure && (
        <div className="editor-failure" role="alert">
          <p>{t("Uma peça não carregou.")}</p>
          <button
            type="button"
            className="editor-button"
            onClick={() => {
              setFailure(null);
              failure.retry();
            }}
          >
            {t("Tentar de novo")}
          </button>
        </div>
      )}
    </section>
  );
}, isDeepEqual);

/** The new light fades in over the old one. */
function Spotlight({ color }: { color: string }) {
  const [shownColor, setShownColor] = useState(color);
  const [before, setBefore] = useState<string | null>(null);
  if (shownColor !== color) {
    setShownColor(color);
    if (!prefersReducedMotion()) setBefore(shownColor);
  }
  const getLightStyle = (c: string) => ({ "--light-color": c }) as CSSProperties;
  return (
    <>
      {before && <div className="editor-light" style={getLightStyle(before)} />}
      <div
        key={color}
        className="editor-light"
        data-arriving={before ? true : undefined}
        style={getLightStyle(color)}
        onAnimationEnd={() => setBefore(null)}
      />
    </>
  );
}

/** Short names widen the letters, long names narrow them: any name spans the stage. */
const fontStretchFor = (letterCount: number) =>
  letterCount <= 5 ? 118 : letterCount <= 9 ? 100 : letterCount <= 12 ? 86 : 75;

function StageScreen({ text, margin }: { text: string; margin: Margin }) {
  const container = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLSpanElement>(null);
  const { left, right } = margin;
  useLayoutEffect(() => {
    const c = container.current;
    const p = wordRef.current;
    if (!c || !p) return;
    const fitText = () => {
      p.style.fontSize = "100px";
      const fitScale = Math.min(c.clientWidth / p.offsetWidth, c.clientHeight / 88);
      p.style.fontSize = `${(100 * fitScale).toFixed(1)}px`;
    };
    fitText();
    void document.fonts.ready.then(fitText);
    const resizeObserver = new ResizeObserver(fitText);
    resizeObserver.observe(c);
    return () => resizeObserver.disconnect();
  }, [text, left, right]);
  return (
    <div
      className="editor-stage-screen"
      ref={container}
      style={{ marginLeft: left, marginRight: right }}
    >
      <span
        key={text}
        ref={wordRef}
        style={{ fontStretch: `${fontStretchFor([...text].length)}%` }}
      >
        {text}
      </span>
    </div>
  );
}

function WebGLFallback({ onMount }: { onMount: () => void }) {
  const design = useDesign((e) => e.design);
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(onMount, []);
  return (
    <div className="editor-no-3d">
      <div role="img" aria-label={describeGuitar(design)}>
        <Thumbnail design={design} />
      </div>
      <p>{t("Este navegador não mostra 3D. O desenho acompanha suas escolhas.")}</p>
    </div>
  );
}

class StageErrorBoundary extends Component<
  { onFailure: () => void; children: ReactNode },
  { hasError: boolean }
> {
  override state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  override componentDidCatch() {
    this.props.onFailure();
  }
  override render() {
    return this.state.hasError ? null : this.props.children;
  }
}
