import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, CircleHelp, Layers, SlidersHorizontal, Square, SquareCheck, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchProgrammeCountsByClass } from "@/lib/programmeCounts";
import { PROGRAMME_TEMPLATES, classMatchesTemplate, matchTemplateToSchoolSubjects, type ProgrammeTemplate } from "@/lib/programmeTemplates";
import { supabase } from "@/lib/supabase";
import type { Subject } from "@/lib/types";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { invalidateSchool, useSchoolClasses, useSchoolYears, type SchoolClass } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SUBTLE, SchoolBanner } from "./ui";

/** Android « Programmes » = iOS SchoolProgrammeView (modèles → feuille Appliquer, ajuster une classe). Modèles = lib web programmeTemplates. */
const STEPS: CoachMarkStep[] = [
  { id: "pg.templates", icon: <Layers />, title: "Appliquer un modèle", message: "Choisissez un modèle (Primaire, Collège, Série…) : ses matières et coefficients sont proposés, cochez les classes puis « Appliquer »." },
  { id: "pg.adjust", icon: <SlidersHorizontal />, title: "Ajuster une classe", message: "Corrigez un coefficient, ajoutez ou retirez une matière pour une classe en particulier." },
  { id: "pg.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const coefStr = (c: number | null | undefined) => (c == null ? "1" : String(c));
const parseCoef = (s: string | undefined) => Number((s ?? "1").replace(",", "."));
type Row = { class_section_id: string; subject_id: string; coefficient: number };
const upsert = (rows: Row[]) => supabase.from("programme_classe").upsert(rows, { onConflict: "class_section_id,subject_id" });

export default function SchoolProgrammesNative() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const classesQ = useSchoolClasses();
  const yearsQ = useSchoolYears();
  const subjectsQ = useQuery({
    queryKey: ["matieres", schoolId, "programme-ios"],
    enabled: !!schoolId,
    queryFn: async () => ((await supabase.from("matieres").select("*").eq("school_id", schoolId!).order("name")).data ?? []) as Subject[],
  });
  const countsQ = useQuery({ queryKey: ["programme-counts", schoolId, "ios"], enabled: !!schoolId, queryFn: () => fetchProgrammeCountsByClass(schoolId!) });
  const yearId = (yearsQ.data ?? []).find((y) => y.is_current)?.id ?? "";
  const classes = useMemo(() => (classesQ.data ?? []).filter((c) => !yearId || c.academic_year_id === yearId), [classesQ.data, yearId]);
  const subjects = subjectsQ.data ?? [];
  const counts = countsQ.data ?? {};
  const done = classes.filter((c) => (counts[c.id] ?? 0) > 0).length;
  const [template, setTemplate] = useState<ProgrammeTemplate | null>(null);
  const [adjust, setAdjust] = useState("");
  const ready = !classesQ.isLoading && !subjectsQ.isLoading && !yearsQ.isLoading;
  const tour = useTabTour("programmes-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const refresh = () => {
    void countsQ.refetch();
    invalidateSchool(qc, "programme-counts", "programme", "school-setup");
  };
  if (!ready) return <Loading />;
  const stat = (label: string, value: number, hint: string) => (
    <div className="min-w-0 flex-1 rounded-[6px] bg-white/10 p-2.5">
      <p className="truncate text-[10px] font-semibold uppercase tracking-[0.5px] text-white/70">{label}</p>
      <p className="text-[22px] font-bold tabular-nums text-white">{value}</p>
      <p className="truncate text-[11px] text-white/80">{hint}</p>
    </div>
  );
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Programme par classe" subtitle="Appliquez un modèle à plusieurs classes, ou ajustez une classe en particulier." onHelp={tour.start} helpCoach="pg.help">
        <div className="flex gap-2">
          {stat("Avec programme", done, `sur ${classes.length} classes`)}
          {stat("À faire", classes.length - done, classes.length - done > 0 ? "classes sans programme" : "tout est prêt")}
          {stat("Matières", subjects.length, "dans l’école")}
        </div>
      </SchoolBanner>
      <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("pg.templates")}>
        <p className={cn("p-4 text-[17px] font-semibold", INK)}>Appliquer un modèle</p>
        <ul className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] dark:divide-[var(--border)] dark:border-[var(--border)]">
          {PROGRAMME_TEMPLATES.map((t) => {
            const n = classes.filter((c) => classMatchesTemplate({ name: c.name, grade_level: c.grade_level ?? "" }, t)).length;
            return (
              <li key={t.id}>
                <button type="button" onClick={() => setTemplate(t)} className="flex min-h-14 w-full items-center gap-2.5 px-4 py-2 text-left">
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-[15px] font-semibold", INK)}>{t.label}</span>
                    <span className={cn("block text-[12px]", MUTED)}>{t.description}</span>
                  </span>
                  {t.id !== "custom" && n > 0 ? <span className={cn("text-[12px]", MUTED)}>{n} classe{n > 1 ? "s" : ""}</span> : null}
                  <ChevronRight className={cn("h-4 w-4", SUBTLE)} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className={cn(HOME_CARD, "space-y-2.5 p-4")} {...coachTarget("pg.adjust")}>
        <p className={cn("text-[17px] font-semibold", INK)}>Ajuster une classe</p>
        <p className={cn("text-[12px]", MUTED)}>Corrigez un coefficient, ajoutez ou retirez une matière.</p>
        <select aria-label="Classe" value={adjust} onChange={(e) => setAdjust(e.target.value)} className="min-h-10 w-full rounded-[6px] border border-[#e2e8f0] bg-transparent px-2 text-[15px] font-semibold text-[#0f766e] dark:border-[var(--border)] dark:text-teal-300">
          <option value="">Choisir une classe…</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name + ((counts[c.id] ?? 0) > 0 ? ` — ${counts[c.id]} matière(s)` : " — À faire")}
            </option>
          ))}
        </select>
        {adjust ? <ClassProgrammeEditor key={adjust} classId={adjust} subjects={subjects} onChanged={refresh} /> : null}
      </section>
      {template ? <ApplyTemplateSheet template={template} subjects={subjects} classes={classes} counts={counts} onClose={() => setTemplate(null)} onDone={refresh} /> : null}
      {tour.overlay}
    </div>
  );
}

