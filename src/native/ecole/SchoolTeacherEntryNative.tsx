import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleHelp, ClipboardList, PencilLine, Rows3, UserRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { sortClassesByProgression } from "@/lib/classCatalog";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { useSchoolTeachers } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner } from "./ui";

/** Android « Saisie enseignant » = iOS SchoolTeacherEntryView. Même requête que la page web (affectations par classe). */
const STEPS: CoachMarkStep[] = [
  { id: "se.teacher", icon: <UserRound />, title: "L’enseignant", message: "Choisissez le professeur qui n’a pas de connexion : les saisies sont enregistrées à son nom." },
  { id: "se.classes", icon: <Rows3 />, title: "Par classe", message: "Pour chacune de ses classes : faites l’appel ou saisissez ses évaluations et ses notes." },
  { id: "se.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type ClassCard = { id: string; name: string; gradeLevel: string | null; subjects: string[] };

export default function SchoolTeacherEntryNative() {
  const { schoolId } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [teacherId, setTeacherId] = useState(() => params.get("teacherId") ?? "");
  const teachers = useSchoolTeachers();
  const classes = useQuery({
    queryKey: ["saisie-affectations", schoolId, teacherId, "ios"],
    enabled: !!schoolId && !!teacherId,
    queryFn: async () => {
      const { data, error } = await supabase.from("affectations_enseignement").select("class_section_id, classes(id, name, grade_level), matieres(name)").eq("teacher_id", teacherId);
      if (error) throw error;
      type R = { class_section_id: string; classes: { id: string; name: string; grade_level: string | null } | null; matieres: { name: string } | null };
      const map = new Map<string, ClassCard>();
      for (const r of (data ?? []) as unknown as R[]) {
        const id = r.classes?.id ?? r.class_section_id;
        const c = map.get(id) ?? { id, name: r.classes?.name ?? "Classe", gradeLevel: r.classes?.grade_level ?? null, subjects: [] };
        const s = r.matieres?.name;
        if (s && !c.subjects.includes(s)) c.subjects.push(s);
        map.set(id, c);
      }
      const list = [...map.values()].map((c) => ({ ...c, subjects: [...c.subjects].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" })) }));
      const byId = new Map(list.map((c) => [c.id, c]));
      return sortClassesByProgression(list.map((c) => ({ id: c.id, name: c.name, grade_level: c.gradeLevel }))).map((c) => byId.get(c.id)!).filter(Boolean);
    },
  });
  const ready = !teachers.isLoading;
  const tour = useTabTour("saisie-enseignant", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const teacherName = (teachers.data ?? []).find((t) => t.id === teacherId)?.name;
  const pick = (id: string) => {
    setTeacherId(id);
    setParams(id ? { teacherId: id } : {}, { replace: true });
  };
  if (!ready) return <Loading />;
  const q = `?teacherId=${encodeURIComponent(teacherId)}`;
  const list = classes.data ?? [];
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Saisie pour un enseignant" subtitle="Quand un professeur n’a pas de connexion, l’administration peut saisir à sa place." onHelp={tour.start} helpCoach="se.help" />
      <section className={cn(HOME_CARD, "flex items-start gap-3 p-4")} {...coachTarget("se.teacher")}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e0f2fe] text-[#075985] dark:bg-sky-500/15 dark:text-sky-300">
          <PencilLine className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className={cn("text-[12px] font-semibold", MUTED)}>Enseignant</p>
          <select aria-label="Enseignant" value={teacherId} onChange={(e) => pick(e.target.value)} className={cn("min-h-10 w-full rounded-[6px] border border-[#e2e8f0] bg-transparent px-2 text-[15px] font-semibold dark:border-[var(--border)]", INK)}>
            <option value="">Choisir un enseignant…</option>
            {(teachers.data ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {teacherName ? (
            <p className={cn("text-[12px]", MUTED)}>
              Les saisies seront enregistrées au nom de <span className={cn("font-semibold", INK)}>{teacherName}</span>.
            </p>
          ) : (
            <p className={cn("text-[12px]", MUTED)}>Sélectionnez le professeur concerné, puis choisissez une action.</p>
          )}
        </div>
      </section>
      {teacherId ? (
        classes.isLoading ? (
          <Loading />
        ) : !list.length ? (
          <p className={cn("text-[15px]", MUTED)}>Aucune classe affectée à cet enseignant.</p>
        ) : (
          <div className="space-y-2.5" {...coachTarget("se.classes")}>
            <p className={cn("text-[11px] font-semibold uppercase tracking-[0.6px]", MUTED)}>Par classe</p>
            {list.map((c) => (
              <section key={c.id} className={cn(HOME_CARD, "space-y-2.5 p-4")}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[17px] font-semibold", INK)}>
                      {c.name}
                      {c.gradeLevel && c.gradeLevel !== c.name ? <span className={cn("ml-2 text-[15px] font-normal", MUTED)}>{c.gradeLevel}</span> : null}
                    </p>
                    <p className={cn("text-[12px]", MUTED)}>{c.subjects.length ? c.subjects.join(" · ") : "Aucune matière"}</p>
                  </div>
                  <span className="rounded-full bg-[#e0f2fe] px-2 py-0.5 text-[12px] font-bold text-[#075985] dark:bg-sky-500/15 dark:text-sky-300">
                    {c.subjects.length} matière{c.subjects.length > 1 ? "s" : ""}
                  </span>
                </div>
                <div className="flex gap-2">
                  <EntryButton icon={<CheckCircle2 />} label="Présences" onClick={() => navigate(`/classes/${c.id}/presences${q}`)} />
                  <EntryButton icon={<ClipboardList />} label="Évaluations & notes" onClick={() => navigate(`/classes/${c.id}/notes${q}`)} />
                </div>
              </section>
            ))}
          </div>
        )
      ) : null}
      {tour.overlay}
    </div>
  );
}

function EntryButton({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] bg-[#f1f5f9] px-2 text-[13px] font-semibold text-[#0f172a] dark:bg-[var(--surface-2)] dark:text-slate-100 [&_svg]:h-4 [&_svg]:w-4">
      {icon}
      {label}
    </button>
  );
}
