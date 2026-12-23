import { t, translateName } from "../design/language";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import type { PartGroup } from "../design";
import { getStartup, isFullCustomization, useDesign, useLanguage } from "../state/index";
import { decodeDesign, readFragment } from "../design/shareLink";
import { useShortcuts } from "./useShortcuts";
import { withScene } from "./sceneClient";
import { announce, notify } from "./notifications";
import { LanguagePicker } from "./LanguagePicker";
import { Notices } from "./Notices";
import { toolbarHeight } from "./toolbar";
import { Credits } from "./Credits";
import { formatReais } from "../design/catalog/index";
import { Brand } from "./Brand";
import { Icon } from "./drawings";
import type { FinalAction } from "./finalAction";
import { Examples, getStageName, findCurrentExample } from "./Examples";
import { Finale } from "./Finale";
import {
  isFocusFromInterface,
  showPart,
  stepForPart,
  getSteps,
  currentColorRole,
  useCamera,
  useMedia,
  usePrice,
  useRecolorNotice,
  type BaseColor,
  type Step,
} from "./editorLogic";
import { getBackgroundColors, BACKDROP_PAINTING, SHADOW_STRENGTH } from "./background";
import { backdropLightFor } from "./tint";
import { StepOptions } from "./StepOptions";
import { Stage } from "./Stage";
import { Steps } from "./Steps";
import { StepTitle } from "./StepTitle";
import { ThemePicker } from "./themes/ThemePicker";
import { useThemeVisuals } from "./themes/useThemeVisuals";
import { useFinale } from "./useFinale";
import "./actions.css";
import "./editor.css";
import "./toolbar.css";
import "./finale.css";
import "./mobile.css";

/**
 * Px the interface covers on the other sides of the guitar while editing. The bottom one comes from
 * the toolbar.
 */
const MARGINS = {
  wide: { top: 84, right: 40, left: 40 },
  short: { top: 62, right: 24, left: 24 },
  narrow: { top: 74, right: 4, left: 4 },
} as const;

/** Phone in landscape. The largest ones are more than 900 px wide. */
const SHORT_LANDSCAPE_QUERY =
  "(max-width: 960px) and (max-height: 520px) and (orientation: landscape)";
/**
 * Guitar on one side, controls on the other. In portrait with the keyboard open, the screen is also
 * wider than it is tall.
 */
const LANDSCAPE_QUERY = `(min-width: 480px) and ${SHORT_LANDSCAPE_QUERY}`;
const NARROW_QUERY = `(max-width: 899px), ${SHORT_LANDSCAPE_QUERY}`;
/** Phone in portrait with the browser bars showing, and small ones. The CSS has the same cuts. */
const LOW_QUERY = "(max-width: 899px) and (max-height: 700px) and (orientation: portrait)";
const TINY_QUERY = "(max-width: 899px) and (max-height: 500px) and (orientation: portrait)";
/** With the keyboard open, there is no room left for the options. */
const SHORT_QUERY = "(max-width: 899px) and (max-height: 600px)";
/** How much the toolbar shrinks in `TINY_QUERY`: mobile.css. */
const TINY_SAVING = 40;

/** What is open. */
interface Place {
  step: Step;
  base: BaseColor;
  part: PartGroup | null;
  /** Last open part: on returning to the list, keyboard focus lands on it. */
  previous: PartGroup | null;
  isExamplesOpen: boolean;
}

