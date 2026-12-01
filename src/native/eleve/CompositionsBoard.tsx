import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3, CalendarDays, ChevronDown, CircleHelp, ListFilter, Rows3, Table2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useCompositionsPendingChanges } from "@/hooks/useCompositionRealtime";
import { cn } from "@/lib/utils";
import { ScreenSkeleton } from "@/components/Skeleton";
import { QueryError } from "@/components/QueryError";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { deName, useChildSwitchStep, useChildView } from "@/native/parent/child";
import { focusIds, pushHighlight, usePushFocus } from "@/native/common/push";
import {
  BannerStat, C, HOME_CARD, INK, IosBanner, MUTED, STICKY_BAR, Segmented,
  alpha, daysUntil, frDate, frTime, minutesOf, subjectBorder, subjectFill, todayIso,
} from "./kit";
import { fetchCompositionSessions, fetchEnrollment, sessionStatus, type CompositionPaper, type CompositionSession } from "./data";

/**
 * « Mes compositions » (iOS StudentCompositionsView): teal banner, hint, sticky status filter,
 * one card per composition with its countdown, the running / next composition's timetable
 * (day × time grid, one colour per subject) and the papers.
 */
type Filter = "all" | "upcoming" | "ongoing" | "done";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Tout" },
  { value: "upcoming", label: "À venir" },
  { value: "ongoing", label: "En cours" },
  { value: "done", label: "Terminées" },
];