function Check({ on }: { on: boolean }) {
  return on ? <SquareCheck className="h-5 w-5 shrink-0 text-[#0f766e] dark:text-teal-300" /> : <Square className={cn("h-5 w-5 shrink-0", SUBTLE)} />;
}

function ApplyTemplateSheet({ template, subjects, classes, counts, onClose, onDone }: { template: ProgrammeTemplate; subjects: Subject[]; classes: SchoolClass[]; counts: Record<string, number>; onClose: () => void; onDone: () => void }) {
  const { matched, missing } = useMemo(() => matchTemplateToSchoolSubjects(subjects, template), [subjects, template]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(matched.map((m) => m.subject.id)));
  const [coefs, setCoefs] = useState<Record<string, string>>(() => Object.fromEntries(matched.map((m) => [m.subject.id, coefStr(m.coefficient)])));
  const [classIds, setClassIds] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listed = template.id === "custom" ? subjects : [...matched.map((m) => m.subject), ...subjects.filter((s) => !matched.some((m) => m.subject.id === s.id))];
  const suggested = classes.filter((c) => classMatchesTemplate({ name: c.name, grade_level: c.grade_level ?? "" }, template));
  const shown = template.id === "custom" || showAll || !suggested.length ? classes : suggested;
  const toggle = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };
  const apply = async () => {
    for (const id of picked) {
      if (!(parseCoef(coefs[id]) > 0)) return setError(`Coefficient invalide pour « ${subjects.find((s) => s.id === id)?.name ?? "une matière"} » (doit être > 0).`);
    }
    setSaving(true);
    const rows = [...classIds].flatMap((cid) => [...picked].map((sid) => ({ class_section_id: cid, subject_id: sid, coefficient: parseCoef(coefs[sid]) })));
    const { error: e } = await upsert(rows);
    setSaving(false);
    if (e) return setError(e.message);
    onDone();
    onClose();
  };
  return (
    <EduFormSheet open size="large" title={template.label} primary={saving ? "…" : `Appliquer (${picked.size} × ${classIds.size})`} primaryDisabled={saving || !picked.size || !classIds.size} busy={saving} onPrimary={() => void apply()} onClose={onClose}>
      <div className="space-y-5">
        {missing.length && template.id !== "custom" ? (
          <EduSheetSection>
            <p className="px-4 py-3 text-[13px] text-[#b45309] dark:text-amber-300">Absentes du catalogue de l’école : {missing.map((m) => m.name).join(", ")}. Ajoutez-les dans « Matières » si vous les enseignez.</p>
          </EduSheetSection>
        ) : null}
        <EduSheetSection title="Matières et coefficients">
          {listed.map((s) => (
            <div key={s.id} className="flex min-h-11 items-center gap-2 px-4">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                onClick={() => {
                  setPicked((p) => toggle(p, s.id));
                  setCoefs((c) => (c[s.id] ? c : { ...c, [s.id]: "1" }));
                }}
              >
                <Check on={picked.has(s.id)} />
                <span className={cn("truncate text-[15px]", INK)}>{s.name}</span>
              </button>
              {picked.has(s.id) ? (
                <>
                  <input inputMode="decimal" aria-label={`Coefficient ${s.name}`} value={coefs[s.id] ?? "1"} onChange={(e) => setCoefs({ ...coefs, [s.id]: e.target.value })} className="h-8 w-12 rounded-[6px] border border-[#e2e8f0] bg-transparent text-center text-[15px] tabular-nums dark:border-[var(--border)]" />
                  <span className={cn("text-[12px]", MUTED)}>coef</span>
                </>
              ) : null}
            </div>
          ))}
        </EduSheetSection>
        <section>
          <div className="flex items-center justify-between px-4 pb-1.5">
            <span className={cn("text-[13px] uppercase", MUTED)}>Classes</span>
            <button type="button" className="text-[12px] font-semibold text-[#0f766e] dark:text-teal-300" onClick={() => setClassIds(new Set(shown.map((c) => c.id)))}>
              Tout cocher
            </button>
          </div>
          <EduSheetSection>
            {shown.map((c) => (
              <button key={c.id} type="button" onClick={() => setClassIds((s) => toggle(s, c.id))} className="flex min-h-11 w-full items-center gap-2.5 px-4 text-left">
                <Check on={classIds.has(c.id)} />
                <span className={cn("flex-1 text-[15px]", INK)}>{c.name}</span>
                <span className={cn("text-[12px]", (counts[c.id] ?? 0) > 0 ? MUTED : "text-[#b45309] dark:text-amber-300")}>{(counts[c.id] ?? 0) > 0 ? `${counts[c.id]} matière(s)` : "À faire"}</span>
              </button>
            ))}
            {template.id !== "custom" && suggested.length && suggested.length < classes.length ? (
              <button type="button" onClick={() => setShowAll(!showAll)} className="min-h-11 w-full px-4 text-left text-[15px] text-[#0f766e] dark:text-teal-300">
                {showAll ? "Voir seulement les classes suggérées" : "Voir toutes les classes"}
              </button>
            ) : null}
          </EduSheetSection>
        </section>
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}