export default function Editor({ finalAction }: { finalAction: FinalAction }) {
  useInvalidLinkNotice();
  // A new language redraws everything below.
  useLanguage();
  const design = useDesign((e) => e.design);
  const isNarrow = useMedia(NARROW_QUERY);
  const isShortDesktop = useMedia("(max-height: 799px)");
  const isLandscape = useMedia(LANDSCAPE_QUERY);
  const isSmall = useMedia("(max-width: 740px)");
  const lacksOptionsRoom = useMedia(SHORT_QUERY);
  const isLow = useMedia(LOW_QUERY);
  const isTiny = useMedia(TINY_QUERY);
  const [place, setPlace] = useState<Place>({
    step: "body",
    base: "primary",
    part: null,
    previous: null,
    // A link to an untouched example opens the list it is in, already marked.
    isExamplesOpen:
      getStartup().source === "link" && findCurrentExample(getStartup().design) !== undefined,
  });
  const { step, base, part, isExamplesOpen } = place;
  const [hoveredPart, setHoveredPart] = useState<PartGroup | null>(null);
  const [previewedColor, setPreviewedColor] = useState<string | null>(null);
  /** The zoomed-in guitar passes behind the interface. */
  const [covers, setCovers] = useState(false);
  const isBackView = useCamera((c) => c.isBackView);
  const isFree = useCamera((c) => c.isFree);
  const root = useRef<HTMLDivElement>(null);

  const safeEdges = useSafeEdges(root);
  const keyboard = useVirtualKeyboard();
  const isTyping = lacksOptionsRoom && keyboard.isOpen && place.step === "engravedName";

  const goToStep = useCallback((next: Step) => {
    setPlace((l) => ({ ...l, step: next, part: null, previous: null, isExamplesOpen: false }));
    setPreviewedColor(null);
    useRecolorNotice.setState({ text: null });
    showPart(next === "frets" ? "frets" : null);
  }, []);

  const goToPart = useCallback((next: PartGroup | null, fromTouch = false) => {
    setPreviewedColor(null);
    useRecolorNotice.setState({ text: null });
    const { design } = useDesign.getState();
    const destination = next ? stepForPart(design, next) : "parts";
    // Without the parts step, touching a part opens the color it is wearing.
    if (next && destination === "parts" && !isFullCustomization()) {
      setPlace({
        step: "colors",
        base: currentColorRole(design, next),
        part: null,
        previous: null,
        isExamplesOpen: false,
      });
      return showPart(null, fromTouch);
    }
    setPlace((l) => ({
      ...l,
      step: destination,
      part: destination === "parts" ? next : null,
      previous: next ? null : l.part,
      isExamplesOpen: false,
    }));
    // On the name step, the part outline would cover the letters.
    showPart(
      destination === "engravedName"
        ? null
        : destination === "frets" && !fromTouch
          ? "frets"
          : next,
      fromTouch,
    );
  }, []);

  const toggleExamples = () => {
    if (isExamplesOpen) return goToStep(step);
    setPlace((l) => ({ ...l, part: null, isExamplesOpen: true }));
    showPart(null);
  };

  // Tapping a part in 3D does the same as tapping its drawing.
  useEffect(
    () =>
      useDesign.subscribe(({ focus }, before) => {
        if (focus && focus !== before.focus && !isFocusFromInterface())
          queueMicrotask(() => goToPart(focus, true));
        // The open part is no longer on the guitar, for example after an undo.
        if (!focus && before.focus) setPlace((l) => (l.part ? { ...l, part: null } : l));
      }),
    [goToPart],
  );

  // A new outline sends the camera back to the front: the title and the button go along.
  useEffect(
    () =>
      useDesign.subscribe(({ design: next }, { design: before }) => {
        if (
          next.size !== before.size ||
          next.body !== before.body ||
          next.headstock !== before.headstock
        )
          useCamera.setState({ isBackView: false, isFree: false });
      }),
    [],
  );

  // From Finalizar until the return: useFinale.ts, Finale.tsx and finale.css.
  const finale = useFinale({
    onExit: () => {
      goToStep(step);
      requestAnimationFrame(() =>
        root.current?.querySelector<HTMLElement>(".editor-top-bar .editor-primary-button")?.focus(),
      );
    },
  });
  const { moment, dimForShapeChange } = finale;
  const isPresent = finale.act === "editing" || finale.act === "arriving";
  useShortcuts(isPresent);
  const startFinale = () => {
    setPreviewedColor(null);
    finale.startFinale();
  };

  // Number keys, one per step; Esc leaves the part or the examples.
  useEffect(() => {
    if (!isPresent) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, dialog")) return;
      if (e.key === "Escape") {
        if (part) return goToPart(null);
        if (!isExamplesOpen) return;
        goToStep(step);
        root.current?.querySelector<HTMLElement>(".editor-examples-toggle")?.focus();
      }
      const p = getSteps()[Number(e.key) - 1];
      if (p) goToStep(p.id);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goToPart, isExamplesOpen, goToStep, step, part, isPresent]);

  const size = isNarrow ? "narrow" : isShortDesktop ? "short" : "wide";
  const isPartListOpen = step === "parts" && !part && !isExamplesOpen;
  const bottom = toolbarHeight(size, isPartListOpen) + safeEdges.base - (isTiny ? TINY_SAVING : 0);
  /** Px the title takes beyond the usual on a short screen: the guitar moves down to clear it. */
  const titleExtra = !isLow || isExamplesOpen ? 0 : getTitleExtra();
  function getTitleExtra() {
    if (step === "engravedName") return isTiny ? 46 : lacksOptionsRoom ? 18 : 0;
    if (step !== "body") return 0;
    if (isTiny) return 28;
    if (isBackView) return 66;
    return lacksOptionsRoom ? 12 : 0;
  }
  const phoneSize = isTiny ? "tiny" : lacksOptionsRoom ? "small" : isLow ? "low" : "narrow";
  const margin =
    finale.margin(isNarrow ? phoneSize : size, isLandscape, safeEdges) ??
    (isLandscape
      ? {
          top: 56 + safeEdges.top,
          right: Math.round(innerWidth * (isSmall ? 0.58 : 0.51)),
          base: 16 + safeEdges.base,
          left: 8 + safeEdges.left,
        }
      : {
          ...MARGINS[size],
          top: MARGINS[size].top + safeEdges.top + titleExtra,
          base: Math.max(isTyping ? 12 : bottom, keyboard.covers + 8),
        });
  const led = design.frets === "led" && design.ledLit;
  const { theme, inks, variables } = useThemeVisuals(root, design, isPresent && covers, isNarrow);

  const backdrop = {
    painting: BACKDROP_PAINTING,
    colors: getBackgroundColors(design),
    shadow: SHADOW_STRENGTH,
    strength: led ? 0.65 : 1,
    isPresent,
    onCoverChange: setCovers,
  };

  return (
    <div
      className="editor"
      ref={root}
      {...finale.dataAttributes}
      style={{ "--toolbar-height": `${bottom}px`, ...variables } as CSSProperties}
      data-visual={theme}
      data-theme="light"
      data-covers={covers || undefined}
      data-led={led || undefined}
      data-part-list-open={isPartListOpen || undefined}
      data-typing={isTyping || undefined}
      data-back-view={isBackView || undefined}
      data-free-camera={isFree || undefined}
    >
      <Stage
        act={finale.act}
        margin={margin}
        lightMood={finale.lightMood}
        screenText={getStageName(design)}
        light={backdropLightFor(design)}
        backdrop={backdrop}
        inks={inks}
        onHover={setHoveredPart}
        onReady={finale.lightUp}
      />
      {moment === "building" && (
        <>
          <TopBar
            isExamplesOpen={isExamplesOpen}
            onToggleExamples={toggleExamples}
            startLabel={translateName(finalAction.startLabel)}
            onStartFinale={startFinale}
          />
          <StepTitle
            step={step}
            base={base}
            part={part}
            isExamplesOpen={isExamplesOpen}
            previewedColor={previewedColor}
            onShapeChange={dimForShapeChange}
          />
          <section
            className="editor-tray"
            aria-label={t("Opções")}
            data-step={isExamplesOpen ? "examples" : step}
            key={`${isExamplesOpen ? "examples" : step} ${part ?? ""}`}
          >
            {isExamplesOpen ? (
              <Examples onShapeChange={dimForShapeChange} />
            ) : (
              <StepOptions
                {...place}
                hoveredPart={hoveredPart}
                onSelectBase={(next) => setPlace((l) => ({ ...l, base: next }))}
                onOpenPart={goToPart}
                onPreviewColor={setPreviewedColor}
                onShapeChange={dimForShapeChange}
              />
            )}
          </section>
          <Steps current={isExamplesOpen ? null : step} design={design} onNavigate={goToStep} />
          {!isNarrow && <Credits />}
        </>
      )}
      <Finale finale={finale} action={finalAction} />
      <Notices />
    </div>
  );
}

