import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, ChevronRight, CircleHelp, CircleUser, LayoutGrid, ListChecks, Search, SquarePen, Users, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { HOME_CARD, INK, MUTED, SUBTLE, IosBanner, frDate, subjectBorder } from "@/native/eleve/kit";
import { fetchAssignments, fold, groupAssignments, typeLabel, type ClassGroup } from "./data";
import { ClassChip, EmptyNote, ErrorText, Spinner, TONE, Tile, go } from "./ui";

/** Android « Mes élèves » = iOS TeacherStudentsView + TeacherStudentProfileView (fiche dans vos matières). */
type StudentRow = { id: string; studentId: string; classId: string; className: string; firstName: string; lastName: string };
const fullName = (s: StudentRow) => [s.firstName, s.lastName].filter(Boolean).join(" ");
const initials = (s: StudentRow) => (`${s.firstName.trim().slice(0, 1)}${s.lastName.trim().slice(0, 1)}`.toUpperCase() || "?");
export const classColor = (name: string) => subjectBorder(name);

const STEPS: CoachMarkStep[] = [
  { id: "eleves.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Le nombre d’élèves dans vos classes, vos classes, et combien sont affichés." },
  { id: "eleves.classes", icon: <LayoutGrid />, title: "Filtrer par classe", message: "Touchez une classe pour ne voir que ses élèves, ou « Toutes »." },
  { id: "eleves.search", icon: <Search />, title: "Chercher un élève", message: "Tapez un nom ou une classe." },
  { id: "eleves.list", icon: <CircleUser />, title: "Fiche de l’élève", message: "Touchez un élève pour voir sa moyenne, ses dernières notes et ses absences dans votre matière." },
  { id: "eleves.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

function useStudents() {
  const { user, schoolId } = useAuth();
  return useQuery({
    queryKey: ["enseignant", "eleves", user?.id, schoolId],
    enabled: !!user?.id,
    queryFn: async (): Promise<{ classes: ClassGroup[]; students: StudentRow[] }> => {
      const classes = groupAssignments(await fetchAssignments(user!.id, schoolId));
      if (classes.length === 0) return { classes, students: [] };
      const names = new Map(classes.map((c) => [c.classId, c.className]));
      const { data, error } = await supabase
        .from("inscriptions")
        .select("id, class_section_id, profils:profils!inscriptions_student_id_fkey(id, first_name, last_name)")
        .in("class_section_id", classes.map((c) => c.classId))
        .eq("status", "active")
        .limit(5000);
      if (error) throw error;
      type R = { id: string; class_section_id: string; profils: { id: string; first_name: string | null; last_name: string | null } | null };
      const students = ((data ?? []) as unknown as R[])
        .filter((r) => r.profils)
        .map((r) => ({
          id: r.id,
          studentId: r.profils!.id,
          classId: r.class_section_id,
          className: names.get(r.class_section_id) ?? "Classe",
          firstName: r.profils!.first_name ?? "",
          lastName: r.profils!.last_name ?? "",
        }))
        .sort((a, b) => fullName(a).localeCompare(fullName(b), "fr", { sensitivity: "base" }));
      return { classes, students };
    },
  });
}

export function TeacherStudentsIOS() {
  const [params, setParams] = useSearchParams();
  const { data, isLoading, error } = useStudents();
  const classes = data?.classes ?? [];
  const students = data?.students ?? [];
  const selectedClassId = classes.some((c) => c.classId === params.get("classe")) ? params.get("classe") : null;
  const setClass = (id: string | null) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (id) n.set("classe", id);
        else n.delete("classe");
        return n;
      },
      { replace: true },
    );
  const [search, setSearch] = useState("");
  const selected = classes.find((c) => c.classId === selectedClassId);
  const filtered = useMemo(() => {
    let list = students;
    if (selectedClassId) list = list.filter((s) => s.classId === selectedClassId);
    const q = fold(search.trim());
    if (q) list = list.filter((s) => fold(`${fullName(s)} ${s.className}`).includes(q));
    return list;
  }, [students, selectedClassId, search]);
  const tour = useTabTour("mes-eleves-enseignant", STEPS);
  useEffect(() => {
    if (!isLoading) tour.autoStartOnce();
  }, [isLoading, tour]);
  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4 pb-8">
      <IosBanner title="Mes élèves" titleSize={26} subtitle="Les élèves des classes où vous enseignez, avec leur suivi dans votre matière." onHelp={tour.start} helpCoach="eleves.help">
        <div className="flex gap-2" {...coachTarget("eleves.stats")}>
          <Tile label="Élèves" value={students.length} hint="dans vos classes" />
          <Tile label="Classes" value={classes.length} hint="où vous enseignez" />
          <Tile label={selected?.className ?? "Affichés"} value={filtered.length} hint={selected ? "dans cette classe" : search.trim() ? "résultats" : "toutes classes"} />
        </div>
      </IosBanner>
      <ErrorText text={error ? (error as Error).message : null} />
      {classes.length === 0 ? (
        <EmptyNote text="Aucune classe assignée — aucun élève à afficher." />
      ) : (
        <>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" {...coachTarget("eleves.classes")}>
            <ClassChip on={!selectedClassId} icon={<Users className="h-3.5 w-3.5" />} label="Toutes" count={students.length} countTone="plain" onClick={() => setClass(null)} />
            {classes.map((c) => (
              <ClassChip
                key={c.classId}
                on={selectedClassId === c.classId}
                dot={classColor(c.className)}
                label={c.className}
                sub={c.subjects.map((s) => s.name).join(", ")}
                count={students.filter((s) => s.classId === c.classId).length}
                countTone="plain"
                onClick={() => setClass(c.classId)}
              />
            ))}
          </div>
          <section className={cn(HOME_CARD, "overflow-hidden")}>
            <div className="flex items-center gap-2.5 p-3" {...coachTarget("eleves.search")}>
              <label className="flex min-h-11 flex-1 items-center gap-2 rounded-[6px] bg-[#f1f5f9] px-3 dark:bg-white/[0.06]">
                <Search className="h-4 w-4 text-[#94a3b8]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Chercher un élève…"
                  autoCapitalize="off"
                  autoCorrect="off"
                  className={cn("min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#94a3b8]", INK)}
                />
                {search ? (
                  <button type="button" aria-label="Effacer" className="flex h-8 w-8 items-center justify-center" onClick={() => setSearch("")}>
                    <X className="h-4 w-4 text-[#94a3b8]" />
                  </button>
                ) : null}
              </label>
              <span className={cn("shrink-0 text-[12px] font-semibold", MUTED)}>{`${filtered.length} élève${filtered.length > 1 ? "s" : ""}`}</span>
            </div>
            <div className="border-t border-[#e2e8f0] dark:border-[var(--border)]">
              {filtered.length === 0 ? (
                <p className={cn("p-6 text-center text-[15px]", MUTED)}>{search.trim() ? "Aucun élève ne correspond à la recherche." : "Aucun élève dans cette sélection."}</p>
              ) : (
                filtered.map((s, i) => (
                  <Link
                    key={s.id}
                    to={`/mes-eleves/fiche/${s.studentId}?classe=${s.classId}`}
                    className="flex min-h-11 items-center gap-3 border-t border-[#e2e8f0]/70 px-4 py-2.5 first:border-t-0 dark:border-[var(--border)]"
                    {...(i === 0 ? coachTarget("eleves.list") : {})}
                  >
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-[13px] font-bold", TONE.brand)}>{initials(s)}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[15px] font-semibold", INK)}>{fullName(s)}</span>
                      {!selectedClassId ? (
                        <span className={cn("flex items-center gap-[5px] text-[12px]", MUTED)}>
                          <span className="h-[7px] w-[7px] rounded-full" style={{ background: classColor(s.className) }} />
                          {s.className}
                        </span>
                      ) : null}
                    </span>
                    <ChevronRight className="h-4 w-4 text-[#94a3b8]" />
                  </Link>
                ))
              )}
            </div>
          </section>
        </>
      )}
      {tour.overlay}
    </div>
  );
}

