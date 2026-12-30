import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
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
const BUBBLE_W = 340;

/**
 * Guided tour of a page, like the iOS coach marks: the page dims, the element of the step is cut
 * out with a white outline, and a bubble explains it. Suivant / Retour / Passer, or the keyboard
 * (→ Entrée, ←, Échap). Steps whose element is not on the page are skipped.
 */
export function TourOverlay({ steps, onFinish }: { steps: TourStep[]; onFinish: (completed: boolean) => void }) {
  const [list] = useState(() => steps.filter((s) => !s.target || findTarget(s.target)));
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [bubbleH, setBubbleH] = useState(180);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const step = list[i];
  const last = i >= list.length - 1;

  const measure = useCallback(() => {
    if (!step?.target) return setBox(null);
    const el = findTarget(step.target);
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    setBox({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step]);

  // bring the element into view, then follow it while the page scrolls or resizes
  useLayoutEffect(() => {
    if (!step) return;
    const el = step.target ? findTarget(step.target) : null;
    if (el) {
      const r = el.getBoundingClientRect();
      const fits = r.top >= 72 && r.bottom <= window.innerHeight - 24;
      if (!fits) el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? "start" : "center", behavior: "smooth" });
    }
    measure();
    const t = window.setTimeout(measure, 350);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step, measure]);

  useLayoutEffect(() => {
    if (bubbleRef.current) setBubbleH(bubbleRef.current.offsetHeight);
    bubbleRef.current?.focus();
  }, [i, box?.width]);

  const next = useCallback(() => (last ? onFinish(true) : setI((n) => n + 1)), [last, onFinish]);
  const prev = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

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

  useEffect(() => {
    if (list.length === 0) onFinish(false);
  }, [list.length, onFinish]);
  if (!step) return null;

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

  return createPortal(
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={`Visite guidée : ${step.title}`}>
      {/* dim + hole; clicking the dim goes on */}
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
        <div className="flex items-start gap-3">
          {step.icon ? (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
              <step.icon className="h-4 w-4" />
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{step.title}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{step.body}</p>
          </div>
          <button type="button" onClick={() => onFinish(false)} aria-label="Fermer la visite" className="-mr-1 -mt-1 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <span className="text-xs text-slate-500">
            {i + 1} sur {list.length}
          </span>
          <span className="ml-1 flex gap-1" aria-hidden>
            {list.map((s, n) => (
              <span key={s.title} className={cn("h-1.5 rounded-full transition-all", n === i ? "w-4 bg-brand-600" : "w-1.5 bg-slate-300 dark:bg-slate-600")} />
            ))}
          </span>
          <div className="ml-auto flex gap-2">
            {i > 0 ? (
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
      </div>
    </div>,
    document.body,
  );
}