interface TopBarProps {
  isExamplesOpen: boolean;
  onToggleExamples: () => void;
  startLabel: string;
  onStartFinale: () => void;
}

function TopBar({ isExamplesOpen, onToggleExamples, startLabel, onStartFinale }: TopBarProps) {
  const { design, canUndo, canRedo, undo, redo } = useDesign();
  const price = usePrice(design);
  const isBackView = useCamera((c) => c.isBackView);
  return (
    <header className="editor-top-bar">
      <Brand />
      <div className="editor-tools" role="group" aria-label={t("Ferramentas")}>
        <button
          type="button"
          className="editor-button editor-examples-toggle"
          aria-expanded={isExamplesOpen}
          onClick={onToggleExamples}
        >
          <Icon name="examples" />
          <span className="editor-label">{t("Exemplos")}</span>
        </button>
        <button
          type="button"
          className="editor-button editor-flip"
          aria-label={isBackView ? t("Ver frente") : t("Ver verso")}
          onClick={() => {
            withScene((c) => (isBackView ? c.viewFront() : c.viewBack()));
            useCamera.setState({ isBackView: !isBackView, isFree: false });
          }}
        >
          <Icon name="flip" />
          <span className="editor-label">{isBackView ? t("Ver frente") : t("Ver verso")}</span>
        </button>
        {/* On phones this pair leaves the row, for the free corner of the scene. */}
        <span className="editor-history">
          {/* aria-disabled keeps keyboard focus on the button when history runs out. */}
          <button
            type="button"
            className="editor-icon-button"
            aria-label={t("Desfazer")}
            title={t("Desfazer")}
            aria-disabled={!canUndo}
            onClick={() => {
              if (!canUndo) return;
              undo();
              announce(t("Desfeito"));
            }}
          >
            <Icon name="undo" />
          </button>
          <button
            type="button"
            className="editor-icon-button"
            aria-label={t("Refazer")}
            title={t("Refazer")}
            aria-disabled={!canRedo}
            onClick={() => {
              if (!canRedo) return;
              redo();
              announce(t("Refeito"));
            }}
          >
            <Icon name="redo" />
          </button>
        </span>
        <LanguagePicker />
        <ThemePicker />
      </div>
      {price && (
        <p className="editor-price">
          <strong key={price.total}>{formatReais(price.total)}</strong>
          <span>{price.onRequest.length > 0 ? t("+ itens a consultar") : t("preço estimado")}</span>
        </p>
      )}
      <button
        type="button"
        className="key primary small editor-primary-button"
        onClick={onStartFinale}
      >
        <span className="face">{startLabel}</span>
      </button>
    </header>
  );
}

