import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Check, Circle, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchMyChildrenSummary } from "@/lib/scaleApi";
import { readSelectedChild, writeSelectedChild, SELECTED_CHILD_EVENT } from "@/lib/parentHome";
import { cn } from "@/lib/utils";
import { ScreenSkeleton } from "@/components/Skeleton";
import { coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EmptyCard } from "@/native/eleve/kit";

/**
 * Parent side of the Android app (iOS ChildGate / ChildSwitcherBar / ChildSwitchContext):
 * every child tab shows ONE child, picked in the sticky bar at the top (same key as the home),
 * and reuses the student screen with the child's id (studentIdOverride + childName on iOS).
 */
export type ParentChild = { id: string; firstName: string; fullName: string; className: string | null };

type Ctx = { child: ParentChild; children: ParentChild[]; switches: number };
const ChildViewContext = createContext<Ctx | null>(null);

/** The child shown by a parent tab, null on the student's own screens. */
export function useChildView(): ParentChild | null {
  return useContext(ChildViewContext)?.child ?? null;
}

/** « d’Awa » / « de Moussa » (ParentHomeView.de). */
export function deName(name: string) {
  const first = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().charAt(0);
  return "aeiouyh".includes(first) && first ? `d’${name}` : `de ${name}`;
}

export function firstNameOf(c: { first_name?: string | null; last_name?: string | null }) {
  const f = (c.first_name ?? "").trim();
  if (f) return f;
  return (c.last_name ?? "").trim().split(" ")[0] || "Enfant";
}

/** The parent's children (ef_my_children_summary, same query as the web home). */
export function useParentChildList() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["parent-home", "children", user?.id],
    enabled: !!user?.id,
    queryFn: () => fetchMyChildrenSummary(),
    select: (rows): ParentChild[] =>
      (rows ?? []).map((r) => ({
        id: r.id,
        firstName: firstNameOf(r),
        fullName: `${r.first_name ?? ""} ${r.last_name ?? ""}`.trim(),
        className: r.className ?? null,
      })),
  });
}

/** Selected child id, shared by the home, the menu and every child tab. */
export function useSelectedChildId(): [string | null, (id: string) => void] {
  const [id, setId] = useState<string | null>(() => readSelectedChild());
  useEffect(() => {
    const on = (e: Event) => setId((e as CustomEvent<string>).detail ?? readSelectedChild());
    window.addEventListener(SELECTED_CHILD_EVENT, on);
    return () => window.removeEventListener(SELECTED_CHILD_EVENT, on);
  }, []);
  return [id, (next: string) => { setId(next); writeSelectedChild(next); }];
}

/** Sticky bar of parent screens: every child as a button, the one shown in solid teal. */
/** Height of ChildSwitcherBar below the 52 px native top bar (label + chips). */
export const CHILD_SWITCHER_STICKY_H = 96;

