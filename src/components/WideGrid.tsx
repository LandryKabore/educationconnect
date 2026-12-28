import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, MoveHorizontal } from "lucide-react";
import { Button } from "@/components/ui";

/** Scroll a column of a WideGrid (its header has data-col={id}) into view. */
export function scrollToColumn(id: string) {
  document
    .querySelector<HTMLElement>(`[data-col="${CSS.escape(id)}"]`)
    ?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
}

/**
 * A table wider than the screen (classes in columns), with the sideways scrolling made
 * obvious: a hint line with ← → buttons and the number of columns still to the right,
 * round arrows on the edges where there is more, and a shadow under the sticky first column.
 * Column headers must carry data-col; the sticky first column is 13rem wide (min-w-52).
 */
export function WideGrid({ children, noun = "classe" }: { children: ReactNode; noun?: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false, hidden: 0 });

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    let hidden = 0;
    el.querySelectorAll<HTMLElement>("[data-col]").forEach((th) => {
      if (th.getBoundingClientRect().right > box.right + 2) hidden += 1;
    });
    setEdges({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
      hidden,
    });
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [measure]);

  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * Math.max(240, el.clientWidth * 0.7), behavior: "smooth" });
  };
  const plural = (n: number) => `${n} ${noun}${n > 1 ? "s" : ""}`;

  return (
    <>
      {edges.left || edges.right ? (
        <div className="mb-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <MoveHorizontal className="h-4 w-4 shrink-0 text-brand-700" />
          <span className="min-w-0 flex-1">
            Faites défiler la grille vers la droite ou la gauche pour tout voir
            {edges.hidden > 0 ? (
              <span className="font-semibold text-slate-900 dark:text-slate-50"> · encore {plural(edges.hidden)} à droite</span>
            ) : null}
          </span>
          <span className="flex shrink-0 gap-1">
            <Button type="button" size="sm" variant="outline" disabled={!edges.left} onClick={() => scrollBy(-1)} aria-label="Voir à gauche">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={!edges.right} onClick={() => scrollBy(1)} aria-label="Voir à droite">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </span>
        </div>
      ) : null}
      <div className="relative">
        {edges.left ? (
          <>
            <div className="pointer-events-none absolute inset-y-0 left-52 z-20 w-8 bg-gradient-to-r from-slate-900/15 to-transparent" aria-hidden />
            <button type="button" onClick={() => scrollBy(-1)} className="absolute inset-y-0 left-52 z-20 flex w-10 items-center justify-start pl-1" aria-label="Voir à gauche">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-white shadow-md">
                <ChevronLeft className="h-4 w-4" />
              </span>
            </button>
          </>
        ) : null}
        {edges.right ? (
          <button
            type="button"
            onClick={() => scrollBy(1)}
            className="absolute inset-y-0 right-0 z-20 flex w-12 items-center justify-end bg-gradient-to-l from-white via-white/80 to-transparent pr-1.5 dark:from-[var(--surface)] dark:via-[var(--surface)]/80"
            aria-label="Voir à droite"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-white shadow-md">
              <ChevronRight className="h-4 w-4" />
            </span>
          </button>
        ) : null}
        <div
          ref={scroller}
          onScroll={measure}
          className="overflow-x-auto rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]"
        >
          {children}
        </div>
      </div>
    </>
  );
}
