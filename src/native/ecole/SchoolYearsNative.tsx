import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CircleHelp, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { BannerButton, DateRow, InputRow, dayFr, invalidateSchool, useSchoolYears, type SchoolYear } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner } from "./ui";

/** Android « Années scolaires » = iOS SchoolYearsView. */
const STEPS: CoachMarkStep[] = [
  { id: "an.new", icon: <Plus />, title: "Nouvelle année", message: "Créez l’année scolaire avec ses dates de début et de fin. La première créée devient l’année courante." },
  { id: "an.list", icon: <CalendarDays />, title: "Année courante", message: "Les classes, notes et bulletins se rapportent à l’année courante. « Définir courante » pour en changer." },
  { id: "an.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type Draft = { yearId: string | null; label: string; start: string; end: string };

export default function SchoolYearsNative() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const q = useSchoolYears();
  const years = q.data ?? [];
  const [editing, setEditing] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<SchoolYear | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = !q.isLoading;
  const tour = useTabTour("annees-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const refresh = () => invalidateSchool(qc, "annees", "annees-scolaires", "statistiques-annees", "current-year");
  const openCreate = () => {
    const now = new Date();
    const y = now.getMonth() + 1 >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    setEditing({ yearId: null, label: `${y}-${y + 1}`, start: `${y}-10-01`, end: `${y + 1}-06-30` });
  };
  const setCurrent = async (y: SchoolYear) => {
    if (!schoolId) return;
    const a = await supabase.from("annees_scolaires").update({ is_current: false }).eq("school_id", schoolId);
    const b = a.error ? a : await supabase.from("annees_scolaires").update({ is_current: true }).eq("id", y.id);
    if (b.error) return setError(b.error.message);
    setError(null);
    refresh();
  };
  const requestDelete = async (y: SchoolYear) => {
    const { count } = await supabase.from("classes").select("id", { count: "exact", head: true }).eq("academic_year_id", y.id);
    if ((count ?? 0) > 0) return setError(`Impossible de supprimer : ${count} classe(s) sont liées à « ${y.label} ».`);
    setDeleting(y);
  };

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Années scolaires" subtitle="Créez, modifiez ou définissez l’année courante." onHelp={tour.start} helpCoach="an.help">
        <BannerButton icon={<Plus />} onClick={openCreate} coach="an.new">
          Nouvelle année
        </BannerButton>
      </SchoolBanner>
      {error ? <p className="text-[15px] text-[#d4372e]">{error}</p> : null}
      {years.length === 0 ? (
        <p className={cn("text-[15px]", MUTED)}>Aucune année scolaire. Créez l’année en cours.</p>
      ) : (
        <div className="space-y-2.5" {...coachTarget("an.list")}>
          {years.map((y) => (
            <article key={y.id} className={cn(HOME_CARD, "space-y-2.5 p-4")}>
              <div className="flex items-center gap-2">
                <span className={cn("text-[17px] font-semibold", INK)}>{y.label}</span>
                {y.is_current ? <span className="rounded-[4px] bg-[#ecfdf5] px-1.5 py-0.5 text-[12px] font-bold text-[#047857] dark:bg-emerald-500/15 dark:text-emerald-300">Courante</span> : null}
              </div>
              <p className={cn("text-[12px]", MUTED)}>
                {dayFr(y.start_date, "d MMM yyyy")} → {dayFr(y.end_date, "d MMM yyyy")}
              </p>
              <div className="flex items-center gap-2">
                {!y.is_current ? (
                  <button type="button" onClick={() => void setCurrent(y)} className="min-h-9 rounded-[6px] bg-[#0f766e] px-3 text-[12px] font-semibold text-white">
                    Définir courante
                  </button>
                ) : null}
                <button type="button" onClick={() => setEditing({ yearId: y.id, label: y.label, start: y.start_date, end: y.end_date })} className={cn("min-h-9 rounded-[6px] border border-[#cbd5e1] px-3 text-[12px] font-semibold dark:border-[var(--border)]", INK)}>
                  Modifier
                </button>
                <span className="flex-1" />
                <button type="button" aria-label={`Supprimer ${y.label}`} onClick={() => void requestDelete(y)} className="flex h-9 w-9 items-center justify-center text-[#d4372e]">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {editing ? <YearFormSheet draft={editing} isFirst={years.length === 0} onClose={() => setEditing(null)} onSaved={refresh} /> : null}
      <ConfirmPasswordDialog
        open={!!deleting}
        title={`Supprimer « ${deleting?.label ?? ""} » ?`}
        description="Cette année scolaire sera supprimée. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Supprimer"
        onCancel={() => setDeleting(null)}
        onVerified={async () => {
          const y = deleting;
          setDeleting(null);
          if (!y || !schoolId) return;
          const { error: e } = await supabase.from("annees_scolaires").delete().eq("id", y.id).eq("school_id", schoolId);
          if (e) setError(e.message);
          refresh();
        }}
      />
      {tour.overlay}
    </div>
  );
}

function YearFormSheet({ draft, isFirst, onClose, onSaved }: { draft: Draft; isFirst: boolean; onClose: () => void; onSaved: () => void }) {
  const { schoolId } = useAuth();
  const [d, setD] = useState(draft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!schoolId) return;
    if (d.end <= d.start) return setError("La date de fin doit être après la date de début.");
    setSaving(true);
    const label = d.label.trim();
    const { error: e } = d.yearId
      ? await supabase.from("annees_scolaires").update({ label, start_date: d.start, end_date: d.end }).eq("id", d.yearId).eq("school_id", schoolId)
      : await supabase.from("annees_scolaires").insert({ school_id: schoolId, label, start_date: d.start, end_date: d.end, is_current: isFirst });
    setSaving(false);
    if (e) return setError(e.message);
    onSaved();
    onClose();
  };
  return (
    <EduFormSheet open title={d.yearId ? "Modifier l’année scolaire" : "Nouvelle année scolaire"} primary={saving ? "Enregistrement…" : "Enregistrer"} primaryDisabled={saving || !d.label.trim()} busy={saving} onPrimary={() => void save()} onClose={onClose}>
      <div className="space-y-5">
        <EduSheetSection>
          <InputRow placeholder="Libellé (ex. 2026-2027)" value={d.label} onChange={(v) => setD({ ...d, label: v })} />
          <DateRow label="Début" value={d.start} onChange={(v) => setD({ ...d, start: v })} />
          <DateRow label="Fin" value={d.end} onChange={(v) => setD({ ...d, end: v })} />
        </EduSheetSection>
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}