export function ChildSwitcherBar({ kids, selectedId, onSelect }: { kids: ParentChild[]; selectedId: string; onSelect: (id: string) => void }) {
  const cols = Math.max(1, Math.min(kids.length, 3));
  return (
    <div
      // Sit under the 52 px native bar; keep above in-page sticky filters (Notes tabs…).
      className="sticky top-[52px] z-[25] -mx-4 mb-4 space-y-2 border-b border-[#e2e8f0] bg-white px-4 py-2.5 dark:border-[var(--border)] dark:bg-[var(--surface)]"
      {...coachTarget("child.switcher")}
    >
      <div className="flex items-center gap-1.5">
        <ArrowLeftRight className="h-3.5 w-3.5 text-[#0f766e] dark:text-teal-300" strokeWidth={2.6} />
        <span className="text-[12px] font-semibold text-[#0f172a] dark:text-slate-100">Changer d’enfant</span>
        <span className="ml-auto text-[11px] text-[#64748b] dark:text-slate-300">Touchez un prénom</span>
      </div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {kids.map((c) => {
          const on = c.id === selectedId;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              aria-label={on ? `${c.fullName}, affiché` : `Afficher ${c.fullName}`}
              aria-pressed={on}
              className={cn(
                "flex min-h-11 items-center justify-center gap-1.5 rounded-[6px] border border-[#0f766e] px-1.5 text-[15px] font-semibold",
                on ? "bg-[#0f766e] text-white" : "bg-white text-[#0f766e] dark:bg-transparent dark:text-teal-300 dark:border-teal-400",
              )}
            >
              {on ? (
                <span className="flex h-4 w-4 items-center justify-center rounded-full" style={{ background: "#fff", color: "#0f766e" }}><Check className="h-3 w-3" strokeWidth={3.5} /></span>
              ) : (
                <Circle className="h-4 w-4" />
              )}
              <span className="truncate">{c.firstName}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * iOS ChildGate: /enfants/:id/<page>. Keeps the tab in place when the child changes
 * (the interactive tour step waits for that), saves the choice for the home and the menu.
 */
export function ParentChildScreen({ page, children: content }: { page: string; children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: kids = [], isLoading, isError } = useParentChildList();
  const [switches, setSwitches] = useState(0);
  const child = kids.find((k) => k.id === id) ?? null;

  useEffect(() => {
    if (child) writeSelectedChild(child.id);
  }, [child]);

  const ctx = useMemo(() => (child ? { child, children: kids, switches } : null), [child, kids, switches]);

  if (isLoading) return <ScreenSkeleton variant="cards" label="Chargement…" />;
  if (!isError && kids.length === 0) {
    return (
      <div className="space-y-3 pt-2">
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <Users className="h-9 w-9 text-[#94a3b8]" />
          <p className="text-[17px] font-semibold text-[#0f172a] dark:text-slate-100">Aucun enfant lié</p>
          <p className="text-[15px] text-[#64748b] dark:text-slate-300">Demandez à l’école de lier votre compte à vos enfants.</p>
        </div>
      </div>
    );
  }
  if (!ctx) return <EmptyCard text="Accès non autorisé à cet élève." />;

  const multi = kids.length > 1;
  return (
    <ChildViewContext.Provider value={ctx}>
      <div
        style={multi ? ({ ["--parent-child-bar" as string]: `${CHILD_SWITCHER_STICKY_H}px` } as CSSProperties) : undefined}
      >
        {multi ? (
          <ChildSwitcherBar
            kids={kids}
            selectedId={child!.id}
            onSelect={(next) => {
              if (next === child!.id) return;
              setSwitches((n) => n + 1);
              writeSelectedChild(next);
              navigate(`/enfants/${next}/${page}`, { replace: true });
            }}
          />
        ) : null}
        {content}
      </div>
    </ChildViewContext.Provider>
  );
}

/**
 * Interactive « Changer d’enfant » step (only with 2+ children) and whether the parent really
 * used the bar since the tour started (`done`, for useTabTour's actionDone), as on iOS.
 * Call `sync(tour.showing)` right after useTabTour, on every render.
 */
export function useChildSwitchStep(what: string, doneText?: (ofChild: string) => string) {
  const ctx = useContext(ChildViewContext);
  const base = useRef<number | null>(null);
  const done = !!ctx && base.current != null && ctx.switches > base.current;
  // one stable object: the open tour keeps it, and its doneMessage follows the child now shown
  const stable = useRef<CoachMarkStep>({
    id: "child.switcher",
    icon: <ArrowLeftRight />,
    title: "Changer d’enfant",
    message: "Vous avez plusieurs enfants. Essayez maintenant : touchez le prénom d’un autre enfant dans la barre en haut.",
    shortMessage: "Touchez le prénom d’un autre enfant en haut.",
    requiresAction: true,
  });
  if (ctx) {
    const of = deName(ctx.child.firstName);
    stable.current.doneMessage = doneText
      ? doneText(of)
      : `Voilà ! La page affiche maintenant ${what} ${of}. Le bouton plein, en haut, montre toujours l’enfant affiché.`;
    stable.current.shortDoneMessage = `OK — la page montre ${what} ${of}.`;
  }
  const step: CoachMarkStep | null = ctx && ctx.children.length > 1 ? stable.current : null;
  const sync = (showing: boolean) => {
    if (!showing) base.current = null;
    else if (base.current == null) base.current = ctx?.switches ?? 0;
  };
  const withStep = (steps: CoachMarkStep[]) => (step ? [step, ...steps] : steps);
  return { step, done, sync, withStep };
}
