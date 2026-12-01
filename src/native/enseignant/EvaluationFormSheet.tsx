import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { EduSwitch } from "@/native/common/PushPrefsCard";
import { T } from "@/native/common/theme";
import { todayIso } from "@/native/eleve/kit";

/** iOS EvaluationFormSheet, shared by Exercices de maison and Évaluations & notes. */
export const PERIODS = ["Trimestre 1", "Trimestre 2", "Trimestre 3"];

export type EditableEvaluation = {
  id: string;
  subjectId: string;
  period: string;
  type: string;
  title: string;
  description: string | null;
  maxScore: number;
  date: string | null;
};

const input = cn("min-h-[26px] w-full bg-transparent text-[17px] outline-none placeholder:text-[#94a3b8]", T.ink);
const row = "flex min-h-[44px] items-center justify-between gap-3";

export function EvaluationFormSheet({
  open,
  onClose,
  classId,
  className,
  subjects,
  defaultPeriod,
  defaultType = "devoir",
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  classId: string;
  className: string;
  subjects: { id: string; name: string }[];
  defaultPeriod: string;
  defaultType?: string;
  editing?: EditableEvaluation | null;
  onSaved: (createdId: string | null, type: string) => void;
}) {
  const { user } = useAuth();
  const [type, setType] = useState(defaultType);
  const [subjectId, setSubjectId] = useState("");
  const [period, setPeriod] = useState(defaultPeriod);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [hasDate, setHasDate] = useState(false);
  const [due, setDue] = useState(todayIso());
  const [graded, setGraded] = useState(false);
  const [maxScore, setMaxScore] = useState("20");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setType(editing?.type ?? defaultType);
    setSubjectId(editing?.subjectId ?? subjects[0]?.id ?? "");
    setPeriod(editing?.period ?? defaultPeriod);
    setTitle(editing?.title ?? "");
    setDetails(editing?.description ?? "");
    setHasDate(!!editing?.date);
    setDue(editing?.date ?? todayIso());
    setGraded(false);
    setMaxScore(editing ? String(editing.maxScore).replace(".", ",") : "20");
    setError(null);
  }, [open, editing, defaultType, defaultPeriod, subjects]);

  const plainHomework = !editing && type === "devoir" && !graded;

  const save = async () => {
    if (!user?.id) return;
    if (!subjectId) return setError("Choisissez une matière");
    const t = title.trim();
    if (!t) return setError("Donnez un titre");
    const d = details.trim();
    const date = hasDate ? due : null;
    setSaving(true);
    setError(null);
    try {
      if (plainHomework) {
        const { error: e } = await supabase.from("cahier_entrees").insert({
          class_section_id: classId,
          subject_id: subjectId,
          entry_date: todayIso(),
          content: "",
          homework: [t, d].filter(Boolean).join("\n"),
          homework_due: date,
        });
        if (e) throw e;
        onSaved(null, type);
      } else {
        const max = Number(maxScore.replace(",", "."));
        if (!(max > 0)) {
          setSaving(false);
          return setError("Note maximale invalide");
        }
        const payload = {
          class_section_id: classId,
          subject_id: subjectId,
          teacher_id: user.id,
          period_label: period,
          type,
          title: t,
          description: d || null,
          max_score: max,
          eval_date: date,
          start_time: null,
          end_time: null,
        };
        if (editing) {
          const { error: e } = await supabase.from("evaluations").update(payload).eq("id", editing.id);
          if (e) throw e;
          onSaved(null, type);
        } else {
          const { data, error: e } = await supabase.from("evaluations").insert(payload).select("id").single();
          if (e) throw e;
          onSaved((data as { id: string } | null)?.id ?? null, type);
        }
      }
      toast.success("Enregistré");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : (e as { message?: string })?.message ?? "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  const typeButton = (value: string, label: string, hint: string) => {
    const on = type === value;
    return (
      <button
        type="button"
        onClick={() => setType(value)}
        aria-pressed={on}
        className={cn(
          "min-h-[44px] flex-1 rounded-[6px] p-2.5 text-left",
          on ? "border-[1.5px] border-[#0f766e] bg-[#f0fdfa] dark:bg-teal-500/10" : "border border-[#e2e8f0] bg-white dark:border-[var(--border)] dark:bg-transparent",
        )}
      >
        <span className={cn("block text-[15px] font-bold", T.ink)}>{label}</span>
        <span className={cn("block text-[12px]", T.muted)}>{hint}</span>
      </button>
    );
  };

  return (
    <EduFormSheet
      open={open}
      onClose={onClose}
      title={editing ? "Modifier l’évaluation" : type === "devoir" ? "Nouvel exercice" : "Nouvelle évaluation"}
      primary={saving ? "Enregistrement…" : "Enregistrer"}
      primaryDisabled={saving}
      busy={saving}
      onPrimary={() => void save()}
      size="large"
    >
      <EduSheetSection>
        <p className="text-[17px]">
          <span className={T.muted}>Classe </span>
          <b className={T.ink}>{className}</b>
        </p>
        {!editing ? (
          <div className="flex gap-2">
            {typeButton("interrogation", "Interrogation", "Contrôle rapide en classe")}
            {typeButton("devoir", "Exercice de maison", "Travail à faire à la maison")}
          </div>
        ) : null}
      </EduSheetSection>
      {!editing && type === "devoir" ? (
        <EduSheetSection>
          <div className={row}>
            <div>
              <p className={cn("text-[17px]", T.ink)}>Noté</p>
              <p className={cn("text-[12px]", T.muted)}>{graded ? "Une note sera saisie pour chaque élève." : "Non noté : les élèves voient seulement le travail et la date."}</p>
            </div>
            <EduSwitch checked={graded} onChange={setGraded} label="Noté" />
          </div>
        </EduSheetSection>
      ) : null}
      <EduSheetSection>
        {subjects.length > 1 ? (
          <label className={row}>
            <span className={cn("text-[17px]", T.ink)}>Matière</span>
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="min-h-[36px] bg-transparent text-right text-[17px] text-[#0f766e] outline-none dark:text-teal-300">
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {!plainHomework ? (
          <label className={row}>
            <span className={cn("text-[17px]", T.ink)}>Trimestre</span>
            <select value={period} onChange={(e) => setPeriod(e.target.value)} className="min-h-[36px] bg-transparent text-right text-[17px] text-[#0f766e] outline-none dark:text-teal-300">
              {PERIODS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={type === "interrogation" ? "Titre (ex. Interrogation chapitre 3)" : "Titre (ex. Exercices page 42)"}
          className={input}
        />
        <div className={row}>
          <span className={cn("text-[17px]", T.ink)}>{type === "devoir" ? "Pour quand ?" : "Date"}</span>
          <EduSwitch checked={hasDate} onChange={setHasDate} label={type === "devoir" ? "Pour quand ?" : "Date"} />
        </div>
        {hasDate ? (
          <label className={row}>
            <span className={cn("text-[17px]", T.ink)}>Date</span>
            <input
              type="date"
              value={due}
              min={plainHomework ? todayIso() : undefined}
              onChange={(e) => setDue(e.target.value)}
              className="min-h-[36px] rounded-[6px] bg-[#f1f5f9] px-2 text-[17px] text-[#0f766e] outline-none dark:bg-white/10 dark:text-teal-300"
            />
          </label>
        ) : null}
        {!plainHomework ? (
          <label className={row}>
            <span className={cn("text-[17px]", T.ink)}>Note maximale</span>
            <input value={maxScore} onChange={(e) => setMaxScore(e.target.value)} inputMode="decimal" placeholder="20" className={cn(input, "w-[70px] text-right")} />
          </label>
        ) : null}
      </EduSheetSection>
      <EduSheetSection title="Description (facultatif)">
        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={3}
          placeholder="Ex. Exercices 1 à 4, à présenter en classe…"
          className={cn(input, "resize-none")}
        />
      </EduSheetSection>
      {error ? (
        <EduSheetSection>
          <p className="text-[15px] text-[#d4372e]">{error}</p>
        </EduSheetSection>
      ) : null}
    </EduFormSheet>
  );
}
