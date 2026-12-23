/** Step bar: each tab is a live drawing of the part it changes. */
import { t } from "../design/language";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Design } from "../design";
import { getSteps, type Step } from "./editorLogic";
import { stepSignature, StepDrawing } from "./stepDrawings";
import "./steps.css";

/** Duration of the gesture and of the notice dot; changes in quick succession count as one. */
const GESTURE_MS = 1300;
/** Pause after which a new change replays the gesture. */
const QUIET_MS = 350;

interface StepTabProps {
  index: number;
  step: Step;
  name: string;
  current: boolean;
  design: Design;
  onNavigate: (step: Step) => void;
}

function StepTab({ index, step, name, current, design, onNavigate }: StepTabProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const signature = stepSignature(step, design);
  const before = useRef({ current, signature, time: -Infinity });

  // The gesture plays once when the tab is chosen and when what it represents changes; never when
  // the editor opens.
  useEffect(() => {
    const { current: a } = before;
    const hasChanged = a.signature !== signature;
    const justSelected = current && !a.current;
    a.signature = signature;
    a.current = current;
    if (!hasChanged && !justSelected) return;
    const now = performance.now();
    const isInSequence = !justSelected && now - a.time < QUIET_MS;
    a.time = now;
    const el = buttonRef.current;
    if (!el || isInSequence) return;
    delete el.dataset.gesture;
    void el.offsetWidth; // restarts the animation of the previous gesture
    el.dataset.gesture = hasChanged && !current ? "changed" : "chosen";
  }, [current, signature]);

  // Once the gesture ends, the tab returns to rest without depending on each animation's end.
  useEffect(() => {
    const endTimer = setTimeout(() => delete buttonRef.current?.dataset.gesture, GESTURE_MS);
    return () => clearTimeout(endTimer);
  }, [current, signature]);

  return (
    <button
      ref={buttonRef}
      type="button"
      className="editor-step"
      data-tab={step}
      aria-current={current ? "step" : undefined}
      title={t("Tecla {n}", { n: index + 1 })}
      onClick={() => onNavigate(step)}
    >
      <StepDrawing step={step} design={design} />
      <span>{name}</span>
      <i className="step-notice" aria-hidden="true" />
    </button>
  );
}

/** Each step is a drawing of the part it changes, as it currently looks on the guitar. */
export function Steps({
  current,
  design,
  onNavigate,
}: {
  current: Step | null;
  design: Design;
  onNavigate: (step: Step) => void;
}) {
  // In the examples no tab is current: the marker fades out where it was.
  const steps = getSteps();
  const index = steps.findIndex((p) => p.id === current);
  const [last, setLast] = useState(Math.max(index, 0));
  if (index >= 0 && index !== last) setLast(index);
  return (
    <nav className="editor-steps" aria-label={t("Passos")}>
      {steps.map((p, i) => (
        <StepTab
          key={p.id}
          index={i}
          step={p.id}
          name={t(p.name)}
          current={p.id === current}
          design={design}
          onNavigate={onNavigate}
        />
      ))}
      <i
        className="step-marker"
        aria-hidden="true"
        data-outside={index < 0 || undefined}
        style={{ "--current-step": last } as CSSProperties}
      />
    </nav>
  );
}