const PARENT_STEPS: CoachMarkStep[] = [
  { id: "compo.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Nombre de compositions de l’année, celles à venir et celle en cours." },
  { id: "compo.filters", icon: <ListFilter />, title: "Filtrer", message: "Tout, à venir, en cours ou terminées." },
  { id: "compo.timetable", icon: <Table2 />, title: "Emploi du temps de la composition", message: "La composition en cours ou la prochaine : chaque jour en colonne, chaque épreuve à son heure, une couleur par matière." },
  { id: "compo.sessions", icon: <Rows3 />, title: "Toutes les compositions", message: "Chaque composition avec ses dates, son statut et la liste des épreuves. Les notes arrivent dans « Notes » une fois saisies." },
  { id: "compo.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

const STEPS: CoachMarkStep[] = [
  { id: "compo.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Tes compositions de l’année : celles à venir et celle en cours." },
  { id: "compo.filters", icon: <ListFilter />, title: "Filtrer", message: "Tout, à venir, en cours ou terminées." },
  { id: "compo.timetable", icon: <Table2 />, title: "Emploi du temps de la composition", message: "La composition en cours ou la prochaine : chaque jour en colonne, chaque épreuve à son heure, une couleur par matière." },
  { id: "compo.sessions", icon: <Rows3 />, title: "Toutes les compositions", message: "Chaque composition avec ses dates, son statut et la liste des épreuves. Tes notes arrivent dans « Mes notes » une fois saisies." },
  { id: "compo.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touche ce bouton à tout moment pour relancer la visite." },
];

const statusColor = (s: string) => (s === "En cours" ? C.orange : s === "Terminée" ? C.muted : C.teal);

function countdownChip(s: CompositionSession): { text: string; color: string } | null {
  const today = todayIso();
  const start = s.starts_on?.slice(0, 10);
  const end = s.ends_on?.slice(0, 10);
  if (start && end && today >= start && today <= end) return { text: "En cours", color: C.orange };
  if (!start) return null;
  const days = daysUntil(start);
  if (days > 0) return { text: days === 1 ? "Dans 1 j" : `Dans ${days} j`, color: days <= 3 ? C.orange : C.teal };
  if (end && today > end) return null;
  return { text: "Aujourd’hui", color: C.teal };
}

export function CompositionsBoard() {
  const { user } = useAuth();
  const child = useChildView();
  const sid = child?.id ?? user?.id;
  const sw = useChildSwitchStep("les compositions");
  const { markSeen } = useCompositionsPendingChanges();
  useEffect(() => {
    markSeen();
  }, [markSeen]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["native-eleve", "compositions", sid],
    // parent: keep the screen (and its tour) in place while the next child loads
    placeholderData: child ? keepPreviousData : undefined,
    enabled: !!sid,
    queryFn: async () => {
      const enrollment = await fetchEnrollment(sid!);
      if (!enrollment) return { className: null as string | null, sessions: [] as CompositionSession[] };
      return { className: enrollment.className, sessions: await fetchCompositionSessions(enrollment.classId) };
    },
  });
  const sessions = useMemo(() => data?.sessions ?? [], [data]);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const st = (s: CompositionSession) => sessionStatus(s);
  const upcomingCount = sessions.filter((s) => st(s) === "À venir").length;
  const ongoingCount = sessions.filter((s) => st(s) === "En cours").length;
  const featured =
    sessions.find((s) => st(s) === "En cours") ??
    sessions.filter((s) => st(s) === "À venir").sort((a, b) => (a.starts_on ?? "9999").localeCompare(b.starts_on ?? "9999"))[0];
  const filtered = sessions
    .filter((s) =>
      filter === "all" ? true : filter === "upcoming" ? st(s) === "À venir" : filter === "ongoing" ? st(s) === "En cours" : st(s) === "Terminée",
    )
    .sort((a, b) => {
      const ad = st(a) === "Terminée";
      const bd = st(b) === "Terminée";
      if (ad !== bd) return ad ? 1 : -1;
      return (a.starts_on ?? "9999").localeCompare(b.starts_on ?? "9999");
    });

  const tour = useTabTour("compositions", () => (child ? sw.withStep(PARENT_STEPS) : STEPS), { actionDone: sw.done });
  sw.sync(tour.showing);
  useEffect(() => {
    if (!isLoading && data) tour.autoStartOnce();
  }, [isLoading, data, tour]);

  const focused = usePushFocus(["composition"], !isLoading && !!data, (f) => {
    const ids = new Set(focusIds(f, "compo"));
    const hit = sessions.find((s) => ids.has(s.id));
    if (!hit) return null;
    setFilter("all");
    setExpanded((e) => new Set(e).add(hit.id));
    return hit.id;
  });

  if (isLoading) return <ScreenSkeleton variant="list" label="Chargement des compositions…" />;
  if (isError || !data) return <QueryError message={child ? "Impossible de charger les compositions." : "Impossible de charger tes compositions."} onRetry={() => void refetch()} />;

  const toggle = (id: string) =>
    setExpanded((e) => {
      const n = new Set(e);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="space-y-4 pb-8">
      <IosBanner
        eyebrow={`Épreuves de fin de Trimestre${data.className ? ` · Classe ${data.className}` : ""}`}
        title={child ? `Compositions ${deName(child.firstName)}` : "Mes compositions"}
        subtitle="Programme des compositions planifiées par l’établissement."
        onHelp={tour.start}
        helpCoach="compo.help"
      >
        <div className="flex items-stretch gap-2.5" {...coachTarget("compo.stats")}>
          <BannerStat minH={80} label="Compositions" value={sessions.length} hint="cette année" />
          <BannerStat minH={80} label="À venir" value={upcomingCount} hint={upcomingCount === 0 ? "rien de prévu" : `programmée${upcomingCount > 1 ? "s" : ""}`} />
          <BannerStat minH={80} label="En cours" value={ongoingCount} hint={ongoingCount === 0 ? "aucune" : "en ce moment"} />
        </div>
      </IosBanner>

      <p className={cn("rounded-[6px] bg-[#f0fdfa] p-3 text-[13px] dark:bg-teal-500/10", MUTED)}>
        {child
          ? "Chaque composition regroupe les épreuves de la classe. Les notes apparaissent dans « Notes » une fois saisies."
          : "Chaque composition regroupe les épreuves de ta classe. Les notes apparaissent dans « Mes notes » une fois saisies."}
      </p>

      {sessions.length === 0 ? (
        <div className={cn(HOME_CARD, "py-7 text-center text-[15px]", MUTED)}>Aucune composition programmée pour le moment.</div>
      ) : (
        <>
          <div className={STICKY_BAR}>
            <Segmented coach="compo.filters" value={filter} onChange={(f) => { setFilter(f); setExpanded(new Set()); }} options={FILTERS} />
          </div>
          <div className="space-y-2.5" {...coachTarget("compo.sessions")}>
            {filtered.length === 0 ? (
              <p className={cn(HOME_CARD, "p-4 text-[15px]", MUTED)}>Rien à afficher avec ce filtre.</p>
            ) : (
              filtered.map((s) => {
                const status = st(s);
                const open = expanded.has(s.id);
                const cd = countdownChip(s);
                const range = [s.starts_on, s.ends_on].map((d) => (d ? frDate(d, "d MMM") : null));
                const rangeText = range[0] && range[1] && range[0] !== range[1] ? `${range[0]} → ${range[1]}` : (range[0] ?? range[1]);
                const active = status !== "Terminée";
                return (
                  <div
                    key={s.id}
                    data-push={s.id}
                    className={cn("overflow-hidden rounded-[6px] border bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:bg-[var(--surface)]", pushHighlight(focused === s.id))}
                    style={{ borderColor: alpha(C.teal, status === "En cours" ? 0.35 : 0.12) }}
                  >
                    <button type="button" onClick={() => toggle(s.id)} className="flex w-full items-start gap-3 p-3.5 text-left" aria-expanded={open}>
                      <div
                        className={cn("flex w-12 shrink-0 flex-col items-center rounded-[6px] py-2", !active && "bg-[#f8fafc] dark:bg-white/[0.05]")}
                        style={active ? { background: alpha(C.teal, 0.12) } : undefined}
                      >
                        <span className={cn("text-[20px] font-bold tabular-nums leading-tight", !active && INK)} style={active ? { color: C.teal } : undefined}>
                          {s.starts_on?.slice(8, 10) ?? "—"}
                        </span>
                        <span className={cn("text-[11px] font-bold uppercase", MUTED)}>{s.starts_on ? frDate(s.starts_on, "MMM") : ""}</span>
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-baseline gap-2">
                          <span className={cn("min-w-0 flex-1 text-[15px] font-semibold", INK)}>{s.title?.trim() || "Composition"}</span>
                          <span className="shrink-0 rounded-full px-2 py-[3px] text-[11px] font-bold" style={{ color: statusColor(status), background: alpha(statusColor(status), 0.12) }}>
                            {status}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {rangeText ? (
                            <span className={cn("inline-flex items-center gap-1 text-[12px]", MUTED)}>
                              <CalendarDays className="h-3.5 w-3.5" />
                              {rangeText}
                            </span>
                          ) : null}
                          {cd && cd.text !== status ? (
                            <span className="rounded-full px-2 py-[3px] text-[11px] font-bold" style={{ color: cd.color, background: alpha(cd.color, 0.12) }}>
                              {cd.text}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {s.period_label ? (
                            <span className="rounded-full px-2 py-[3px] text-[11px] font-bold" style={{ color: C.teal, background: alpha(C.teal, 0.12) }}>
                              {s.period_label}
                            </span>
                          ) : null}
                          <span className={cn("text-[12px]", MUTED)}>
                            {s.papers.length} épreuve{s.papers.length === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>
                      <ChevronDown className={cn("mt-1 h-4 w-4 shrink-0 transition-transform", MUTED, open && "rotate-180")} />
                    </button>
                    {featured?.id === s.id && s.papers.length > 0 ? (
                      <div className="space-y-2 border-t border-[#e2e8f0] p-3.5 dark:border-[var(--border)]" {...coachTarget("compo.timetable")}>
                        <p className={cn("text-[11px] font-bold uppercase tracking-[0.6px]", MUTED)}>Emploi du temps de la composition</p>
                        <MiniTimetable papers={s.papers} />
                      </div>
                    ) : null}
                    {open ? (
                      <div className="mx-3.5 border-t border-[#e2e8f0] py-3 dark:border-[var(--border)]">
                        {s.papers.length === 0 ? (
                          <p className={cn("text-[12px]", MUTED)}>Épreuves non encore publiées.</p>
                        ) : (
                          <div className="space-y-2.5">
                            {featured?.id !== s.id ? <MiniTimetable papers={s.papers} compact /> : null}
                            {s.papers.map((p) => (
                              <PaperRow key={p.id} p={p} />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
      {tour.overlay}
    </div>
  );
}

function PaperRow({ p }: { p: CompositionPaper }) {
  const name = p.matieres?.name ?? "Matière";
  return (
    <div className="flex items-center gap-2.5 rounded-[6px] p-2.5" style={{ background: subjectFill(name, 0.28) }}>
      <span className="h-[34px] w-1 shrink-0 rounded-full" style={{ background: subjectBorder(name) }} />
      <div className="min-w-0 flex-1">
        <p className={cn("text-[15px] font-semibold", INK)}>{name}</p>
        {p.eval_date ? <p className={cn("text-[12px]", MUTED)}>{frDate(p.eval_date, "d MMM")}</p> : null}
      </div>
      {p.start_time && p.end_time ? (
        <span className="shrink-0 rounded-full px-2 py-1 text-[12px] font-semibold tabular-nums" style={{ color: subjectBorder(name), background: subjectFill(name, 0.7) }}>
          {frTime(p.start_time)}–{frTime(p.end_time)}
        </span>
      ) : null}
    </div>
  );
}

/** Day × start-time grid of the papers (CompositionMiniTimetableView). */
export function MiniTimetable({ papers, compact = false }: { papers: CompositionPaper[]; compact?: boolean }) {
  const dated = papers.filter((p) => p.eval_date);
  const days = [...new Set(dated.map((p) => p.eval_date!.slice(0, 10)))].sort();
  const starts = [...new Set(dated.filter((p) => p.start_time).map((p) => p.start_time!.slice(0, 5)))].sort((a, b) => minutesOf(a) - minutesOf(b));
  if (days.length === 0 || starts.length === 0) return null;
  const cell = new Map<string, CompositionPaper>();
  for (const p of dated) {
    if (!p.start_time) continue;
    const k = `${p.eval_date!.slice(0, 10)}|${p.start_time.slice(0, 5)}`;
    if (!cell.has(k)) cell.set(k, p);
  }
  const colW = compact ? 84 : 96;
  const timeW = compact ? 48 : 56;
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <div className="inline-block overflow-hidden rounded-[6px] border border-[#e2e8f0] dark:border-[var(--border)]">
        <div className="flex bg-[#f8fafc] dark:bg-white/[0.04]">
          <span className={cn("px-1.5 font-semibold", MUTED, compact ? "py-1.5 text-[11px]" : "py-2 text-[12px]")} style={{ width: timeW }}>
            Horaire
          </span>
          {days.map((d) => (
            <span key={d} className={cn("flex flex-col items-center", compact ? "py-1.5" : "py-2")} style={{ width: colW }}>
              <span className={cn("font-bold uppercase", INK, compact ? "text-[11px]" : "text-[12px]")}>{frDate(d, "EEE")}</span>
              <span className={cn("text-[11px] font-semibold", MUTED)}>{frDate(d, "d MMM")}</span>
            </span>
          ))}
        </div>
        {starts.map((start) => (
          <div key={start} className="flex items-start border-b border-[#e2e8f0]/50 last:border-b-0 dark:border-[var(--border)]">
            <span className={cn("px-1.5 font-semibold tabular-nums", MUTED, compact ? "py-1 text-[11px]" : "py-1.5 text-[12px]")} style={{ width: timeW }}>
              {start}
            </span>
            {days.map((d) => {
              const p = cell.get(`${d}|${start}`);
              return (
                <span key={d} className={cn("px-[3px]", compact ? "py-[3px]" : "py-1")} style={{ width: colW }}>
                  {p ? (
                    <span
                      className={cn("flex overflow-hidden rounded-[8px] border", compact ? "py-1" : "py-1.5")}
                      style={{ background: subjectFill(p.matieres?.name, 0.55), borderColor: subjectBorder(p.matieres?.name, 0.35) }}
                    >
                      <span className="ml-0.5 w-[3px] shrink-0 rounded-full" style={{ background: subjectBorder(p.matieres?.name) }} />
                      <span className="min-w-0 px-[5px]">
                        <span className={cn("block truncate font-bold text-[#0f172a]", compact ? "text-[11px]" : "text-[12px]")}>{p.matieres?.name ?? "Matière"}</span>
                        {p.end_time ? (
                          <span className={cn("block font-mono font-semibold text-[#64748b]", compact ? "text-[9px]" : "text-[10px]")}>
                            {start}–{frTime(p.end_time)}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  ) : (
                    <span
                      className="block rounded-[8px] border border-dashed border-[#e2e8f0] bg-[#f8fafc]/60 dark:border-[var(--border)] dark:bg-white/[0.03]"
                      style={{ minHeight: compact ? 32 : 40 }}
                    />
                  )}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
