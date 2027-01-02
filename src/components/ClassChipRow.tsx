import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ClassColorDot } from "@/components/ClassColor";
import { cn } from "@/lib/utils";

export type ClassChip = {
  id: string;
  name: string;
  /** Small number on the chip (e.g. exercises to come); hidden when 0 or missing. */
  badge?: number;
  /** No colour dot (for « Toutes »). */
  plain?: boolean;
};

/**
 * The teacher's classes as one row of buttons, for screens too narrow for the side list.
 * It scrolls sideways, and shows it: round arrows on the side where more classes are hidden.
 */
export function ClassChipRow({
  chips,
  selectedId,
  onSelect,
  className,
  tour,
}: {
  /** data-tour marker, for the page tour */
  tour?: string;
  chips: ClassChip[];
  selectedId: string | null | undefined;
  onSelect: (id: string) => void;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, chips.length]);

  // keep the picked class in view (e.g. when opened from a link)
  useEffect(() => {
    scroller.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId]);

  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * Math.max(200, el.clientWidth * 0.7), behavior: "smooth" });
  };

  return (
    <div data-tour={tour} className={cn("relative min-w-0", className)}>
      {edges.left ? (
        <button
          type="button"
          onClick={() => scrollBy(-1)}
          className="absolute inset-y-0 left-0 z-10 flex w-12 items-center justify-start bg-gradient-to-r from-slate-50 via-slate-50/80 to-transparent pl-0.5 dark:from-[var(--bg)] dark:via-[var(--bg)]/80"
          aria-label="Voir les classes à gauche"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-white shadow-md">
            <ChevronLeft className="h-4 w-4" />
          </span>
        </button>
      ) : null}
      {edges.right ? (
        <button
          type="button"
          onClick={() => scrollBy(1)}
          className="absolute inset-y-0 right-0 z-10 flex w-12 items-center justify-end bg-gradient-to-l from-slate-50 via-slate-50/80 to-transparent pr-0.5 dark:from-[var(--bg)] dark:via-[var(--bg)]/80"
          aria-label="Voir les classes à droite"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-white shadow-md">
            <ChevronRight className="h-4 w-4" />
          </span>
        </button>
      ) : null}
      <div ref={scroller} onScroll={measure} className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="group" aria-label="Classes">
        {chips.map((c) => {
          const active = c.id === selectedId;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(c.id)}
              className={cn(
                "flex h-10 shrink-0 items-center gap-2 rounded-md border px-3.5 text-sm font-semibold transition",
                active
                  ? "border-brand-700 bg-brand-700 text-white"
                  : "border-slate-200 bg-white text-slate-800 hover:border-brand-300 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100",
              )}
            >
              {c.plain ? null : <ClassColorDot id={c.id} name={c.name} />}
              {c.name}
              {c.badge ? (
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-200",
                  )}
                >
                  {c.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
