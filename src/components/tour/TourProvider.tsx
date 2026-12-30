import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { findTour, type Tour } from "@/lib/tours";
import { TourOverlay, findTarget } from "@/components/tour/TourOverlay";

type Ctx = { available: boolean; start: () => void };
const TourContext = createContext<Ctx>({ available: false, start: () => {} });

/** The tour of the page on screen, if it has one: `available`, and `start()` to replay it. */
export function usePageTour() {
  return useContext(TourContext);
}

const LOCAL_KEY = "edufaso:tours-seen";
const SHELL_TARGETS = new Set(["sidebar", "search"]);

function readLocal(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Runs the guided tour of each page: by itself the first time a person opens the page (remembered
 * on the account, so not again on another computer), and on demand (« Visite guidée »).
 */
export function TourProvider({ children }: { children: ReactNode }) {
  const { role, user } = useAuth();
  const location = useLocation();
  const tour = useMemo(() => findTour(role, location.pathname), [role, location.pathname]);
  const [running, setRunning] = useState<Tour | null>(null);
  const seenRef = useRef<Set<string>>(new Set());
  const userId = user?.id ?? null;

  // what this account has already seen (account first, this computer as a fallback)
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

  // first visit: wait for the page to draw its first marked element, then start
  useEffect(() => {
    setRunning(null);
    if (!tour || !userId || seenRef.current.has(tour.id)) return;
    // wait for the page's own first element: the menu and search may be hidden on a narrow screen
    const first = tour.steps.find((s) => s.target && !SHELL_TARGETS.has(s.target))?.target;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const ready = !first || findTarget(first);
      const busy = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (ready && !busy && tries >= 3) {
        window.clearInterval(timer);
        setRunning(tour);
      } else if (tries > 40) window.clearInterval(timer);
    }, 300);
    return () => window.clearInterval(timer);
  }, [tour, userId]);

  const start = useCallback(() => {
    if (tour) setRunning(tour);
  }, [tour]);
  const finish = useCallback(() => {
    if (running) markSeen(running.id);
    setRunning(null);
  }, [running, markSeen]);

  const value = useMemo(() => ({ available: !!tour, start }), [tour, start]);
  return (
    <TourContext.Provider value={value}>
      {children}
      {running ? <TourOverlay key={running.id} steps={running.steps} onFinish={finish} /> : null}
    </TourContext.Provider>
  );
}
