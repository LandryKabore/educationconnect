import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNativeBack } from "@/lib/nativeBack";
import { EDU, T } from "./theme";

/**
 * Guided tour (« coach marks »): a dark veil with a hole around the explained element,
 * a Driver.js-style white outline that hugs the target (same size + border-radius, ~3px pad,
 * light opacity pulse), and a white bubble « Étape 2 sur 4 » with Passer / ‹ / Suivant
 * (« C’est parti ! » on the last step).
 *
 * Usage in a screen:
 *   const tour = useTabTour("messages-parent", steps);          // steps: CoachMarkStep[]
 *   <div {...coachTarget("msg.write")}>…</div>                  // each explained element
 *   <TourHelpButton onDark={false} onClick={tour.start} {...coachTarget("msg.help")} />
 *   useEffect(() => { if (ready) tour.autoStartOnce(); }, [ready]);
 *   {tour.overlay}
 */
export type CoachMarkStep = {
  /** Same id as the `coachTarget(id)` of the element to highlight. */
  id: string;
  /** Icon shown in the bubble (a lucide icon element). */
  icon?: ReactNode;
  title: string;
  message: string;
  /** Shorter title on narrow / short viewports (Galaxy J3-class). */
  shortTitle?: string;
  /** Shorter body on narrow / short viewports. */
  shortMessage?: string;
  /** Drop this step when the viewport is compact (dense tours). */
  skipOnCompact?: boolean;
  /** Interactive step: « Suivant » waits until `actionDone`. */
  requiresAction?: boolean;
  doneMessage?: string;
  shortDoneMessage?: string;
};

/** Marks an element as a stop of a guided tour. */
export function coachTarget(id: string) {
  return { "data-coach": id } as const;
}

