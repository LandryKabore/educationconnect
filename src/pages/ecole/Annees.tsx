import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarPlus, Check, History, Lock, LockOpen, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { usePublicSettings } from "@/hooks/usePublicSettings";
import { supabase } from "@/lib/supabase";
import type { AcademicYear } from "@/lib/types";
import { TRIMESTER_PERIODS } from "@/lib/averages";
import { isoToFr } from "@/lib/dateFr";
import { nextYearLabel } from "@/lib/rentree";
import { cn } from "@/lib/utils";
import { SetupGuideBar } from "@/components/SetupGuideBar";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { Modal } from "@/components/Modal";
import { NotesHistoryModal } from "@/components/NotesHistoryModal";
import { CloseModal, DatesModal, ReopenModal } from "@/components/ecole/PeriodModals";
import { Badge, Button, Card, DateInputFr, EmptyState, Input, Label } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";

type PeriodRow = {
  id: string;
  label: string;
  status: "ouverte" | "cloturee";
  start_date: string | null;
  end_date: string | null;
  closed_at: string | null;
  reopened_at: string | null;
  reopen_reason: string | null;
};
type Bounds = { start_date: string; end_date: string; source: string };
type LogRow = { id: string; action: "close" | "reopen" | "dates"; actor_id: string | null; reason: string | null; created_at: string; period_id: string };