/**
 * Px taken by the camera cutout and the gesture bar: on phones, the `padding` of `.editor`
 * (mobile.css).
 */
function useSafeEdges(root: RefObject<HTMLElement | null>) {
  const [safeEdges, setSafeEdges] = useState({ top: 0, base: 0, left: 0 });
  useEffect(() => {
    const measure = () => {
      if (!root.current) return;
      const e = getComputedStyle(root.current);
      const next = {
        top: parseFloat(e.paddingTop) || 0,
        base: parseFloat(e.paddingBottom) || 0,
        left: parseFloat(e.paddingLeft) || 0,
      };
      setSafeEdges((b) =>
        b.top === next.top && b.base === next.base && b.left === next.left ? b : next,
      );
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [root]);
  return safeEdges;
}

/** Height difference, in px, that only a keyboard causes; the browser bar takes less. */
const MIN_KEYBOARD_HEIGHT = 120;

/**
 * Whether the keyboard is open on the name field, and how many px it covers. On iPhone and in
 * Chrome it overlays the page; in in-app browsers the window shrinks instead, and `covers` is 0.
 * Focus alone is not enough: on Android, closing the keyboard leaves focus on the field.
 */
function useVirtualKeyboard() {
  const [keyboard, setKeyboard] = useState({ isOpen: false, covers: 0 });
  useEffect(() => {
    const viewport = window.visualViewport;
    let width = innerWidth;
    let fullHeight = innerHeight;
    const measure = () => {
      // Rotating the device restarts the measurement.
      fullHeight = innerWidth === width ? Math.max(fullHeight, innerHeight) : innerHeight;
      width = innerWidth;
      const visibleHeight = viewport ? viewport.height * viewport.scale : innerHeight;
      const isOpen =
        document.activeElement?.id === "editor-name" &&
        fullHeight - visibleHeight > MIN_KEYBOARD_HEIGHT;
      const hiddenHeight = Math.round(innerHeight - visibleHeight);
      const covers = isOpen && hiddenHeight > MIN_KEYBOARD_HEIGHT ? hiddenHeight : 0;
      setKeyboard((t) => (t.isOpen === isOpen && t.covers === covers ? t : { isOpen, covers }));
    };
    // When leaving the field, the new focus only takes effect after the event.
    const measureLater = () => queueMicrotask(measure);
    document.addEventListener("focusin", measure);
    document.addEventListener("focusout", measureLater);
    window.addEventListener("resize", measure);
    viewport?.addEventListener("resize", measure);
    return () => {
      document.removeEventListener("focusin", measure);
      document.removeEventListener("focusout", measureLater);
      window.removeEventListener("resize", measure);
      viewport?.removeEventListener("resize", measure);
    };
  }, []);
  return keyboard;
}

function useInvalidLinkNotice() {
  useEffect(() => {
    if (getStartup().isLinkInvalid)
      notify(t("Este link não é válido ou é antigo. Abrimos a guitarra padrão."), "error");
    const checkLink = () => {
      const text = readFragment(window.location.hash);
      if (text !== null && !decodeDesign(text))
        notify(t("Este link não é válido ou é antigo. Mantivemos a sua guitarra."), "error");
    };
    window.addEventListener("hashchange", checkLink);
    return () => window.removeEventListener("hashchange", checkLink);
  }, []);
}