type Line = { id: string; subject_id: string; coefficient: number | null; matieres: { id: string; name: string } | null };
function ClassProgrammeEditor({ classId, subjects, onChanged }: { classId: string; subjects: Subject[]; onChanged: () => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [coefs, setCoefs] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    const { data } = await supabase.from("programme_classe").select("id, subject_id, coefficient, matieres(id, name)").eq("class_section_id", classId).order("created_at");
    const l = (data ?? []) as unknown as Line[];
    setLines(l);
    setCoefs(Object.fromEntries(l.map((x) => [x.id, coefStr(x.coefficient)])));
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);
  const saveCoef = async (l: Line) => {
    const v = parseCoef(coefs[l.id]);
    if (!(v > 0)) return setError("Coefficient invalide (doit être > 0).");
    const { error: e } = await upsert([{ class_section_id: classId, subject_id: l.subject_id, coefficient: v }]);
    setError(e?.message ?? null);
    if (!e) onChanged();
  };
  const remove = async (l: Line) => {
    const { error: e } = await supabase.from("programme_classe").delete().eq("id", l.id);
    if (e) return setError(e.message);
    await load();
    onChanged();
  };
  const add = async () => {
    const { error: e } = await upsert([{ class_section_id: classId, subject_id: adding, coefficient: 1 }]);
    if (e) return setError(e.message);
    setAdding("");
    await load();
    onChanged();
  };
  const available = subjects.filter((s) => !lines.some((l) => l.subject_id === s.id));
  return (
    <div className="space-y-2">
      {!lines.length ? <p className={cn("text-[12px]", MUTED)}>Aucune matière au programme de cette classe.</p> : null}
      {lines.map((l) => (
        <div key={l.id} className="flex items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-[15px]", INK)}>{l.matieres?.name ?? "Matière"}</span>
          <input inputMode="decimal" aria-label={`Coefficient ${l.matieres?.name ?? ""}`} value={coefs[l.id] ?? "1"} onChange={(e) => setCoefs({ ...coefs, [l.id]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && void saveCoef(l)} className="h-8 w-12 rounded-[6px] border border-[#e2e8f0] bg-transparent text-center text-[15px] tabular-nums dark:border-[var(--border)]" />
          <span className={cn("text-[12px]", MUTED)}>coef</span>
          <button type="button" aria-label="Enregistrer le coefficient" onClick={() => void saveCoef(l)} className="flex h-9 w-9 items-center justify-center text-[#0f766e] dark:text-teal-300">
            <CheckCircle2 className="h-5 w-5" />
          </button>
          <button type="button" aria-label="Retirer" onClick={() => void remove(l)} className="flex h-9 w-9 items-center justify-center text-[#d4372e]">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
      {available.length ? (
        <div className="flex items-center gap-2">
          <select aria-label="Ajouter une matière" value={adding} onChange={(e) => setAdding(e.target.value)} className={cn("min-h-10 flex-1 rounded-[6px] border border-[#e2e8f0] bg-transparent px-2 text-[15px] dark:border-[var(--border)]", INK)}>
            <option value="">Ajouter une matière…</option>
            {available.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button type="button" disabled={!adding} onClick={() => void add()} className="min-h-10 px-2 text-[15px] font-semibold text-[#0f766e] disabled:opacity-40 dark:text-teal-300">
            Ajouter
          </button>
        </div>
      ) : null}
      {error ? <p className="text-[12px] text-[#d4372e]">{error}</p> : null}
    </div>
  );
}