const ACTION_LABEL: Record<LogRow["action"], string> = { close: "Clôture", reopen: "Réouverture", dates: "Dates modifiées" };
const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const days = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00`) - Date.parse(`${a.slice(0, 10)}T00:00:00`)) / 86_400_000);

/**
 * « Année et trimestres »: the year on one page — where we are in it, its three Trimestres
 * (dates, clôture), the rentrée when the year ends, and the other years.
 */
export default function Annees() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const { defaultYearLabel } = usePublicSettings();
  const today = isoDay(new Date());

  const [viewId, setViewId] = useState("");
  const [form, setForm] = useState<null | { id: string | null; label: string; start: string; end: string }>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<AcademicYear | null>(null);
  const [pendingCurrent, setPendingCurrent] = useState<AcademicYear | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [reopening, setReopening] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const { data: years = [], isLoading } = useQuery({
    queryKey: ["annees", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase.from("annees_scolaires").select("*").eq("school_id", schoolId!).order("start_date", { ascending: false });
      if (error) throw error;
      return data as AcademicYear[];
    },
  });
  const current = years.find((y) => y.is_current) ?? null;
  useEffect(() => {
    if (!viewId && years.length) setViewId((current ?? years[0]).id);
  }, [years, current, viewId]);
  const year = years.find((y) => y.id === viewId) ?? null;
  // a year prepared for the rentrée: starts after the current one, not current yet
  const prepared = current ? (years.find((y) => !y.is_current && y.start_date > current.start_date) ?? null) : null;

  const { data: stored = [] } = useQuery({
    queryKey: ["periodes", schoolId, viewId],
    enabled: !!schoolId && !!viewId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("periodes_scolaires")
        .select("id, label, status, start_date, end_date, closed_at, reopened_at, reopen_reason")
        .eq("school_id", schoolId!)
        .eq("academic_year_id", viewId);
      if (error) throw error;
      return (data ?? []) as PeriodRow[];
    },
  });
  const { data: bounds = {} } = useQuery({
    queryKey: ["periodes-bornes", viewId, stored.map((p) => `${p.label}${p.start_date}${p.end_date}`).join()],
    enabled: !!viewId,
    queryFn: async () => {
      const out: Record<string, Bounds | null> = {};
      for (const label of TRIMESTER_PERIODS) {
        const { data } = await supabase.rpc("ef_period_bounds_for_year", { p_academic_year_id: viewId, p_label: label });
        out[label] = ((Array.isArray(data) ? data[0] : data) as Bounds | undefined) ?? null;
      }
      return out;
    },
  });
  const { data: log = [] } = useQuery({
    queryKey: ["periodes-log", schoolId, viewId, stored.map((p) => p.closed_at ?? p.reopened_at).join()],
    enabled: !!schoolId && stored.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("periodes_scolaires_log")
        .select("id, action, actor_id, reason, created_at, period_id")
        .in("period_id", stored.map((p) => p.id))
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as LogRow[];
    },
  });

  const byLabel = useMemo(() => new Map(stored.map((p) => [p.label, p])), [stored]);
  const trimesters = TRIMESTER_PERIODS.map((label) => {
    const p = byLabel.get(label);
    const b = bounds[label];
    const start = p?.start_date ?? b?.start_date ?? null;
    const end = p?.end_date ?? b?.end_date ?? null;
    const closed = p?.status === "cloturee";
    const state: "closed" | "now" | "past" | "next" =
      closed ? "closed" : start && end && start <= today && today <= end ? "now" : end && end < today ? "past" : "next";
    return { label, p, start, end, closed, state, fromDefault: !(p?.start_date && p?.end_date) };
  });

  const refreshPeriods = () => {
    for (const k of ["periodes", "periodes-bornes", "periodes-log", "period-closed", "attendance-periods"]) void qc.invalidateQueries({ queryKey: [k] });
  };
  const refreshYears = () => {
    for (const k of ["annees", "school-setup", "annee-courante", "classes", "attendance-periods", "ecole-home"]) void qc.invalidateQueries({ queryKey: [k] });
  };

  const openCreate = () =>
    setForm({ id: null, label: defaultYearLabel && !years.some((y) => y.label === defaultYearLabel) ? defaultYearLabel : "", start: "", end: "" });

  const saveYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !form) return;
    if (!form.label.trim()) return void toast.error("Indiquez le nom de l’année (ex. 2026-2027)");
    if (!form.start || !form.end) return void toast.error("Indiquez les dates de début et de fin (jj/mm/aaaa)");
    if (form.end <= form.start) return void toast.error("La fin doit être après le début");
    setSaving(true);
    const { error } = form.id
      ? await supabase.from("annees_scolaires").update({ label: form.label.trim(), start_date: form.start, end_date: form.end }).eq("id", form.id).eq("school_id", schoolId)
      : await supabase
          .from("annees_scolaires")
          .insert({ school_id: schoolId, label: form.label.trim(), start_date: form.start, end_date: form.end, is_current: years.length === 0 });
    setSaving(false);
    if (error) return void toast.error(error.message || "Enregistrement impossible");
    toast.success(form.id ? "Année mise à jour" : "Année créée");
    setForm(null);
    refreshYears();
  };

  const makeCurrent = async (y: AcademicYear) => {
    if (!schoolId) return;
    const { error: e1 } = await supabase.from("annees_scolaires").update({ is_current: false }).eq("school_id", schoolId);
    const { error } = e1 ? { error: e1 } : await supabase.from("annees_scolaires").update({ is_current: true }).eq("id", y.id);
    setPendingCurrent(null);
    if (error) return void toast.error(error.message || "Impossible de changer l’année courante");
    toast.success(`${y.label} est l’année courante`);
    setViewId(y.id);
    refreshYears();
  };

  const requestDelete = async (y: AcademicYear) => {
    const { count } = await supabase.from("classes").select("id", { count: "exact", head: true }).eq("academic_year_id", y.id);
    if ((count ?? 0) > 0) return void toast.error(`Impossible de supprimer : ${count} classe(s) sont liées à « ${y.label} ».`);
    setPendingDelete(y);
  };
  const deleteYear = async (y: AcademicYear) => {
    if (!schoolId) return;
    const { error } = await supabase.from("annees_scolaires").delete().eq("id", y.id).eq("school_id", schoolId);
    if (error) return void toast.error(error.message || "Suppression impossible");
    toast.success("Année supprimée");
    setPendingDelete(null);
    if (viewId === y.id) setViewId("");
    refreshYears();
  };

  // where we are in the year
  const total = year ? Math.max(1, days(year.start_date, year.end_date)) : 1;
  const elapsed = year ? days(year.start_date, today) : 0;
  const pct = Math.min(100, Math.max(0, (elapsed / total) * 100));
  const yearOver = !!year && year.end_date.slice(0, 10) < today;
  const notStarted = !!year && today < year.start_date.slice(0, 10);
  const daysLeft = year ? days(today, year.end_date) : 0;
  const showRentree = !!current && year?.id === current.id && (yearOver || daysLeft <= 60 || !!prepared);
  const next = nextYearLabel(current?.label);

  return (
    <div className="space-y-6">
      <ConfirmPasswordDialog
        open={!!pendingDelete}
        title={pendingDelete ? `Supprimer « ${pendingDelete.label} » ?` : "Confirmer"}
        description="Cette année scolaire sera définitivement retirée. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Supprimer l’année"
        onCancel={() => setPendingDelete(null)}
        onVerified={async () => {
          if (pendingDelete) await deleteYear(pendingDelete);
        }}
      />
      <SetupGuideBar />
      <PageBanner
        title="Année et trimestres"
        subtitle="Les dates de l’année, ses trois Trimestres et leur clôture, et la rentrée suivante."
        actions={
          <Button variant="outline" onClick={() => setShowHistory(true)}>
            <History className="h-4 w-4" />
            Historique des notes
          </Button>
        }
      />

      {isLoading ? (
        <p className="text-slate-500">Chargement…</p>
      ) : years.length === 0 ? (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Créez votre année scolaire</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">Ses dates servent aux Trimestres, aux absences et aux bulletins.</p>
          <Button data-tour="year-create" onClick={openCreate}>
            <CalendarPlus className="h-4 w-4" />
            Créer l’année
          </Button>
        </Card>
      ) : year ? (
        <>
          {/* the year */}
          <Card data-tour="year-card" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{year.label}</h2>
                  {year.is_current ? <Badge tone="success">Année courante</Badge> : prepared?.id === year.id ? <Badge tone="info">Rentrée en préparation</Badge> : <Badge>Autre année</Badge>}
                </div>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                  Du {isoToFr(year.start_date)} au {isoToFr(year.end_date)} ·{" "}
                  {yearOver ? (
                    <span className="font-medium text-red-700 dark:text-red-400">terminée depuis le {isoToFr(year.end_date)}</span>
                  ) : notStarted ? (
                    `commence dans ${days(today, year.start_date)} jour(s)`
                  ) : (
                    `encore ${daysLeft} jour(s)`
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!year.is_current && current ? (
                  <Button size="sm" variant="outline" onClick={() => setViewId(current.id)}>
                    Revenir à {current.label}
                  </Button>
                ) : null}
                <Button
                  data-tour="year-dates"
                  size="sm"
                  variant="outline"
                  onClick={() => setForm({ id: year.id, label: year.label, start: year.start_date.slice(0, 10), end: year.end_date.slice(0, 10) })}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Dates de l’année
                </Button>
              </div>
            </div>

            {/* timeline: the three Trimestres, and today */}
            <div data-tour="year-timeline">
              <div className="relative flex h-10 overflow-hidden rounded-md border border-slate-200 dark:border-slate-700">
                {trimesters.map((t) => {
                  const w = t.start && t.end ? Math.max(4, (days(t.start, t.end) / total) * 100) : 100 / 3;
                  return (
                    <div
                      key={t.label}
                      style={{ width: `${w}%` }}
                      className={cn(
                        "flex items-center justify-center gap-1 border-r border-white/70 px-1 text-xs font-medium last:border-r-0",
                        t.closed
                          ? "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                          : t.state === "now"
                            ? "bg-brand-600 text-white"
                            : t.state === "past"
                              ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100"
                              : "bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
                      )}
                    >
                      {t.closed ? <Lock className="h-3 w-3 shrink-0" /> : null}
                      <span className="truncate">{t.label}</span>
                    </div>
                  );
                })}
                {!yearOver && !notStarted ? (
                  <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-red-600" style={{ left: `${pct}%` }} aria-hidden />
                ) : null}
              </div>
              <div className="mt-1 flex justify-between gap-2 text-xs text-slate-500">
                <span>{isoToFr(year.start_date)}</span>
                {!yearOver && !notStarted ? <span className="text-red-700 dark:text-red-400">Aujourd’hui · {Math.round(pct)} % de l’année</span> : null}
                <span>{isoToFr(year.end_date)}</span>
              </div>
            </div>
          </Card>

          {/* the rentrée */}
          {showRentree ? (
            <Card data-tour="year-rentree" className={cn("space-y-3 border-2", yearOver ? "border-red-200 dark:border-red-900/60" : "border-brand-200 dark:border-brand-800")}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Rentrée {prepared?.label ?? next}</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {yearOver ? `${current!.label} est terminée. ` : ""}
                    Créez la nouvelle année avec les mêmes classes, puis faites passer les élèves en une fois.
                  </p>
                </div>
                <Link to="/annees/rentree">
                  <Button>
                    {prepared ? "Continuer la rentrée" : "Préparer la rentrée"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
              <ol className="grid gap-2 text-sm sm:grid-cols-3">
                {[
                  { t: "Nouvelle année et ses classes", done: !!prepared },
                  { t: "Passage des élèves", done: false },
                  { t: "Commencer l’année", done: false },
                ].map((s, i) => (
                  <li
                    key={s.t}
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-3 py-2",
                      s.done
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
                        : "border-slate-200 dark:border-slate-700",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                        s.done ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
                      )}
                    >
                      {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    {s.t}
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}

          {/* the Trimestres */}
          <section data-tour="year-trimesters">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Trimestres</h2>
              <Link to="/suivi-notes" className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
                Avant de clôturer : voir le suivi des notes
              </Link>
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              {trimesters.map((t) => (
                <Card key={t.label} className={cn("flex flex-col gap-3", t.state === "now" && "ring-2 ring-brand-500")}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">{t.label}</h3>
                    {t.closed ? (
                      <Badge tone="warning">
                        <span className="inline-flex items-center gap-1">
                          <Lock className="h-3 w-3" /> Clôturé
                        </span>
                      </Badge>
                    ) : t.state === "now" ? (
                      <Badge tone="success">En cours</Badge>
                    ) : t.state === "past" ? (
                      <Badge tone="warning">Terminé, à clôturer</Badge>
                    ) : (
                      <Badge>À venir</Badge>
                    )}
                  </div>
                  <div className="text-sm text-slate-600 dark:text-slate-300">
                    <p>{t.start && t.end ? `Du ${isoToFr(t.start)} au ${isoToFr(t.end)}` : "Dates non définies"}</p>
                    {t.fromDefault && t.start ? <p className="text-xs text-slate-500">Dates par défaut (l’année divisée en trois)</p> : null}
                    {t.closed && t.p?.closed_at ? <p className="text-xs text-slate-500">Notes verrouillées le {fmtDateTime(t.p.closed_at)}</p> : null}
                    {!t.closed && t.p?.reopened_at ? (
                      <p className="text-xs text-slate-500">
                        Rouvert le {fmtDateTime(t.p.reopened_at)}
                        {t.p.reopen_reason ? ` — ${t.p.reopen_reason}` : ""}
                      </p>
                    ) : null}
                  </div>
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button data-tour="trimester-dates" size="sm" variant="outline" onClick={() => setEditing(t.label)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Dates
                    </Button>
                    {t.closed ? (
                      <Button size="sm" variant="outline" onClick={() => setReopening(t.label)}>
                        <LockOpen className="h-3.5 w-3.5" />
                        Rouvrir
                      </Button>
                    ) : t.state !== "next" ? (
                      <Button data-tour="trimester-close" size="sm" onClick={() => setClosing(t.label)}>
                        <Lock className="h-3.5 w-3.5" />
                        Clôturer
                      </Button>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
            <p className="mt-2 max-w-3xl text-xs text-slate-500">
              Clôturer un Trimestre verrouille ses notes : plus personne ne peut les modifier sans le rouvrir avec une raison. Ses dates comptent aussi
              pour les absences du bulletin.
            </p>
          </section>

          {log.length > 0 ? (
            <section>
              <h2 className="mb-2 text-lg font-semibold text-slate-900 dark:text-slate-100">Journal des clôtures</h2>
              <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-700">
                {log.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-sm">
                    <span className="w-32 shrink-0 text-slate-500">{fmtDateTime(r.created_at)}</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {ACTION_LABEL[r.action]} · {stored.find((p) => p.id === r.period_id)?.label ?? ""}
                    </span>
                    <span className="text-slate-500">par {r.actor_id ? "l’Administration" : "le système"}</span>
                    {r.reason ? <span className="w-full text-slate-600 dark:text-slate-300 sm:w-auto">« {r.reason} »</span> : null}
                  </div>
                ))}
              </Card>
            </section>
          ) : null}

          {/* all the years */}
          <section data-tour="year-all">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Toutes les années</h2>
              <Button size="sm" variant="outline" onClick={openCreate}>
                <CalendarPlus className="h-3.5 w-3.5" />
                Année vide
              </Button>
            </div>
            <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-700">
              {years.map((y) => (
                <div key={y.id} className={cn("flex flex-wrap items-center justify-between gap-2 px-4 py-3", y.id === viewId && "bg-slate-50 dark:bg-slate-800/50")}>
                  <button type="button" className="min-w-0 text-left" onClick={() => setViewId(y.id)}>
                    <span className="font-medium text-slate-900 dark:text-slate-100">{y.label}</span>{" "}
                    {y.is_current ? <Badge tone="success">Courante</Badge> : prepared?.id === y.id ? <Badge tone="info">Rentrée en préparation</Badge> : null}
                    <span className="block text-xs text-slate-500">
                      {isoToFr(y.start_date)} — {isoToFr(y.end_date)}
                    </span>
                  </button>
                  <div className="flex flex-wrap gap-2">
                    {y.id !== viewId ? (
                      <Button size="sm" variant="ghost" onClick={() => setViewId(y.id)}>
                        Voir
                      </Button>
                    ) : null}
                    {!y.is_current && prepared?.id !== y.id ? (
                      <Button size="sm" variant="outline" onClick={() => setPendingCurrent(y)}>
                        Définir comme courante
                      </Button>
                    ) : null}
                    {!y.is_current ? (
                      <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => void requestDelete(y)}>
                        <Trash2 className="h-3.5 w-3.5" />
                        Supprimer
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </Card>
          </section>
        </>
      ) : (
        <EmptyState message="Année introuvable." />
      )}

      {form ? (
        <Modal open title={form.id ? "Dates de l’année" : "Nouvelle année (vide)"} onClose={() => setForm(null)} closeDisabled={saving}>
          <form onSubmit={(e) => void saveYear(e)} className="space-y-4">
            {!form.id && years.length > 0 ? (
              <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-100">
                Pour la rentrée, utilisez plutôt « Préparer la rentrée » : les classes et les élèves suivent.
              </p>
            ) : null}
            <div>
              <Label htmlFor="annee-nom">Nom de l’année</Label>
              <Input
                id="annee-nom"
                placeholder={next || defaultYearLabel || "2026-2027"}
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                required
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="annee-debut">Début</Label>
                <DateInputFr id="annee-debut" value={form.start} onChange={(v) => setForm({ ...form, start: v })} required />
              </div>
              <div>
                <Label htmlFor="annee-fin">Fin</Label>
                <DateInputFr id="annee-fin" value={form.end} onChange={(v) => setForm({ ...form, end: v })} required />
              </div>
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={saving}>
                {saving ? "Enregistrement…" : form.id ? "Enregistrer" : "Créer"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setForm(null)}>
                Annuler
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}

      {pendingCurrent ? (
        <Modal open title={`Faire de ${pendingCurrent.label} l’année courante ?`} onClose={() => setPendingCurrent(null)}>
          <div className="space-y-4 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              Toute l’application (classes, présences, notes, bulletins) affichera {pendingCurrent.label}. Les élèves ne changent pas de classe : pour
              la rentrée, utilisez « Préparer la rentrée ».
            </p>
            <div className="flex gap-2">
              <Button onClick={() => void makeCurrent(pendingCurrent)}>Oui, changer d’année</Button>
              <Button variant="ghost" onClick={() => setPendingCurrent(null)}>
                Annuler
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {closing && schoolId && year ? (
        <CloseModal
          schoolId={schoolId}
          yearId={year.id}
          yearLabel={year.label}
          label={closing}
          start={byLabel.get(closing)?.start_date ?? bounds[closing]?.start_date ?? ""}
          end={byLabel.get(closing)?.end_date ?? bounds[closing]?.end_date ?? ""}
          onClose={() => setClosing(null)}
          onDone={() => {
            setClosing(null);
            refreshPeriods();
          }}
        />
      ) : null}
      {reopening && schoolId && year ? (
        <ReopenModal
          schoolId={schoolId}
          yearId={year.id}
          label={reopening}
          onClose={() => setReopening(null)}
          onDone={() => {
            setReopening(null);
            refreshPeriods();
          }}
        />
      ) : null}
      {editing && schoolId && year ? (
        <DatesModal
          schoolId={schoolId}
          yearId={year.id}
          label={editing}
          start={byLabel.get(editing)?.start_date ?? bounds[editing]?.start_date ?? ""}
          end={byLabel.get(editing)?.end_date ?? bounds[editing]?.end_date ?? ""}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            refreshPeriods();
          }}
        />
      ) : null}
      <NotesHistoryModal open={showHistory} onClose={() => setShowHistory(false)} title="Historique des modifications de notes (toute l’école)" />
    </div>
  );
}
