import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, ChevronDown, ChevronUp, CircleHelp, Library, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { supabase } from "@/lib/supabase";
import { SUBJECT_CATALOG, SUBJECT_CATEGORIES, normalizeSubjectKey } from "@/lib/subjectCatalog";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { subjectBorder } from "@/native/eleve/kit";
import { BannerButton, InputRow, invalidateSchool } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner, plural } from "./ui";

/** Android « Matières » = iOS SchoolSubjectsView (catalogue national à cocher, matières de l’école, matière personnalisée). */
const STEPS: CoachMarkStep[] = [
  { id: "ma.catalog", icon: <Library />, title: "Catalogue national", message: "Cochez les matières enseignées dans l’école (ou toute une catégorie), puis « Ajouter au catalogue »." },
  { id: "ma.list", icon: <BookOpen />, title: "Matières de l’école", message: "Le programme et les coefficients se règlent ensuite dans chaque classe (« Programmes »). Touchez une matière pour la renommer." },
  { id: "ma.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type Subject = { id: string; name: string; code: string | null };
type Draft = { subjectId: string | null; name: string; code: string };

export default function SchoolSubjectsNative() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["matieres", schoolId, "ios"],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase.from("matieres").select("id, name, code").eq("school_id", schoolId!).order("name");
      if (error) throw error;
      return (data ?? []) as Subject[];
    },
  });
  const subjects = useMemo(() => q.data ?? [], [q.data]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showCatalog, setShowCatalog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<{ s: Subject; hint: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const added = (i: { name: string; code: string }) => subjects.some((s) => normalizeSubjectKey(s.name) === normalizeSubjectKey(i.name) || (s.code ?? "").toUpperCase() === i.code.toUpperCase());
  const available = new Set(SUBJECT_CATALOG.filter((i) => !added(i)).map((i) => i.code)).size;
  const ready = !q.isLoading;
  const tour = useTabTour("matieres-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const refresh = () => invalidateSchool(qc, "matieres", "subjects");
  const addSelected = async () => {
    if (!schoolId) return;
    const seen = new Set<string>();
    const rows = SUBJECT_CATALOG.filter((i) => selected.has(i.code) && !added(i) && !seen.has(i.code) && seen.add(i.code)).map((i) => ({ school_id: schoolId, name: i.name, code: i.code, coefficient: 1 }));
    if (!rows.length) return;
    setSaving(true);
    const { error: e } = await supabase.from("matieres").insert(rows);
    setSaving(false);
    if (e) return setError(e.message || "Ajout impossible");
    setSelected(new Set());
    setError(null);
    refresh();
  };
  const requestDelete = async (s: Subject) => {
    const c = async (t: string) => (await supabase.from(t).select("id", { count: "exact", head: true }).eq("subject_id", s.id)).count ?? 0;
    const [n, p, a] = await Promise.all([c("notes"), c("programme_classe"), c("affectations_enseignement")]);
    const parts = [n ? `${n} note(s)` : "", p ? `${p} programme(s) de classe` : "", a ? `${a} affectation(s)` : ""].filter(Boolean);
    setDeleting({ s, hint: parts.length ? `Attention : cette matière est liée à ${parts.join(", ")}. Saisissez votre mot de passe administrateur pour confirmer.` : "" });
  };

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Matières" subtitle="Catalogue de l’école — le programme se règle ensuite dans chaque classe." onHelp={tour.start} helpCoach="ma.help">
        <BannerButton icon={<Plus />} onClick={() => setEditing({ subjectId: null, name: "", code: "" })}>
          Matière personnalisée
        </BannerButton>
      </SchoolBanner>
      {error ? <p className="text-[15px] text-[#d4372e]">{error}</p> : null}
      <section className={cn(HOME_CARD, "space-y-3 p-4")} {...coachTarget("ma.catalog")}>
        <button type="button" onClick={() => setShowCatalog(!showCatalog)} className="flex w-full items-center text-left">
          <span className="flex-1">
            <span className={cn("block text-[17px] font-semibold", INK)}>Catalogue national</span>
            <span className={cn("block text-[12px]", MUTED)}>
              {plural(available, "matière")} disponible{available > 1 ? "s" : ""}
            </span>
          </span>
          {showCatalog ? <ChevronUp className={cn("h-4 w-4", MUTED)} /> : <ChevronDown className={cn("h-4 w-4", MUTED)} />}
        </button>
        {showCatalog ? (
          <>
            {SUBJECT_CATEGORIES.map((cat) => (
              <div key={cat} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className={cn("text-[11px] font-semibold uppercase tracking-[0.5px]", MUTED)}>{cat}</span>
                  <button type="button" className="min-h-8 text-[12px] font-semibold text-[#0f766e] dark:text-teal-300" onClick={() => setSelected((s) => new Set([...s, ...SUBJECT_CATALOG.filter((i) => i.category === cat && !added(i)).map((i) => i.code)]))}>
                    Tout cocher
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SUBJECT_CATALOG.filter((i) => i.category === cat).map((i) => {
                    const done = added(i);
                    const on = selected.has(i.code);
                    return (
                      <button
                        key={`${cat}-${i.code}`}
                        type="button"
                        disabled={done}
                        onClick={() => setSelected((s) => (s.has(i.code) ? (s.delete(i.code), new Set(s)) : new Set(s.add(i.code))))}
                        className={cn(
                          "inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-semibold",
                          done ? "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857] dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300" : on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#e2e8f0] bg-white text-[#0f172a] dark:border-[var(--border)] dark:bg-transparent dark:text-slate-200",
                        )}
                      >
                        {done ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                        {i.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <button type="button" disabled={saving || !selected.size} onClick={() => void addSelected()} className="min-h-11 w-full rounded-[6px] bg-[#0f766e] text-[15px] font-semibold text-white disabled:opacity-50">
              {saving ? "Ajout…" : `Ajouter au catalogue (${selected.size})`}
            </button>
          </>
        ) : null}
      </section>
      <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("ma.list")}>
        <p className={cn("p-4 text-[15px] font-semibold", INK)}>{plural(subjects.length, "matière")} dans l’école</p>
        {!subjects.length ? <p className={cn("px-4 pb-4 text-[15px]", MUTED)}>Aucune matière : ajoutez-les depuis le catalogue national.</p> : null}
        <ul className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
          {subjects.map((s) => (
            <li key={s.id} className="flex min-h-12 items-center gap-2.5 px-4 py-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: subjectBorder(s.name) }} />
              <button type="button" onClick={() => setEditing({ subjectId: s.id, name: s.name, code: s.code ?? "" })} className="min-w-0 flex-1 text-left">
                <span className={cn("block text-[15px] font-semibold", INK)}>{s.name}</span>
                {s.code ? <span className={cn("block text-[12px]", MUTED)}>{s.code}</span> : null}
              </button>
              <button type="button" aria-label={`Supprimer ${s.name}`} onClick={() => void requestDelete(s)} className="flex h-10 w-10 items-center justify-center text-[#d4372e]">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </section>
      {editing ? <SubjectFormSheet draft={editing} existing={subjects} onClose={() => setEditing(null)} onSaved={refresh} /> : null}
      <ConfirmPasswordDialog
        open={!!deleting}
        title={`Supprimer « ${deleting?.s.name ?? ""} » ?`}
        description={deleting?.hint || "Saisissez votre mot de passe administrateur pour confirmer."}
        confirmLabel="Supprimer"
        onCancel={() => setDeleting(null)}
        onVerified={async () => {
          const d = deleting;
          setDeleting(null);
          if (!d || !schoolId) return;
          const { error: e } = await supabase.from("matieres").delete().eq("id", d.s.id).eq("school_id", schoolId);
          if (e) setError(e.message);
          refresh();
        }}
      />
      {tour.overlay}
    </div>
  );
}

function SubjectFormSheet({ draft, existing, onClose, onSaved }: { draft: Draft; existing: Subject[]; onClose: () => void; onSaved: () => void }) {
  const { schoolId } = useAuth();
  const [d, setD] = useState(draft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!schoolId) return;
    const name = d.name.trim();
    const code = d.code.trim();
    if (existing.some((s) => s.id !== d.subjectId && (normalizeSubjectKey(s.name) === normalizeSubjectKey(name) || (!!code && (s.code ?? "").toUpperCase() === code.toUpperCase())))) return setError("Cette matière existe déjà dans le catalogue.");
    setSaving(true);
    const { error: e } = d.subjectId
      ? await supabase.from("matieres").update({ name, code: code || null }).eq("id", d.subjectId).eq("school_id", schoolId)
      : await supabase.from("matieres").insert({ school_id: schoolId, name, code: code || null, coefficient: 1 });
    setSaving(false);
    if (e) return setError(e.message);
    onSaved();
    onClose();
  };
  return (
    <EduFormSheet open title={d.subjectId ? "Modifier la matière" : "Matière personnalisée"} primary={saving ? "Enregistrement…" : "Enregistrer"} primaryDisabled={saving || !d.name.trim()} busy={saving} onPrimary={() => void save()} onClose={onClose}>
      <div className="space-y-5">
        <EduSheetSection>
          <InputRow placeholder="Nom de la matière" value={d.name} onChange={(v) => setD({ ...d, name: v })} />
          <InputRow placeholder="Code (facultatif, ex. SVT)" value={d.code} onChange={(v) => setD({ ...d, code: v.toUpperCase() })} />
        </EduSheetSection>
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}