function findTarget(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-coach="${CSS.escape(id)}"]`);
}

function visible(el: HTMLElement | null) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

const storageKey = (key: string) => `edufaso.tour.${key}.v1`;

/** Whether the tour of this tab was already seen (or skipped). */
export function tourDone(key: string) {
  try {
    return localStorage.getItem(storageKey(key)) === "1";
  } catch {
    return true;
  }
}

/** Galaxy J3 ≈ 360×640 CSS; treat ≤360 / short height as compact. */
export function isCompactViewport(vw = typeof window !== "undefined" ? window.innerWidth : 390, vh = typeof window !== "undefined" ? window.innerHeight : 844) {
  return vw <= 360 || vh < 560;
}

export type CoachBubbleChrome = {
  margin: number;
  gap: number;
  arrowH: number;
  maxW: number;
  pad: number;
  radius: number;
  icon: number;
  iconSvg: number;
  stepFs: number;
  titleFs: number;
  bodyFs: number;
  btnFs: number;
  headerGap: number;
  sectionMt: number;
  /** Soft cap so the bubble never eats the whole screen. */
  maxH: number;
};

/** Padding / fonts / max-width for the coach bubble from the current viewport. */
export function coachBubbleChrome(vw: number, vh: number): CoachBubbleChrome {
  const narrow = vw <= 360;
  const short = vh < 560;
  const compact = narrow || short;
  const margin = narrow ? 10 : compact ? 12 : 16;
  const maxW = narrow ? Math.min(vw - margin * 2, 300) : compact ? Math.min(vw - margin * 2, 320) : Math.min(vw - margin * 2, 360);
  return {
    margin,
    gap: compact ? 8 : 12,
    arrowH: compact ? 10 : 12,
    maxW,
    pad: narrow ? 10 : compact ? 12 : 16,
    radius: compact ? 16 : 20,
    icon: narrow ? 30 : compact ? 32 : 36,
    iconSvg: compact ? 14 : 16,
    stepFs: compact ? 10 : 11,
    titleFs: narrow ? 14 : compact ? 15 : 17,
    bodyFs: narrow ? 12 : compact ? 13 : 15,
    btnFs: compact ? 14 : 15,
    headerGap: compact ? 8 : 10,
    sectionMt: compact ? 8 : 12,
    maxH: Math.max(140, vh - margin * 2),
  };
}

type PlaceTarget = { x: number; y: number; w: number; h: number };

export type CoachBubblePlacement = {
  width: number;
  left: number;
  top: number;
  below: boolean;
  arrowX: number;
};

function overlapsVertically(aTop: number, aH: number, bTop: number, bH: number, pad = 2) {
  return !(aTop + aH <= bTop - pad || aTop >= bTop + bH + pad);
}

/**
 * Place the bubble under/above the spotlight, clamped inside the viewport.
 * When `avoidOverlap` (interactive hole), prefer a side that leaves the target tappable.
 */
export function placeCoachBubble(
  vw: number,
  vh: number,
  target: PlaceTarget,
  bubbleH: number,
  chrome: Pick<CoachBubbleChrome, "margin" | "gap" | "arrowH" | "maxW" | "maxH">,
  avoidOverlap = false,
): CoachBubblePlacement {
  const { margin, gap, arrowH, maxW, maxH } = chrome;
  const width = Math.min(vw - margin * 2, maxW);
  const height = Math.min(Math.max(bubbleH, 1), maxH);
  const topBound = margin;
  const bottomBound = vh - margin;
  const spaceBelow = bottomBound - (target.y + target.h);
  const spaceAbove = target.y - topBound;
  const need = height + arrowH + gap;

  let below = spaceBelow >= need || spaceBelow >= spaceAbove;
  if (avoidOverlap) {
    if (spaceBelow >= need) below = true;
    else if (spaceAbove >= need) below = false;
    else below = spaceBelow >= spaceAbove;
  }

  const place = (preferBelow: boolean) => {
    let top = preferBelow ? target.y + target.h + gap + arrowH : target.y - gap - arrowH - height;
    top = Math.min(Math.max(top, topBound), Math.max(topBound, bottomBound - height));
    return top;
  };

  let bubbleTop = place(below);
  if (avoidOverlap && overlapsVertically(bubbleTop, height, target.y, target.h)) {
    const altBelow = !below;
    const altTop = place(altBelow);
    if (!overlapsVertically(altTop, height, target.y, target.h)) {
      below = altBelow;
      bubbleTop = altTop;
    } else {
      // Last resort: park on the side with more free space (still clamped).
      below = spaceBelow >= spaceAbove;
      bubbleTop = place(below);
    }
  }

  // Horizontal clamp — never spill past the side margins on long/narrow screens.
  const centerX = Math.min(Math.max(target.x + target.w / 2, margin + width / 2), vw - margin - width / 2);
  const left = Math.min(Math.max(centerX - width / 2, margin), Math.max(margin, vw - margin - width));
  const arrowMin = Math.min(24, width / 2);
  const arrowX = Math.min(Math.max(target.x + target.w / 2 - left, arrowMin), width - arrowMin);

  return { width, left, top: bubbleTop, below, arrowX };
}

function truncateWords(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 40 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}

function resolveStepCopy(step: CoachMarkStep, compact: boolean, actionDone: boolean) {
  const title = compact && step.shortTitle ? step.shortTitle : step.title;
  if (step.requiresAction && actionDone) {
    const done = compact && step.shortDoneMessage ? step.shortDoneMessage : (step.doneMessage ?? step.message);
    return { title, message: compact && !step.shortDoneMessage && !step.doneMessage ? truncateWords(done, 100) : done };
  }
  const raw = compact && step.shortMessage ? step.shortMessage : step.message;
  return { title, message: compact && !step.shortMessage ? truncateWords(raw, 110) : raw };
}

/** Per-tab tour (iOS `TabTour`): start / autoStartOnce / the overlay element to render. */
export function useTabTour(key: string, catalog: CoachMarkStep[] | (() => CoachMarkStep[]), opts?: { actionDone?: boolean; actionView?: (s: CoachMarkStep) => ReactNode }) {
  const [steps, setSteps] = useState<CoachMarkStep[]>([]);
  const [index, setIndex] = useState(0);
  const [showing, setShowing] = useState(false);
  const scheduled = useRef(false);
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;

  const start = useCallback(() => {
    const all = typeof catalogRef.current === "function" ? catalogRef.current() : catalogRef.current;
    const compact = isCompactViewport();
    const shown = all.filter((s) => visible(findTarget(s.id)) && !(compact && s.skipOnCompact));
    if (shown.length === 0) {
      // Targets not painted yet (slow data / skeleton): let autoStart retry.
      scheduled.current = false;
      return false;
    }
    setSteps(shown);
    setIndex(0);
    setShowing(true);
    return true;
  }, []);

  /** First visit only: waits for the screen to settle, then runs the tour (retries if empty). */
  const autoStartOnce = useCallback(() => {
    if (tourDone(key) || scheduled.current) return;
    scheduled.current = true;
    let attempt = 0;
    const tryStart = () => {
      if (tourDone(key)) return;
      if (start()) return;
      attempt += 1;
      if (attempt >= 8) return;
      scheduled.current = true;
      window.setTimeout(tryStart, 700);
    };
    window.setTimeout(tryStart, 900);
  }, [key, start]);

  const finish = useCallback(() => {
    try {
      localStorage.setItem(storageKey(key), "1");
    } catch {
      /* private mode */
    }
    setShowing(false);
  }, [key]);

  const overlay = showing ? (
    <CoachMarkOverlay
      steps={steps}
      index={index}
      setIndex={setIndex}
      actionDone={opts?.actionDone}
      actionView={opts?.actionView}
      onFinish={finish}
    />
  ) : null;

  return { start, autoStartOnce, finish, showing, index, overlay };
}

type Rect = { x: number; y: number; w: number; h: number; radius: string };

/** Driver.js-style stage: hug the target with a tiny pad, keep corner radii concentric. */
const HIGHLIGHT_PAD = 3;

function expandRadius(value: string, pad: number): string {
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return `${pad}px`;
  // Percent radii stay as-is (they already scale with the box).
  if (value.trim().endsWith("%")) return value.trim();
  return `${Math.max(0, n) + pad}px`;
}

function targetRadius(el: HTMLElement, pad: number): string {
  const s = getComputedStyle(el);
  const tl = expandRadius(s.borderTopLeftRadius, pad);
  const tr = expandRadius(s.borderTopRightRadius, pad);
  const br = expandRadius(s.borderBottomRightRadius, pad);
  const bl = expandRadius(s.borderBottomLeftRadius, pad);
  return `${tl} ${tr} ${br} ${bl}`;
}

function measureHighlight(el: HTMLElement | null): Rect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  const pad = HIGHLIGHT_PAD;
  return {
    x: r.left - pad,
    y: r.top - pad,
    w: r.width + pad * 2,
    h: r.height + pad * 2,
    radius: targetRadius(el, pad),
  };
}

function sameRect(a: Rect | null, b: Rect | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.radius === b.radius;
}

/** Expand an already-measured 4-corner radius string by `extra` px (for a concentric outer ring). */
function bumpRadius(radius: string, extra: number): string {
  return radius
    .split(/\s+/)
    .map((part) => {
      if (part.endsWith("%")) return part;
      const n = Number.parseFloat(part);
      return Number.isFinite(n) ? `${n + extra}px` : part;
    })
    .join(" ");
}

export function CoachMarkOverlay({
  steps,
  index,
  setIndex,
  accent = EDU.teal,
  actionDone = false,
  actionView,
  onFinish,
}: {
  steps: CoachMarkStep[];
  index: number;
  setIndex: (i: number) => void;
  accent?: string;
  actionDone?: boolean;
  actionView?: (s: CoachMarkStep) => ReactNode;
  onFinish: () => void;
}) {
  const step = steps[index];
  const isLast = index >= steps.length - 1;
  const waiting = !!step?.requiresAction && !actionDone;
  const [rect, setRect] = useState<Rect | null>(null);
  const [appeared, setAppeared] = useState(false);
  const [closing, setClosing] = useState(false);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [bubbleH, setBubbleH] = useState(200);
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== "undefined" ? window.innerWidth : 390,
    vh: typeof window !== "undefined" ? window.innerHeight : 844,
  }));

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    setAppeared(false);
    window.setTimeout(onFinish, 220);
  }, [closing, onFinish]);
  const next = () => {
    if (closing || waiting) return;
    if (isLast) close();
    else setIndex(index + 1);
  };
  useNativeBack(close, !closing);

  // Keep bubble chrome in sync with rotate / resize (J3 ↔ larger phones).
  useEffect(() => {
    const sync = () => setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, []);

  // scroll the target into view, then measure it (and keep it measured while scrolling / resizing)
  useLayoutEffect(() => {
    if (!step) return;
    const el = findTarget(step.id);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    let raf = 0;
    const measure = () => {
      const nextRect = measureHighlight(findTarget(step.id));
      setRect((prev) => (sameRect(prev, nextRect) ? prev : nextRect));
      raf = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(raf);
  }, [step]);

  useEffect(() => {
    const id = requestAnimationFrame(() => setAppeared(true));
    // no scrolling under the tour
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(id);
      document.body.style.overflow = prev;
    };
  }, []);

  useLayoutEffect(() => {
    if (!bubbleRef.current) return;
    const h = bubbleRef.current.offsetHeight;
    setBubbleH((prev) => (prev === h ? prev : h));
  }, [step, actionDone, viewport]);

  if (!step || typeof document === "undefined") return null;

  const { vw, vh } = viewport;
  const compact = isCompactViewport(vw, vh);
  const chrome = coachBubbleChrome(vw, vh);
  const target = rect ?? { x: vw / 2, y: vh / 2, w: 0, h: 0, radius: "8px" };
  const holeOpen = waiting;
  const place = placeCoachBubble(vw, vh, target, bubbleH, chrome, holeOpen);
  const { title, message } = resolveStepCopy(step, compact, actionDone);

  // Interactive steps leave the spotlight hole open so the real control underneath
  // stays tappable (e.g. parent « Changer d’enfant »). A full-screen catcher would
  // swallow those taps — Suivant stays disabled and the UI never changes.

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 z-[300] transition-opacity duration-200",
        appeared ? "opacity-100" : "opacity-0",
        holeOpen && "pointer-events-none",
      )}
      role="dialog"
      aria-modal="true"
      aria-label={`Guide : ${title}`}
    >
      {holeOpen ? (
        <>
          <button
            type="button"
            aria-hidden
            tabIndex={-1}
            className="pointer-events-auto absolute left-0 right-0 top-0 cursor-default"
            style={{ height: Math.max(0, target.y) }}
            onClick={next}
          />
          <button
            type="button"
            aria-hidden
            tabIndex={-1}
            className="pointer-events-auto absolute bottom-0 left-0 right-0 cursor-default"
            style={{ top: target.y + target.h }}
            onClick={next}
          />
          <button
            type="button"
            aria-hidden
            tabIndex={-1}
            className="pointer-events-auto absolute left-0 cursor-default"
            style={{ top: target.y, width: Math.max(0, target.x), height: Math.max(0, target.h) }}
            onClick={next}
          />
          <button
            type="button"
            aria-hidden
            tabIndex={-1}
            className="pointer-events-auto absolute cursor-default"
            style={{ top: target.y, left: target.x + target.w, right: 0, height: Math.max(0, target.h) }}
            onClick={next}
          />
        </>
      ) : (
        <button type="button" aria-hidden tabIndex={-1} className="absolute inset-0 cursor-default" onClick={next} />
      )}
      {/* veil with a hole: a huge shadow around the target (never steals taps) */}
      <div
        aria-hidden
        className="pointer-events-none absolute transition-all duration-[450ms] ease-[cubic-bezier(.2,.9,.3,1.1)]"
        style={{
          left: target.x,
          top: target.y,
          width: target.w,
          height: target.h,
          borderRadius: target.radius,
          boxShadow: "0 0 0 200vmax rgba(0,0,0,0.66)",
        }}
      />
      {/* Driver.js-style rings: glued to the target frame (no scale balloon). Strong opacity pulse. */}
      <div
        aria-hidden
        className="coach-pulse-ring2 pointer-events-none absolute border-2 transition-all duration-[450ms]"
        style={{
          left: target.x - 3,
          top: target.y - 3,
          width: target.w + 6,
          height: target.h + 6,
          borderRadius: bumpRadius(target.radius, 3),
          borderColor: `${accent}b3`,
        }}
      />
      <div
        aria-hidden
        className="coach-pulse pointer-events-none absolute border-[3.5px] border-white transition-all duration-[450ms]"
        style={
          {
            left: target.x,
            top: target.y,
            width: target.w,
            height: target.h,
            borderRadius: target.radius,
            ["--coach-accent"]: accent,
          } as CSSProperties
        }
      />
      <div
        ref={bubbleRef}
        key={step.id}
        className="coach-bubble pointer-events-auto absolute bg-white shadow-[0_8px_36px_rgba(0,0,0,0.25)] dark:bg-[var(--surface)]"
        style={{
          left: place.left,
          top: place.top,
          width: place.width,
          maxHeight: chrome.maxH,
          overflowY: "auto",
          padding: chrome.pad,
          borderRadius: chrome.radius,
        }}
      >
        <span
          aria-hidden
          className="absolute h-0 w-0 border-x-[11px] border-x-transparent"
          style={
            place.below
              ? { top: -chrome.arrowH + 1, left: place.arrowX - 11, borderBottom: `${chrome.arrowH}px solid var(--coach-bubble, #fff)` }
              : { bottom: -chrome.arrowH + 1, left: place.arrowX - 11, borderTop: `${chrome.arrowH}px solid var(--coach-bubble, #fff)` }
          }
        />
        <div className="flex items-center" style={{ gap: chrome.headerGap }}>
          <span
            className="flex shrink-0 items-center justify-center text-white"
            style={{
              backgroundColor: accent,
              width: chrome.icon,
              height: chrome.icon,
              borderRadius: Math.round(chrome.icon * 0.3),
            }}
            aria-hidden
          >
            <span className="flex items-center justify-center [&>svg]:h-[1em] [&>svg]:w-[1em]" style={{ fontSize: chrome.iconSvg }}>
              {step.icon ?? <HelpCircle strokeWidth={2.6} />}
            </span>
          </span>
          <div className="min-w-0">
            <p className={cn("font-bold", T.muted)} style={{ fontSize: chrome.stepFs }}>
              Étape {index + 1} sur {steps.length}
            </p>
            <p className={cn("font-semibold leading-snug", T.ink)} style={{ fontSize: chrome.titleFs }}>
              {title}
            </p>
          </div>
        </div>
        <p className="leading-snug text-[#0f172a]/85 dark:text-slate-200" style={{ marginTop: chrome.sectionMt, fontSize: chrome.bodyFs }}>
          {message}
        </p>
        {step.requiresAction ? (
          actionDone ? (
            <p className="flex items-center gap-1.5 font-semibold" style={{ marginTop: chrome.sectionMt, fontSize: chrome.bodyFs, color: accent }}>
              <Check className="h-4 w-4" strokeWidth={3} /> Bien joué !
            </p>
          ) : (
            <div style={{ marginTop: chrome.sectionMt }}>{actionView?.(step)}</div>
          )
        ) : null}
        <div className="flex items-center" style={{ marginTop: chrome.sectionMt, gap: chrome.headerGap }}>
          {!isLast ? (
            <button type="button" onClick={close} className={cn("min-h-[44px] font-semibold", T.muted)} style={{ fontSize: chrome.btnFs }}>
              Passer
            </button>
          ) : null}
          <span className="flex flex-1 items-center justify-center gap-[5px]" aria-hidden>
            {steps.map((s, i) => (
              <span
                key={s.id}
                className="h-1.5 rounded-full transition-all"
                style={{ width: i === index ? 16 : 6, backgroundColor: i === index ? accent : "rgba(148,163,184,0.5)" }}
              />
            ))}
          </span>
          {index > 0 ? (
            <button
              type="button"
              aria-label="Étape précédente"
              onClick={() => setIndex(index - 1)}
              className="flex h-11 w-11 items-center justify-center rounded-full"
              style={{ color: accent, backgroundColor: `${accent}1a` }}
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={3} />
            </button>
          ) : null}
          <button
            type="button"
            disabled={waiting}
            onClick={next}
            className="min-h-[44px] rounded-full font-bold text-white"
            style={{ backgroundColor: accent, opacity: waiting ? 0.35 : 1, fontSize: chrome.btnFs, paddingInline: compact ? 14 : 18 }}
          >
            {isLast ? "C’est parti !" : "Suivant"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** « ? » button that replays a tab's tour. `onDark` for teal banners. 44×44 touch target. */
export function TourHelpButton({
  onDark = true,
  onClick,
  className,
  ...rest
}: {
  onDark?: boolean;
  onClick: () => void;
  className?: string;
  "data-coach"?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Revoir le guide de cette page"
      className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] border",
        onDark
          ? "border-white/[0.18] bg-white/[0.12] text-white"
          : "border-[#e2e8f0] bg-white text-[#0f172a] dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100",
        className,
      )}
      {...rest}
    >
      <span className="text-[19px] font-semibold leading-none">?</span>
    </button>
  );
}
