import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { ArrowRight, ListChecks, RotateCcw, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { findTour, guideFor, type Tour } from "@/lib/tours";
import { TourOverlay, findTarget } from "@/components/tour/TourOverlay";

type Ctx = {
  /** this page has a tour */
  available: boolean;
  /** replay this page's tour */
  start: () => void;
  /** this role has a full setup guide */
  guideAvailable: boolean;
  /** start the full guide, at the beginning or at one of its parts */
  startGuide: (part?: string) => void;
};
const TourContext = createContext<Ctx>({ available: false, start: () => {}, guideAvailable: false, startGuide: () => {} });

/** The tour of the page on screen and the full setup guide. */
export function usePageTour() {
  return useContext(TourContext);
}

const LOCAL_KEY = "edufaso:tours-seen";
const GUIDE_KEY = "edufaso:guide";
const SHELL_TARGETS = new Set(["sidebar", "search"]);

function readLocal(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

type GuideState = { index: number; paused: boolean } | null;
function readGuide(): GuideState {
  try {
    const v = JSON.parse(localStorage.getItem(GUIDE_KEY) ?? "null");
    return v && typeof v.index === "number" ? { index: v.index, paused: true } : null;
  } catch {
    return null;
  }
}
function saveGuide(g: GuideState) {
  try {
    if (g) localStorage.setItem(GUIDE_KEY, JSON.stringify({ index: g.index }));
    else localStorage.removeItem(GUIDE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Runs the guided tour of each page (by itself the first time a person opens the page, remembered
 * on the account so not again on another computer, and on demand with « Visite guidée »), and the
 * full setup guide that goes from page to page, pausing while the person does each action.
 */
export function TourProvider({ children }: { children: ReactNode }) {
  const { role, user } = useAuth();
  const location = useLocation();
  const tour = useMemo(() => findTour(role, location.pathname), [role, location.pathname]);
  const guide = useMemo(() => guideFor(role), [role]);
  const [running, setRunning] = useState<{ tour: Tour; index: number } | null>(null);
  const [guideState, setGuideState] = useState<GuideState>(readGuide);
  const seenRef = useRef<Set<string>>(new Set());
  const userId = user?.id ?? null;
  const guideOn = !!guide && !!guideState;

  useEffect(() => {
    const fromAccount = (user?.user_metadata?.tours_seen as unknown) ?? [];
    seenRef.current = new Set([...(Array.isArray(fromAccount) ? (fromAccount as string[]) : []), ...readLocal()]);
  }, [user?.id, user?.user_metadata?.tours_seen]);

  const markSeen = useCallback(
    (id: string) => {
      if (seenRef.current.has(id)) return;
      seenRef.current.add(id);
      const all = [...seenRef.current];
      try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
      } catch {
        /* ignore */
      }
      if (user) void supabase.auth.updateUser({ data: { tours_seen: all } });
    },
    [user],
  );

  // only what is on the page: a page tour does not wait for missing parts
  const startPage = useCallback((t: Tour) => {
    const steps = t.steps.filter((s) => !s.target || findTarget(s.target) || (s.fallback && findTarget(s.fallback.target)));
    if (steps.length) setRunning({ tour: { ...t, steps }, index: 0 });
  }, []);

  // first visit: wait for the page to draw its first own element, then start (not during the guide)
  useEffect(() => {
    setRunning(null);
    if (!tour || !userId || guideOn || seenRef.current.has(tour.id)) return;
    const first = tour.steps.find((s) => s.target && !SHELL_TARGETS.has(s.target))?.target;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const ready = !first || findTarget(first);
      const busy = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (ready && !busy && tries >= 3) {
        window.clearInterval(timer);
        startPage(tour);
      } else if (tries > 40) window.clearInterval(timer);
    }, 300);
    return () => window.clearInterval(timer);
    // guideOn only matters when the page changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, userId, startPage]);

  const start = useCallback(() => {
    if (tour) startPage(tour);
  }, [tour, startPage]);
  const finishPage = useCallback(() => {
    if (running) markSeen(running.tour.id);
    setRunning(null);
  }, [running, markSeen]);

  const setGuide = useCallback((g: GuideState) => {
    setGuideState(g);
    saveGuide(g);
  }, []);
  const startGuide = useCallback(
    (part?: string) => {
      if (!guide) return;
      setRunning(null);
      const at = part ? Math.max(0, guide.steps.findIndex((s) => s.partId === part)) : 0;
      setGuide({ index: at, paused: false });
    },
    [guide, setGuide],
  );

  const value = useMemo(
    () => ({ available: !!tour, start, guideAvailable: !!guide, startGuide }),
    [tour, start, guide, startGuide],
  );

  const guideStep = guide && guideState ? guide.steps[guideState.index] : null;
  return (
    <TourContext.Provider value={value}>
      {children}
      {running && !guideOn ? (
        <TourOverlay
          key={running.tour.id}
          steps={running.tour.steps}
          index={running.index}
          onIndex={(i) => setRunning((r) => (r ? { ...r, index: i } : r))}
          onFinish={finishPage}
        />
      ) : null}
      {guide && guideState && !guideState.paused ? (
        <TourOverlay
          key="guide"
          label="Guide"
          steps={guide.steps}
          index={guideState.index}
          onIndex={(i) => setGuide({ index: i, paused: false })}
          onFinish={(done) => (done ? (markSeen(guide.id), setGuide(null)) : setGuide({ index: guideState.index, paused: true }))}
          onDoItNow={() => setGuide({ index: guideState.index, paused: true })}
        />
      ) : null}
      {guide && guideState?.paused && guideStep ? (
        <div className="fixed right-4 top-16 z-[90] w-[min(22rem,calc(100vw-2rem))] lg:bottom-4 lg:left-4 lg:right-auto lg:top-auto lg:w-[17rem] rounded-lg border border-brand-200 bg-white p-3 shadow-xl dark:border-brand-800 dark:bg-[var(--surface)]">
          <div className="flex items-start gap-2">
            <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">
                Guide · étape {guideState.index + 1} sur {guide.steps.length}
              </p>
              <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{guideStep.title}</p>
            </div>
            <button type="button" onClick={() => setGuide(null)} aria-label="Quitter le guide" title="Quitter le guide" className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setGuide({ index: guideState.index, paused: false })}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Revoir
            </button>
            <button
              type="button"
              onClick={() =>
                guideState.index + 1 >= guide.steps.length
                  ? (markSeen(guide.id), setGuide(null))
                  : setGuide({ index: guideState.index + 1, paused: false })
              }
              className="ml-auto inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800"
            >
              Continuer
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </TourContext.Provider>
  );
}
