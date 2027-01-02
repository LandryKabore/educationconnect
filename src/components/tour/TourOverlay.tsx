import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { Hand, Loader2, X } from "lucide-react";
import type { TourStep } from "@/lib/tours";
import { cn } from "@/lib/utils";

/** The element a step points at: `[data-tour="…"]`, visible on screen (not in a hidden sidebar). */
export function findTarget(id: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(id)}"]`);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}

type Box = { top: number; left: number; width: number; height: number };
const PAD = 6;
const BUBBLE_W = 360;
/** How long a step waits for its page to draw the element before it is skipped or centred. */
const WAIT_MS = 7000;

function samePath(a: string, b: string) {
  return a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
}

/**
 * Guided tour, like the iOS coach marks: the page dims, the element of the step is cut out with a
 * white outline, and a bubble explains it. Suivant / Retour / Passer, or the keyboard (→ Entrée, ←,
 * Échap). A step with a `path` first opens that page. A step whose element does not come is skipped,
 * or shown in the middle of the screen when it says so (`ifMissing: "center"`).
 * With `onDoItNow`, the bubble offers « Faire maintenant »: the tour steps aside so the person can act.
 */
export function TourOverlay({
  steps,
  index,
  onIndex,
  onFinish,
  onDoItNow,
  label,
}: {
  steps: TourStep[];
  index: number;
  onIndex: (i: number) => void;
  onFinish: (completed: boolean) => void;
  onDoItNow?: () => void;
  label?: string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [box, setBox] = useState<Box | null>(null);
  const [ready, setReady] = useState(false);
  // the step's element, or its stand-in when the element is not on the page
  const [useAlt, setUseAlt] = useState(false);
  const [bubbleH, setBubbleH] = useState(180);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const dir = useRef<1 | -1>(1);
  const step = steps[index];
  const last = index >= steps.length - 1;

  const go = useCallback(
    (to: number) => {
      if (to < 0) return;
      if (to >= steps.length) return onFinish(true);
      dir.current = to < index ? -1 : 1;
      onIndex(to);
    },
    [index, steps.length, onIndex, onFinish],
  );
  const next = useCallback(() => go(index + 1), [go, index]);
  const prev = useCallback(() => go(index - 1), [go, index]);

  // open the step's page if needed
  const onPage = !step?.path || samePath(location.pathname, step.path.split("?")[0]);
  useEffect(() => {
    if (step?.path && !onPage) navigate(step.path);
  }, [step, onPage, navigate]);

  // wait for the element, then skip it or centre the bubble if it never comes
  useEffect(() => {
    setReady(false);
    setUseAlt(false);
    setBox(null);
    if (!step || !onPage) return;
    if (!step.target) {
      setReady(true);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      const main = findTarget(step.target!);
      // the stand-in only once the page has had time to draw the real element
      const alt = !main && step.fallback && Date.now() - started > 1500 ? findTarget(step.fallback.target) : null;
      const el = main ?? alt;
      const busy = document.querySelector('[role="dialog"][aria-modal="true"]:not([data-tour-overlay])');
      if (el && !busy) {
        window.clearInterval(timer);
        setUseAlt(!main);
        const r = el.getBoundingClientRect();
        const fits = r.top >= 72 && r.bottom <= window.innerHeight - 24;
        if (!fits) el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? "start" : "center", behavior: "smooth" });
        setReady(true);
      } else if (Date.now() - started > (step.path && !document.querySelector('[data-tour="banner"]') ? WAIT_MS : 2500)) {
        // a page still opening gets WAIT_MS; an open page only 2.5 s, so a skipped step is not a long pause
        window.clearInterval(timer);
        if (step.ifMissing === "center") setReady(true);
        else {
          const to = index + dir.current;
          if (to < 0) go(index + 1);
          else go(to);
        }
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [step, onPage, index, go]);

  const target = useAlt ? step?.fallback?.target : step?.target;
  const measure = useCallback(() => {
    if (!target) return setBox(null);
    const el = findTarget(target);
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    setBox({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [target]);

  // follow the element while the page scrolls or resizes
  useLayoutEffect(() => {
    if (!ready) return;
    measure();
    const t = window.setTimeout(measure, 400);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [ready, measure]);

  useLayoutEffect(() => {
    if (bubbleRef.current) setBubbleH(bubbleRef.current.offsetHeight);
    bubbleRef.current?.focus();
  }, [index, ready, box?.width]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFinish(false);
      else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, onFinish]);

  if (!step) return null;

  if (!ready) {
    return createPortal(
      <div data-tour-overlay className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40" aria-live="polite">
        <span className="inline-flex items-center gap-2 rounded-md bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-lg dark:bg-slate-900 dark:text-slate-200">
          <Loader2 className="h-4 w-4 animate-spin" />
          Ouverture de la page…
        </span>
      </div>,
      document.body,
    );
  }

  // bubble below the element if it fits, else above, else centred
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(BUBBLE_W, vw - 24);
  let top: number;
  let left: number;
  let arrow: "up" | "down" | null = null;
  if (box) {
    const below = box.top + box.height + 14;
    const above = box.top - 14 - bubbleH;
    if (below + bubbleH <= vh - 12) {
      top = below;
      arrow = "up";
    } else if (above >= 12) {
      top = above;
      arrow = "down";
    } else {
      top = Math.max(12, vh - bubbleH - 12);
    }
    left = Math.min(Math.max(12, box.left + box.width / 2 - width / 2), vw - width - 12);
  } else {
    top = Math.max(12, vh / 2 - bubbleH / 2);
    left = vw / 2 - width / 2;
  }
  const arrowX = box ? Math.min(Math.max(18, box.left + box.width / 2 - left), width - 18) : width / 2;
  const many = steps.length > 12;

  return createPortal(
    <div data-tour-overlay className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={`Visite guidée : ${step.title}`}>
      {box ? (
        <div
          className="pointer-events-none fixed rounded-lg transition-all duration-300 ease-out motion-reduce:transition-none"
          style={{ top: box.top, left: box.left, width: box.width, height: box.height, boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.66)" }}
        >
          <div className="absolute inset-0 animate-pulse rounded-lg ring-[3px] ring-white motion-reduce:animate-none" />
        </div>
      ) : (
        <div className="fixed inset-0 bg-slate-950/65" />
      )}
      <button type="button" aria-label="Étape suivante" className="fixed inset-0 cursor-default" onClick={next} tabIndex={-1} />

      <div
        ref={bubbleRef}
        tabIndex={-1}
        className="fixed rounded-lg bg-white p-4 text-slate-900 shadow-2xl outline-none transition-[top,left] duration-300 ease-out motion-reduce:transition-none dark:bg-slate-900 dark:text-slate-100"
        style={{ top, left, width }}
      >
        {arrow ? (
          <span
            aria-hidden
            className={cn("absolute h-3 w-3 rotate-45 bg-white dark:bg-slate-900", arrow === "up" ? "-top-1.5" : "-bottom-1.5")}
            style={{ left: arrowX - 6 }}
          />
        ) : null}
        {step.part || label ? (
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-300">
            {[label, step.part].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        <div className="flex items-start gap-3">
          {step.icon ? (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
              <step.icon className="h-4 w-4" />
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{step.title}</p>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{useAlt && step.fallback ? step.fallback.body : step.body}</p>
          </div>
          <button type="button" onClick={() => onFinish(false)} aria-label="Fermer la visite" className="-mr-1 -mt-1 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">
            {index + 1} sur {steps.length}
          </span>
          {many ? (
            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" aria-hidden>
              <span className="block h-full bg-brand-600" style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
            </span>
          ) : (
            <span className="ml-1 flex gap-1" aria-hidden>
              {steps.map((s, n) => (
                <span key={`${s.title}-${n}`} className={cn("h-1.5 rounded-full transition-all", n === index ? "w-4 bg-brand-600" : "w-1.5 bg-slate-300 dark:bg-slate-600")} />
              ))}
            </span>
          )}
          <div className="ml-auto flex gap-2">
            {index > 0 ? (
              <button type="button" onClick={prev} className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                Retour
              </button>
            ) : (
              <button type="button" onClick={() => onFinish(false)} className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                Passer
              </button>
            )}
            <button type="button" onClick={next} className="rounded-md bg-brand-700 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-brand-800">
              {last ? "Terminé" : "Suivant"}
            </button>
          </div>
        </div>
        {onDoItNow && step.target && box ? (
          <button
            type="button"
            onClick={onDoItNow}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-brand-200 bg-brand-50 px-3 py-1.5 text-sm font-semibold text-brand-800 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-200"
          >
            <Hand className="h-4 w-4" />
            Faire maintenant
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
