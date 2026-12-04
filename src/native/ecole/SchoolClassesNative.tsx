import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleHelp, LayoutGrid, List, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { supabase } from "@/lib/supabase";
import { CLASS_CATALOG, CLASS_CATEGORIES, normalizeClassName } from "@/lib/classCatalog";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { BannerButton, InputRow, PickerLine, classColor, gradeRank, invalidateSchool, useSchoolClasses, useSchoolYears, type SchoolClass } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner, plural } from "./ui";

/** Android « Classes » = iOS SchoolClassesView (année, catalogue à cocher, classes de l’année, classe personnalisée). */
const STEPS: CoachMarkStep[] = [
  { id: "cl.catalog", icon: <LayoutGrid />, title: "Créer les classes", message: "Choisissez l’année, cochez les classes (ou toute une catégorie), puis « Ajouter ». Une classe déjà créée apparaît en vert." },
  { id: "cl.list", icon: <List />, title: "Classes de l’année", message: "Le programme se règle ensuite dans « Programmes ». Une classe se retire avec votre mot de passe." },
  { id: "cl.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

export default function SchoolClassesNative() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const yearsQ = useSchoolYears();
  const classesQ = useSchoolClasses();
  const years = useMemo(() => yearsQ.data ?? [], [yearsQ.data]);
  const [yearId, setYearId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [custom, setCustom] = useState(false);
  const [removing, setRemoving] = useState<SchoolClass | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!yearId && years.length) setYearId((years.find((y) => y.is_current) ?? years[0])!.id);
  }, [years, yearId]);
  useEffect(() => setSelected(new Set()), [yearId]);
  const yearClasses = useMemo(() => (classesQ.data ?? []).filter((c) => c.academic_year_id === yearId), [classesQ.data, yearId]);
  const existing = (name: string) => yearClasses.find((c) => normalizeClassName(c.name) === normalizeClassName(name));
  const available = CLASS_CATALOG.filter((i) => !existing(i.name)).length;
  const ready = !yearsQ.isLoading && !classesQ.isLoading;
  const tour = useTabTour("classes-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const refresh = () => invalidateSchool(qc, "eleves", "eleves-sans-classe");
  const addSelected = async () => {
    if (!schoolId || !yearId) return;
    const rows = CLASS_CATALOG.filter((i) => selected.has(i.id) && !existing(i.name));
    if (!rows.length) return;
    setSaving(true);
    const { error: e } = await supabase.from("classes").insert(rows.map((i) => ({ school_id: schoolId, academic_year_id: yearId, name: i.name, grade_level: i.gradeLevel, capacity: null })));
    setSaving(false);
    if (e) return setError(e.message);
    setSelected(new Set());
    setError(null);
    refresh();
  };
  const sorted = yearClasses.slice().sort((a, b) => gradeRank(a.name, a.grade_level) - gradeRank(b.name, b.grade_level) || a.name.localeCompare(b.name, "fr", { numeric: true }));

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Classes" subtitle="Créez les classes de l’année — le programme se fait à l’étape suivante." onHelp={tour.start} helpCoach="cl.help">
        <BannerButton icon={<Plus />} onClick={() => setCustom(true)} disabled={!yearId}>
          Classe personnalisée
        </BannerButton>
      </SchoolBanner>
      {error ? <p className="text-[15px] text-[#d4372e]">{error}</p> : null}
      {years.length === 0 ? (
        <p className={cn("text-[15px]", MUTED)}>Créez d’abord une année scolaire.</p>
      ) : (
        <>
          <div className={cn(HOME_CARD, "px-4")}>
            <PickerLine label="Année scolaire" value={yearId} onChange={setYearId} options={years.map((y) => ({ value: y.id, label: y.label + (y.is_current ? " (courante)" : "") }))} />
          </div>
          <section className={cn(HOME_CARD, "space-y-3 p-4")} {...coachTarget("cl.catalog")}>
            <p className={cn("text-[15px] font-semibold", INK)}>
              Catalogue · {plural(available, "disponible")}
              {available < CLASS_CATALOG.length ? ` · ${CLASS_CATALOG.length - available} déjà créée(s)` : ""}
            </p>
            {CLASS_CATEGORIES.map((cat) => (
              <div key={cat} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className={cn("text-[11px] font-semibold uppercase tracking-[0.5px]", MUTED)}>{cat}</span>
                  <button
                    type="button"
                    className="min-h-8 text-[12px] font-semibold text-[#0f766e] dark:text-teal-300"
                    onClick={() => setSelected((s) => new Set([...s, ...CLASS_CATALOG.filter((i) => i.category === cat && !existing(i.name)).map((i) => i.id)]))}
                  >
                    Tout cocher
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CLASS_CATALOG.filter((i) => i.category === cat).map((i) => {
                    const done = existing(i.name);
                    const on = selected.has(i.id);
                    return (
                      <button
                        key={i.id}
                        type="button"
                        onClick={() => (done ? setRemoving(done) : setSelected((s) => (s.has(i.id) ? (s.delete(i.id), new Set(s)) : new Set(s.add(i.id)))))}
                        className={cn(
                          "inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-semibold",
                          done
                            ? "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857] dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : on
                              ? "border-[#0f766e] bg-[#0f766e] text-white"
                              : "border-[#e2e8f0] bg-white text-[#0f172a] dark:border-[var(--border)] dark:bg-transparent dark:text-slate-200",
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
            <button type="button" disabled={saving || selected.size === 0} onClick={() => void addSelected()} className="min-h-11 w-full rounded-[6px] bg-[#0f766e] text-[15px] font-semibold text-white disabled:opacity-50">
              {saving ? "Ajout…" : `Ajouter (${selected.size})`}
            </button>
          </section>
          <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("cl.list")}>
            <p className={cn("p-4 text-[15px] font-semibold", INK)}>{plural(sorted.length, "classe")} cette année</p>
            {sorted.length === 0 ? <p className={cn("px-4 pb-4 text-[15px]", MUTED)}>Aucune classe pour cette année.</p> : null}
            <ul className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
              {sorted.map((c) => (
                <li key={c.id} className="flex min-h-12 items-center gap-2.5 px-4 py-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: classColor(c.name) }} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-[15px] font-semibold", INK)}>{c.name}</span>
                    {c.grade_level && c.grade_level !== c.name ? <span className={cn("block text-[12px]", MUTED)}>{c.grade_level}</span> : null}
                  </span>
                  <button type="button" aria-label={`Retirer ${c.name}`} onClick={() => setRemoving(c)} className="flex h-10 w-10 items-center justify-center text-[#d4372e]">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {custom ? <CustomClassSheet yearId={yearId} existing={yearClasses} onClose={() => setCustom(false)} onSaved={refresh} /> : null}
      <ConfirmPasswordDialog
        open={!!removing}
        title={`Retirer « ${removing?.name ?? ""} » ?`}
        description="La classe sera retirée de l’année. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Retirer la classe"
        onCancel={() => setRemoving(null)}
        onVerified={async () => {
          const c = removing;
          setRemoving(null);
          if (!c || !schoolId) return;
          const { error: e } = await supabase.from("classes").delete().eq("id", c.id).eq("school_id", schoolId);
          if (e) setError(e.message || "Suppression impossible");
          refresh();
        }}
      />
      {tour.overlay}
    </div>
  );
}

function CustomClassSheet({ yearId, existing, onClose, onSaved }: { yearId: string; existing: SchoolClass[]; onClose: () => void; onSaved: () => void }) {
  const { schoolId } = useAuth();
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [capacity, setCapacity] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const n = name.trim();
    if (!schoolId || !n) return;
    if (existing.some((c) => normalizeClassName(c.name) === normalizeClassName(n))) return setError("Cette classe existe déjà pour cette année.");
    setSaving(true);
    const { error: e } = await supabase.from("classes").insert({ school_id: schoolId, academic_year_id: yearId, name: n, grade_level: grade.trim() || n, capacity: capacity ? Number(capacity) : null });
    setSaving(false);
    if (e) return setError(e.message || "Erreur lors de la création");
    onSaved();
    onClose();
  };
  return (
    <EduFormSheet open title="Classe personnalisée" primary={saving ? "Création…" : "Créer"} primaryDisabled={saving || !name.trim()} busy={saving} onPrimary={() => void save()} onClose={onClose}>
      <div className="space-y-5">
        <EduSheetSection>
          <InputRow placeholder="Nom de la classe (ex. 6ème D)" value={name} onChange={setName} />
          <InputRow placeholder="Niveau (facultatif, ex. 6ème)" value={grade} onChange={setGrade} />
          <InputRow placeholder="Effectif maximum (facultatif)" type="number" value={capacity} onChange={setCapacity} />
        </EduSheetSection>
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}
