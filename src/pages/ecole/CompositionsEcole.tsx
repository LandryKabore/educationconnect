import { SectionTabs } from "@/components/admin/SectionTabs";
import { useEffect, useMemo, useRef, useState } from "react";
import { ReadOnlyBanner, useModuleReadOnly } from "@/components/ReadOnlyBanner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fr } from "date-fns/locale";
import { ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { CopyCompositionModal } from "@/components/ecole/CopyCompositionModal";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { DateRangeFilter, inDateRange, type DateRange } from "@/components/DateRangeFilter";
import { CompositionSessionModal } from "@/components/CompositionSessionModal";
import { ClassColorDot } from "@/components/ClassColor";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { useAuth } from "@/contexts/AuthContext";
import { sortClassesByProgression } from "@/lib/classCatalog";
import {
  initialGradingPeriod,
} from "@/lib/gradingPeriod";
import { formatDateSafe } from "@/lib/dateFr";
import { supabase } from "@/lib/supabase";
import type { ClassSection, Profile, Subject } from "@/lib/types";
import { cn, joinProfile } from "@/lib/utils";
import { Button, EmptyState, Select } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";

const COMPOSITION_PERIODS = [
  "Trimestre 1",
  "Trimestre 2",
  "Trimestre 3",
] as const;

type SessionRow = {
  id: string;
  title: string;
  period_label: string;
  starts_on: string;
  ends_on: string;
  class_section_id: string;
  classes: { id: string; name: string } | null;
  papers: {
    id: string;
    eval_date: string | null;
    start_time: string | null;
    end_time: string | null;
    matieres: { name: string } | null;
  }[];
};

type When = "avenir" | "encours" | "passees" | "toutes";
const WHEN: [When, string][] = [
  ["avenir", "À venir"],
  ["encours", "En cours"],
  ["passees", "Passées"],
  ["toutes", "Toutes"],
];
const STATUS_LABEL: Record<Exclude<When, "toutes">, string> = { avenir: "À venir", encours: "En cours", passees: "Terminée" };
const STATUS_STYLE: Record<Exclude<When, "toutes">, string> = {
  avenir: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
  encours: "bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  passees: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

/** « 30 nov. – 4 déc. 2026 », or « 2 déc. 2026 » for one day */
function rangeLabel(start: string, end: string) {
  if (start === end) return formatDateSafe(start, "d MMM yyyy", { locale: fr });
  return `${formatDateSafe(start, "d MMM", { locale: fr })} – ${formatDateSafe(end, "d MMM yyyy", { locale: fr })}`;
}

/** papers by day, in order, each day by start time */
function byDay(papers: SessionRow["papers"]) {
  const map = new Map<string, SessionRow["papers"]>();
  for (const p of papers) {
    const k = p.eval_date ?? "_";
    map.set(k, [...(map.get(k) ?? []), p]);
  }
  for (const list of map.values()) list.sort((a, b) => (a.start_time ?? "99").localeCompare(b.start_time ?? "99"));
  return [...map.entries()].sort(([a], [b]) => (a === "_" ? 1 : b === "_" ? -1 : a.localeCompare(b)));
}

export default function CompositionsEcole() {
  const readOnly = useModuleReadOnly("compositions");
  const { schoolId, user } = useAuth();
  const qc = useQueryClient();
  const [classId, setClassId] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [formClassId, setFormClassId] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SessionRow | null>(null);
  const [copyFrom, setCopyFrom] = useState<SessionRow | null>(null);

  const { data: classes = [] } = useQuery({
    queryKey: ["classes", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select("id, name, grade_level")
        .eq("school_id", schoolId!)
        .order("name");
      if (error) throw error;
      return sortClassesByProgression((data ?? []) as ClassSection[]);
    },
  });

  const classIds = useMemo(() => classes.map((c) => c.id), [classes]);
  const classNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of classes) m.set(c.id, c.name);
    return m;
  }, [classes]);

  const { data: subjects = [] } = useQuery({
    queryKey: ["matieres", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("matieres")
        .select("*")
        .eq("school_id", schoolId!)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Subject[];
    },
  });

  const { data: teachers = [] } = useQuery({
    queryKey: ["enseignants-profils", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data: roles } = await supabase
        .from("roles_utilisateurs")
        .select("user_id, profils(*)")
        .eq("school_id", schoolId!)
        .eq("role", "teacher")
        .eq("active", true);
      return (roles ?? [])
        .map((r) => joinProfile<Profile>((r as { profils: unknown }).profils))
        .filter((p): p is Profile => !!p?.id);
    },
  });

  const { data: assignments = [] } = useQuery({
    queryKey: ["affectations", schoolId, "v2"],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select(
          "id, affectations_enseignement(teacher_id, class_section_id, subject_id)",
        )
        .eq("school_id", schoolId!);
      if (error) throw error;
      const rows: {
        teacher_id: string;
        class_section_id: string;
        subject_id: string;
      }[] = [];
      for (const cls of data ?? []) {
        const affs = (
          cls as {
            affectations_enseignement?: {
              teacher_id: string;
              class_section_id: string;
              subject_id: string;
            }[] | null;
          }
        ).affectations_enseignement;
        if (!Array.isArray(affs)) continue;
        for (const a of affs) {
          rows.push({
            teacher_id: a.teacher_id,
            class_section_id: a.class_section_id || cls.id,
            subject_id: a.subject_id,
          });
        }
      }
      return rows;
    },
  });

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ["ecole-compositions", schoolId, classId],
    enabled: !!schoolId && classIds.length > 0,
    queryFn: async () => {
      let q = supabase
        .from("composition_sessions")
        .select(
          "id, title, period_label, starts_on, ends_on, class_section_id, classes(id, name)",
        )
        .in("class_section_id", classId ? [classId] : classIds)
        .order("starts_on", { ascending: false });
      const { data, error } = await q;
      if (error) throw error;
      const list = (data ?? []) as unknown as {
        id: string;
        title: string;
        period_label: string;
        starts_on: string;
        ends_on: string;
        class_section_id: string;
        classes: { id: string; name: string } | null;
      }[];
      if (list.length === 0) return [] as SessionRow[];

      const { data: papers } = await supabase
        .from("evaluations")
        .select(
          "id, session_id, eval_date, start_time, end_time, matieres(name)",
        )
        .in(
          "session_id",
          list.map((s) => s.id),
        )
        .eq("type", "composition")
        .order("eval_date", { ascending: true });

      type Paper = SessionRow["papers"][number] & { session_id: string };
      const bySession = new Map<string, SessionRow["papers"]>();
      for (const p of (papers ?? []) as unknown as Paper[]) {
        const listP = bySession.get(p.session_id) ?? [];
        listP.push(p);
        bySession.set(p.session_id, listP);
      }

      return list.map(
        (s): SessionRow => ({
          ...s,
          papers: bySession.get(s.id) ?? [],
        }),
      );
    },
  });

  const openCreate = () => {
    const initial = classId || classes[0]?.id || "";
    if (!initial) {
      toast.error("Créez d’abord une classe");
      return;
    }
    setFormClassId(initial);
    setShowForm(true);
  };

  const handleDelete = async (session: SessionRow) => {
    setDeletingId(session.id);
    // Papers have session_id ON DELETE SET NULL — delete papers first, then session.
    const { error: papersError } = await supabase
      .from("evaluations")
      .delete()
      .eq("session_id", session.id);
    if (papersError) {
      setDeletingId(null);
      toast.error(papersError.message || "Suppression impossible");
      return;
    }
    const { error } = await supabase
      .from("composition_sessions")
      .delete()
      .eq("id", session.id);
    setDeletingId(null);
    if (error) {
      toast.error(error.message || "Suppression impossible");
      return;
    }
    toast.success("Composition supprimée");
    setPendingDelete(null);
    void qc.invalidateQueries({ queryKey: ["ecole-compositions"] });
    void qc.invalidateQueries({ queryKey: ["evaluations"] });
    void qc.invalidateQueries({ queryKey: ["teacher-mes-devoirs"] });
  };

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["ecole-compositions"] });
    void qc.invalidateQueries({ queryKey: ["evaluations"] });
    void qc.invalidateQueries({ queryKey: ["teacher-mes-devoirs"] });
    void qc.invalidateQueries({ queryKey: ["teacher-home"] });
    void qc.invalidateQueries({ queryKey: ["student-home"] });
    void qc.invalidateQueries({ queryKey: ["ecole-home"] });
  };

  const [when, setWhen] = useState<When>("avenir");
  const [periodF, setPeriodF] = useState("");
  const [dates, setDates] = useState<DateRange>({ from: "", to: "" });
  const periods = useMemo(
    () => [...new Set(sessions.map((x) => x.period_label).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true })),
    [sessions],
  );
  const shown = useMemo(
    () => sessions.filter((x) => (!periodF || x.period_label === periodF) && inDateRange(dates, x.starts_on, x.ends_on)),
    [sessions, periodF, dates],
  );
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const toggleOpen = (ids: string[], open: boolean) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (open) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const today = new Date().toISOString().slice(0, 10);
  const statusOf = (x: SessionRow): Exclude<When, "toutes"> => (x.ends_on < today ? "passees" : x.starts_on > today ? "avenir" : "encours");

  const counts = useMemo(() => {
    const c: Record<When, number> = { avenir: 0, encours: 0, passees: 0, toutes: shown.length };
    for (const x of shown) c[statusOf(x)] += 1;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, today]);

  // open on the first tab that has something: En cours, then À venir, then Passées
  const pickedTab = useRef(false);
  useEffect(() => {
    if (pickedTab.current || isLoading || sessions.length === 0) return;
    pickedTab.current = true;
    const first = (["encours", "avenir", "passees"] as const).find((k) => counts[k] > 0);
    if (first) setWhen(first);
  }, [isLoading, sessions.length, counts]);

  /** one block per composition (same title and period), one row per class */
  const groups = useMemo(() => {
    const order = new Map(classes.map((c, i) => [c.id, i]));
    const map = new Map<string, { key: string; title: string; period: string; starts: string; ends: string; rows: SessionRow[] }>();
    for (const x of shown) {
      if (when !== "toutes" && statusOf(x) !== when) continue;
      const key = `${x.title.trim().toLowerCase()}|${x.period_label}`;
      const g = map.get(key) ?? { key, title: x.title, period: x.period_label, starts: x.starts_on, ends: x.ends_on, rows: [] };
      g.rows.push(x);
      if (x.starts_on < g.starts) g.starts = x.starts_on;
      if (x.ends_on > g.ends) g.ends = x.ends_on;
      map.set(key, g);
    }
    const list = [...map.values()];
    for (const g of list) g.rows.sort((a, b) => (order.get(a.class_section_id) ?? 999) - (order.get(b.class_section_id) ?? 999));
    // upcoming first by date; past ones most recent first
    list.sort((a, b) => (when === "passees" ? b.starts.localeCompare(a.starts) : a.starts.localeCompare(b.starts)));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, classes, when, today]);

  return (
    <div>
      {copyFrom && user ? (
        <CopyCompositionModal
          session={copyFrom}
          sourceName={copyFrom.classes?.name ?? classNameById.get(copyFrom.class_section_id) ?? "Classe"}
          classes={classes.map((c) => ({ id: c.id, name: c.name, grade_level: c.grade_level }))}
          assignments={assignments}
          userId={user.id}
          onClose={() => setCopyFrom(null)}
          onDone={() => {
            setCopyFrom(null);
            invalidate();
          }}
        />
      ) : null}
      <ConfirmPasswordDialog
        open={!!pendingDelete}
        title={
          pendingDelete
            ? `Supprimer « ${pendingDelete.title} » ?`
            : "Confirmer"
        }
        description="Cette composition et toutes ses épreuves seront définitivement retirées. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Supprimer la composition"
        onCancel={() => setPendingDelete(null)}
        onVerified={async () => {
          if (pendingDelete) await handleDelete(pendingDelete);
        }}
      />
      <PageBanner
        title="Compositions"
        subtitle="Sessions multi-matières sur 2–3 jours — planifiées par l’administration"
        actions={
          <Button type="button" onClick={openCreate} disabled={readOnly}>
            <Plus className="h-4 w-4" />
            Nouvelle composition
          </Button>
        }
      />
      <SectionTabs group="notes" />
      {readOnly ? <ReadOnlyBanner module="compositions" /> : null}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {WHEN.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setWhen(key)}
              className={cn(
                "rounded px-3 py-1.5 text-sm font-medium transition",
                when === key ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300",
              )}
            >
              {label}
              <span className={cn("ml-1.5 text-xs", when === key ? "text-white/80" : "text-slate-400")}>{counts[key]}</span>
            </button>
          ))}
        </div>
        <Select
          id="compo-classe"
          aria-label="Classe"
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
          className="h-10 w-auto min-w-44"
        >
          <option value="">Toutes les classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>

      {sessions.length > 0 ? (
        <div className="-mt-2 mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 dark:border-[var(--border)] dark:bg-slate-900/40">
          <DateRangeFilter value={dates} onChange={setDates} />
          {periods.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-xs font-semibold text-slate-500">Trimestre</span>
          {["", ...periods].map((p) => (
            <button
              key={p || "_all"}
              type="button"
              onClick={() => setPeriodF(p)}
              className={cn(
                "rounded px-2.5 py-1 text-xs font-medium transition",
                periodF === p ? "bg-brand-700 text-white" : "bg-white text-slate-600 hover:text-brand-800 dark:bg-[var(--surface)] dark:text-slate-300",
              )}
            >
              {p || "Tous"}
            </button>
          ))}
          </div>
          ) : null}
          {periodF || dates.from || dates.to ? (
            <button
              type="button"
              onClick={() => {
                setPeriodF("");
                setDates({ from: "", to: "" });
              }}
              className="ml-auto text-xs font-semibold text-brand-700 hover:underline"
            >
              Effacer les filtres
            </button>
          ) : null}
        </div>
      ) : null}

      {isLoading ? (
        <p className="text-slate-500">Chargement…</p>
      ) : groups.length === 0 ? (
        <EmptyState
          message={
            sessions.length === 0
              ? "Aucune composition pour l’instant. Créez-en une avec « Nouvelle composition »."
              : `Aucune composition ${WHEN.find(([k]) => k === when)?.[1].toLowerCase()} pour cette sélection.`
          }
        />
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <section key={g.key} className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
              <header className="border-b border-slate-100 dark:border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => {
                    const ids = g.rows.map((r) => r.id);
                    toggleOpen(ids, !ids.every((id) => openIds.has(id)));
                  }}
                  className="flex w-full flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900/40"
                  title="Voir le calendrier de toutes les classes"
                >
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">{g.title}</h3>
                  <p className="text-sm text-slate-500">
                    {g.period} · {rangeLabel(g.starts, g.ends)} · {g.rows.length} classe{g.rows.length > 1 ? "s" : ""}
                  </p>
                </div>
                <span className="text-xs font-semibold text-brand-700">
                  {g.rows.every((r) => openIds.has(r.id)) ? "Masquer le calendrier" : "Voir le calendrier"}
                </span>
                </button>
              </header>
              <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
                {g.rows.map((x) => {
                  const st = statusOf(x);
                  const open = openIds.has(x.id);
                  const days = byDay(x.papers);
                  return (
                    <li key={x.id}>
                      <div className="flex items-center gap-3 px-4 py-2.5">
                        <button type="button" onClick={() => toggleOpen([x.id], !open)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
                          <ChevronRight className={cn("h-4 w-4 shrink-0 text-slate-400 transition", open && "rotate-90")} />
                          <ClassColorDot id={x.class_section_id} name={x.classes?.name ?? ""} />
                          <span className="w-28 shrink-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{x.classes?.name ?? classNameById.get(x.class_section_id) ?? "Classe"}</span>
                          <span className="hidden text-sm text-slate-600 sm:inline dark:text-slate-300">{rangeLabel(x.starts_on, x.ends_on)}</span>
                          <span className="text-sm text-slate-500">
                            {x.papers.length} épreuve{x.papers.length !== 1 ? "s" : ""}
                          </span>
                          <span className={cn("ml-auto shrink-0 rounded px-2 py-0.5 text-xs font-semibold", STATUS_STYLE[st])}>{STATUS_LABEL[st]}</span>
                        </button>
                        {readOnly ? null : (
                          <button
                            type="button"
                            onClick={() => setCopyFrom(x)}
                            className="shrink-0 rounded p-1.5 text-slate-400 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-emerald-950/40"
                            aria-label={`Copier la composition de ${x.classes?.name ?? "cette classe"} vers d’autres classes`}
                            title="Copier vers d’autres classes"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                        )}
                        {readOnly ? null : (
                          <button
                            type="button"
                            disabled={deletingId === x.id}
                            onClick={() => setPendingDelete(x)}
                            className="shrink-0 rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:hover:bg-rose-950/40"
                            aria-label={`Supprimer la composition de ${x.classes?.name ?? "cette classe"}`}
                            title="Supprimer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {open ? (
                        <div className="bg-slate-50 px-4 py-3 pl-12 dark:bg-slate-900/40">
                          {days.length === 0 ? (
                            <p className="text-sm text-slate-500">Aucune épreuve.</p>
                          ) : (
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              {days.map(([day, papers]) => (
                                <div key={day}>
                                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                    {day === "_" ? "Date à fixer" : formatDateSafe(day, "EEEE d MMM", { locale: fr })}
                                  </p>
                                  <ul className="space-y-1">
                                    {papers.map((p) => (
                                      <li key={p.id} className="flex items-baseline gap-2 text-sm">
                                        <span className="w-24 shrink-0 tabular-nums text-slate-500">
                                          {p.start_time ? `${p.start_time.slice(0, 5)}${p.end_time ? `–${p.end_time.slice(0, 5)}` : ""}` : "heure à fixer"}
                                        </span>
                                        <Link
                                          to={`/classes/${x.class_section_id}/notes/${p.id}`}
                                          className="font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50"
                                          title="Voir / saisir les notes"
                                        >
                                          {p.matieres?.name ?? "Matière"}
                                        </Link>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {showForm && formClassId && user && schoolId ? (
        <CompositionSessionModal
          open={showForm}
          classId={formClassId}
          className={classNameById.get(formClassId) ?? "classe"}
          classes={classes.map((c) => ({ id: c.id, name: c.name }))}
          onClassIdChange={setFormClassId}
          schoolId={schoolId}
          userId={user.id}
          teachers={teachers}
          assignments={assignments}
          subjects={subjects}
          defaultPeriod={initialGradingPeriod(COMPOSITION_PERIODS)}
          onClose={() => setShowForm(false)}
          onSaved={invalidate}
        />
      ) : null}
    </div>
  );
}
