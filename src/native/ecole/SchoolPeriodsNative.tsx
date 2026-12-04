import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CircleHelp, Lock, LockOpen, Pencil } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn, personName } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { DateRow, InputRow, PickerLine, useSchoolYears } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner } from "./ui";

/** Android « Périodes et clôture » = iOS SchoolPeriodsView. */
const STEPS: CoachMarkStep[] = [
  { id: "pe.year", icon: <CalendarDays />, title: "Année scolaire", message: "Choisissez l’année : ses trois Trimestres s’affichent." },
  { id: "pe.list", icon: <Lock />, title: "Clôturer", message: "Clôturer un Trimestre verrouille ses notes : plus personne ne peut les modifier, sauf en le rouvrant avec une raison. Les dates servent à compter les absences de chaque bulletin." },
  { id: "pe.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const LABELS = ["Trimestre 1", "Trimestre 2", "Trimestre 3"];
type Period = { id: string; label: string; status: string | null; start_date: string | null; end_date: string | null; closed_at: string | null; reopened_at: string | null; reopen_reason: string | null };
type Bounds = { start_date: string | null; end_date: string | null };
type Log = { id: string; action: string; actor_id: string | null; reason: string | null; created_at: string; period_id: string; actor?: string };
type Action = { kind: "close" | "reopen" | "dates"; label: string; start: string; end: string };
const fmtDay = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const dateTime = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export default function SchoolPeriodsNative() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const yearsQ = useSchoolYears();
  const years = useMemo(() => yearsQ.data ?? [], [yearsQ.data]);
  const [yearId, setYearId] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  useEffect(() => {
    if (!yearId && years.length) setYearId((years.find((y) => y.is_current) ?? years[0])!.id);
  }, [years, yearId]);
  const q = useQuery({
    queryKey: ["periodes", schoolId, yearId, "ios"],
    enabled: !!schoolId && !!yearId,
    queryFn: async () => {
      const { data, error } = await supabase.from("periodes_scolaires").select("id, label, status, start_date, end_date, closed_at, reopened_at, reopen_reason").eq("school_id", schoolId!).eq("academic_year_id", yearId);
      if (error) throw error;
      const stored = (data ?? []) as Period[];
      const bounds: Record<string, Bounds> = {};
      for (const l of LABELS) {
        const { data: b } = await supabase.rpc("ef_period_bounds_for_year", { p_academic_year_id: yearId, p_label: l });
        const row = Array.isArray(b) ? (b[0] as Bounds | undefined) : (b as Bounds | null);
        if (row) bounds[l] = row;
      }
      let log: Log[] = [];
      if (stored.length) {
        const { data: lg } = await supabase.from("periodes_scolaires_log").select("id, action, actor_id, reason, created_at, period_id").in("period_id", stored.map((p) => p.id)).order("created_at", { ascending: false }).limit(30);
        log = (lg ?? []) as Log[];
        const ids = [...new Set(log.flatMap((l) => (l.actor_id ? [l.actor_id] : [])))];
        if (ids.length) {
          const { data: people } = await supabase.from("profils").select("id, first_name, last_name").in("id", ids);
          const names = Object.fromEntries(((people ?? []) as { id: string; first_name: string | null; last_name: string | null }[]).map((p) => [p.id, personName(p.first_name, p.last_name)]));
          log = log.map((l) => ({ ...l, actor: l.actor_id ? names[l.actor_id] ?? "—" : "Système" }));
        }
      }
      return { stored, bounds, log };
    },
  });
  const ready = !yearsQ.isLoading && (!yearId || !q.isLoading);
  const tour = useTabTour("periodes-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const year = years.find((y) => y.id === yearId);
  const stored = q.data?.stored ?? [];
  const log = q.data?.log ?? [];
  const today = new Date().toISOString().slice(0, 10);

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Périodes et clôture" titleSize={24} subtitle="Clôturez un Trimestre pour verrouiller ses notes. Chaque modification de note est gardée dans l’historique." onHelp={tour.start} helpCoach="pe.help" />
      {q.error ? <p className="text-[15px] text-[#d4372e]">{(q.error as Error).message}</p> : null}
      {years.length === 0 ? (
        <p className={cn("text-[15px]", MUTED)}>Créez d’abord une année scolaire.</p>
      ) : (
        <>
          <div className={cn(HOME_CARD, "px-4")} {...coachTarget("pe.year")}>
            <PickerLine label="Année scolaire" value={yearId} onChange={setYearId} options={years.map((y) => ({ value: y.id, label: y.label + (y.is_current ? " (courante)" : "") }))} />
          </div>
          <div className="space-y-2.5" {...coachTarget("pe.list")}>
            {LABELS.map((label) => {
              const p = stored.find((x) => x.label === label);
              const closed = p?.status === "cloturee";
              const start = p?.start_date ?? q.data?.bounds[label]?.start_date ?? null;
              const end = p?.end_date ?? q.data?.bounds[label]?.end_date ?? null;
              const fromDefault = !(p?.start_date && p?.end_date);
              const a = (kind: Action["kind"]) => setAction({ kind, label, start: (start ?? today).slice(0, 10), end: (end ?? today).slice(0, 10) });
              return (
                <article key={label} className={cn(HOME_CARD, "space-y-2 p-4")}>
                  <div className="flex items-center gap-2">
                    <span className={cn("text-[17px] font-semibold", INK)}>{label}</span>
                    {closed ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#b45309] dark:text-amber-300">
                        <Lock className="h-3 w-3" /> Clôturé
                      </span>
                    ) : (
                      <span className="text-[12px] font-bold text-[#047857] dark:text-emerald-300">Ouvert</span>
                    )}
                  </div>
                  <p className={cn("text-[13px]", MUTED)}>{start && end ? `Du ${fmtDay(start)} au ${fmtDay(end)}${fromDefault ? " (dates par défaut : année divisée en 3)" : ""}` : "Dates non définies"}</p>
                  {closed && p?.closed_at ? <p className={cn("text-[12px]", MUTED)}>Clôturé le {dateTime(p.closed_at)}</p> : null}
                  {!closed && p?.reopened_at ? <p className={cn("text-[12px]", MUTED)}>Rouvert le {dateTime(p.reopened_at)}{p.reopen_reason ? ` — ${p.reopen_reason}` : ""}</p> : null}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => a("dates")} className={cn("inline-flex min-h-9 items-center gap-1 rounded-[6px] border border-[#cbd5e1] px-3 text-[12px] font-semibold dark:border-[var(--border)]", INK)}>
                      <Pencil className="h-3.5 w-3.5" /> Dates
                    </button>
                    {closed ? (
                      <button type="button" onClick={() => a("reopen")} className={cn("inline-flex min-h-9 items-center gap-1 rounded-[6px] border border-[#cbd5e1] px-3 text-[12px] font-semibold dark:border-[var(--border)]", INK)}>
                        <LockOpen className="h-3.5 w-3.5" /> Rouvrir
                      </button>
                    ) : (
                      <button type="button" onClick={() => a("close")} className="inline-flex min-h-9 items-center gap-1 rounded-[6px] bg-[#0f766e] px-3 text-[12px] font-semibold text-white">
                        <Lock className="h-3.5 w-3.5" /> Clôturer
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <p className={cn("px-1 text-[12px]", MUTED)}>Les dates servent à compter les absences de chaque bulletin : seules les absences de la période comptent. Tant que vous n’avez pas saisi de dates, l’année est divisée en trois parts égales.</p>
          {log.length ? (
            <section className={cn(HOME_CARD, "overflow-hidden")}>
              <p className={cn("p-4 text-[17px] font-semibold", INK)}>Journal</p>
              {log.map((l) => (
                <div key={l.id} className="space-y-0.5 border-t border-[#e2e8f0] px-4 py-2.5 dark:border-[var(--border)]">
                  <div className="flex items-baseline gap-1.5">
                    <span className={cn("text-[15px] font-semibold", INK)}>{l.action === "close" ? "Clôture" : l.action === "reopen" ? "Réouverture" : "Dates modifiées"}</span>
                    <span className={cn("text-[15px]", MUTED)}>· {stored.find((p) => p.id === l.period_id)?.label ?? ""}</span>
                    <span className="flex-1" />
                    <span className={cn("text-[12px]", MUTED)}>{dateTime(l.created_at)}</span>
                  </div>
                  <p className={cn("text-[12px]", MUTED)}>
                    Par {l.actor ?? "Système"}
                    {l.reason ? ` — ${l.reason}` : ""}
                  </p>
                </div>
              ))}
            </section>
          ) : null}
        </>
      )}
      {action ? <PeriodActionSheet action={action} yearId={yearId} yearLabel={year?.label ?? ""} onClose={() => setAction(null)} onDone={() => { for (const k of ["periodes", "periodes-bornes", "periodes-log", "period-closed", "grading-period-facts", "period-close-summary"]) void qc.invalidateQueries({ queryKey: [k] }); }} /> : null}
      {tour.overlay}
    </div>
  );
}

type Summary = { classes: number; classes_with_notes: number; classes_without_notes: number; notes: number; evaluations: number; invalid_notes: number };

function PeriodActionSheet({ action, yearId, yearLabel, onClose, onDone }: { action: Action; yearId: string; yearLabel: string; onClose: () => void; onDone: () => void }) {
  const { schoolId } = useAuth();
  const [start, setStart] = useState(action.start);
  const [end, setEnd] = useState(action.end);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: summary } = useQuery({
    queryKey: ["period-close-summary", schoolId, yearId, action.label],
    enabled: action.kind === "close" && !!schoolId,
    queryFn: async () => {
      const { data } = await supabase.rpc("ef_period_close_summary", { p_school_id: schoolId, p_academic_year_id: yearId, p_label: action.label });
      return (Array.isArray(data) ? data[0] : data) as Summary | null;
    },
  });
  const title = action.kind === "close" ? `Clôturer le ${action.label} ?` : action.kind === "reopen" ? `Rouvrir le ${action.label} ?` : `Dates — ${action.label}`;
  const submit = async () => {
    if (!schoolId) return;
    if (action.kind !== "reopen" && end < start) return setError("La date de fin doit être après la date de début");
    if (action.kind === "reopen" && reason.trim().length < 5) return setError("Indiquez la raison (5 caractères minimum)");
    setSaving(true);
    const base = { p_school_id: schoolId, p_academic_year_id: yearId, p_label: action.label };
    const { error: e } =
      action.kind === "close"
        ? await supabase.rpc("ef_close_period", { ...base, p_start: start, p_end: end })
        : action.kind === "reopen"
          ? await supabase.rpc("ef_reopen_period", { ...base, p_reason: reason.trim() })
          : await supabase.rpc("ef_set_period_dates", { ...base, p_start: start, p_end: end });
    setSaving(false);
    if (e) return setError(e.message);
    onDone();
    onClose();
  };
  const dates = (
    <EduSheetSection title="Dates">
      <DateRow label="Début de la période" value={start} onChange={setStart} />
      <DateRow label="Fin de la période" value={end} onChange={setEnd} />
    </EduSheetSection>
  );
  return (
    <EduFormSheet open title={title} primary={saving ? "…" : action.kind === "close" ? "Clôturer" : action.kind === "reopen" ? "Rouvrir" : "Enregistrer"} primaryDisabled={saving} busy={saving} onPrimary={() => void submit()} onClose={onClose} size="large">
      <div className="space-y-5">
        {action.kind === "close" ? (
          <>
            <EduSheetSection>
              <p className={cn("text-[15px]", INK)}>Année scolaire {yearLabel}. Après la clôture, plus personne (même l’administration) ne peut ajouter, modifier ou supprimer une note ou une évaluation de cette période, sauf si vous la rouvrez.</p>
            </EduSheetSection>
            <EduSheetSection title="Résumé">
              {summary ? (
                <>
                  <p className={cn("text-[15px]", INK)}>{summary.notes} note(s) dans {summary.evaluations} évaluation(s)</p>
                  <p className={cn("text-[15px]", INK)}>{summary.classes_with_notes} classe(s) sur {summary.classes} ont des notes</p>
                  {summary.classes_without_notes > 0 ? <p className="text-[15px] text-[#b45309]">{summary.classes_without_notes} classe(s) sans aucune note pour cette période</p> : null}
                  {summary.invalid_notes > 0 ? <p className="text-[15px] text-[#d4372e]">{summary.invalid_notes} note(s) hors limites (par ex. supérieure au maximum). Corrigez-les avant de clôturer.</p> : null}
                </>
              ) : (
                <p className={cn("text-[15px]", MUTED)}>Chargement…</p>
              )}
            </EduSheetSection>
            {dates}
          </>
        ) : action.kind === "reopen" ? (
          <>
            <EduSheetSection>
              <p className={cn("text-[15px]", INK)}>Les notes de cette période pourront de nouveau être modifiées. La raison est gardée dans le journal. Pensez à clôturer de nouveau après la correction.</p>
            </EduSheetSection>
            <EduSheetSection title="Raison de la réouverture">
              <InputRow multiline placeholder="Ex. : erreur de saisie en Mathématiques, 6e A" value={reason} onChange={setReason} />
            </EduSheetSection>
          </>
        ) : (
          dates
        )}
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}