// ------------------------------------------------------------------ fiche

type Note = { id: string; score: number | null; max_score: number | null; is_absent: boolean | null; period_label: string | null; created_at: string | null; evaluations: { title: string | null; type: string | null; eval_date: string | null } | null };
const fmt1 = (v: number) => (Math.round(v) === v ? String(v) : v.toFixed(1).replace(".", ","));

export function TeacherStudentProfileIOS() {
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const classId = params.get("classe") ?? "";
  const { data } = useStudents();
  const student = data?.students.find((s) => s.studentId === studentId && (!classId || s.classId === classId));
  const subjects = data?.classes.find((c) => c.classId === (student?.classId ?? classId))?.subjects ?? [];
  const ids = subjects.map((s) => s.id);
  const { data: rec, isLoading, error } = useQuery({
    queryKey: ["enseignant", "fiche", studentId, ids.join(",")],
    enabled: !!studentId && ids.length > 0,
    queryFn: async () => {
      const [n, p] = await Promise.all([
        supabase
          .from("notes")
          .select("id, score, max_score, is_absent, period_label, created_at, subject_id, evaluations(title, type, eval_date)")
          .eq("student_id", studentId!)
          .in("subject_id", ids)
          .order("created_at", { ascending: false })
          .limit(200),
        supabase.from("presences").select("status, date").eq("student_id", studentId!).in("subject_id", ids).limit(2000),
      ]);
      if (n.error) throw n.error;
      if (p.error) throw p.error;
      return { notes: (n.data ?? []) as unknown as Note[], presences: ((p.data ?? []) as { status: string | null }[]).map((r) => r.status ?? "") };
    },
  });
  if (!data) return <Spinner />;
  if (!student) return <EmptyNote text="Élève introuvable dans vos classes." />;
  const notes = rec?.notes ?? [];
  const presences = rec?.presences ?? [];
  const graded = notes.filter((n) => !n.is_absent && Number(n.max_score ?? 0) > 0);
  const average = graded.length ? graded.reduce((a, n) => a + (Number(n.score ?? 0) / Number(n.max_score ?? 1)) * 20, 0) / graded.length : null;
  const absences = presences.filter((s) => s === "absent").length;
  const lates = presences.filter((s) => s === "late").length;
  const excused = presences.filter((s) => s === "excused").length;
  const tileCls = "flex-1 rounded-[6px] bg-[#f8fafc] py-2.5 text-center dark:bg-white/[0.04]";
  const meta = (n: Note) => {
    const t = n.evaluations?.type ? typeLabel(n.evaluations.type) : null;
    const day = n.evaluations?.eval_date ?? n.created_at?.slice(0, 10);
    return [t, n.period_label, day ? frDate(day, "d MMM") : null].filter(Boolean).join(" · ");
  };

  return (
    <div className="space-y-4 pb-8">
      <section className={cn(HOME_CARD, "space-y-3.5 p-4")}>
        <div className="flex items-center gap-3">
          <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-[6px] text-[17px] font-bold", TONE.brand)}>{initials(student)}</span>
          <div className="min-w-0">
            <h1 className={cn("truncate text-[20px] font-bold", INK)}>{fullName(student)}</h1>
            <p className={cn("flex items-center gap-[5px] text-[12px]", MUTED)}>
              <span className="h-[7px] w-[7px] rounded-full" style={{ background: classColor(student.className) }} />
              {[student.className, ...subjects.map((s) => s.name)].join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <div className={tileCls}>
            <p className={cn("text-[20px] font-bold tabular-nums", average == null ? SUBTLE : average < 10 ? "text-[#e11d48]" : INK)}>{average != null ? fmt1(Math.round(average * 10) / 10) : "—"}</p>
            <p className={cn("text-[11px]", MUTED)}>moyenne /20</p>
          </div>
          <div className={tileCls}>
            <p className={cn("text-[20px] font-bold tabular-nums", absences > 0 ? "text-[#e11d48]" : INK)}>{absences}</p>
            <p className={cn("text-[11px]", MUTED)}>{`absence${absences > 1 ? "s" : ""}`}</p>
          </div>
          <div className={tileCls}>
            <p className={cn("text-[20px] font-bold tabular-nums", lates > 0 ? "text-[#d97706]" : INK)}>{lates}</p>
            <p className={cn("text-[11px]", MUTED)}>{`retard${lates > 1 ? "s" : ""}`}</p>
          </div>
        </div>
        <p className={cn("text-[12px]", MUTED)}>
          {`${presences.length} cours enregistré${presences.length > 1 ? "s" : ""}` + (excused > 0 ? ` · ${excused} absence${excused > 1 ? "s" : ""} justifiée${excused > 1 ? "s" : ""}` : "")}
        </p>
      </section>
      <ErrorText text={error ? (error as Error).message : null} />
      <section className={cn(HOME_CARD, "overflow-hidden")}>
        <p className={cn("px-4 py-3 text-[12px] font-bold tracking-[0.6px]", MUTED)}>DERNIÈRES NOTES</p>
        <div className="border-t border-[#e2e8f0] dark:border-[var(--border)]">
          {isLoading ? (
            <Spinner />
          ) : notes.length === 0 ? (
            <p className={cn("p-4 text-[15px]", MUTED)}>Aucune note pour le moment.</p>
          ) : (
            notes.slice(0, 8).map((n) => {
              const on20 = n.is_absent || Number(n.max_score ?? 0) <= 0 ? null : (Number(n.score ?? 0) / Number(n.max_score ?? 1)) * 20;
              return (
                <div key={n.id} className="flex items-center gap-3 border-t border-[#e2e8f0]/70 px-4 py-2.5 first:border-t-0 dark:border-[var(--border)]">
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate text-[15px] font-semibold", INK)}>{n.evaluations?.title ?? "Note"}</p>
                    <p className={cn("truncate text-[12px]", MUTED)}>{meta(n)}</p>
                  </div>
                  <span className={cn("text-[15px] font-bold tabular-nums", n.is_absent ? MUTED : on20 != null && on20 < 10 ? "text-[#e11d48]" : INK)}>
                    {n.is_absent ? "Absent" : `${fmt1(Number(n.score ?? 0))}/${fmt1(Number(n.max_score ?? 0))}`}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
      <div className="flex gap-2">
        <Link to={`/classes/${student.classId}/notes`} className={cn("flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[6px] text-[15px] font-semibold", TONE.brand)}>
          <SquarePen className="h-4 w-4" /> Notes
        </Link>
        <Link to={go.appel(student.classId)} className={cn("flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[6px] text-[15px] font-semibold", TONE.brand)}>
          <ListChecks className="h-4 w-4" /> Présences
        </Link>
      </div>
    </div>
  );
}
