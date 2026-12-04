import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, ChevronRight, ChevronsUpDown, CircleHelp, DoorOpen, FileDown, LayoutList, List, Plus, Trash2, User, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { supabase } from "@/lib/supabase";
import { generateEmploiDuTempsPdf } from "@/lib/pdfEmploiDuTemps";
import { cn, personName } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { subjectBorder } from "@/native/eleve/kit";
import { InputRow, SelectRow, invalidateSchool, timeOpts, useSchoolAssignments, useSchoolClasses, useSchoolSubjects, useSchoolTeachers, type Assignment, type SchoolClass } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SUBTLE, SchoolBanner, plural } from "./ui";

/** Android « Emplois du temps » = iOS SchoolTimetableView (vue classe / enseignant / salle, jours, conflits, heures par matière). */
const STEPS: CoachMarkStep[] = [
  { id: "edtadm.mode", icon: <LayoutList />, title: "Classe, enseignant ou salle", message: "Voyez la semaine d’une classe, d’un enseignant ou d’une salle, puis choisissez laquelle juste en dessous." },
  { id: "edtadm.days", icon: <CalendarDays />, title: "Choisir un jour", message: "Le chiffre indique le nombre de cours ; un point rouge signale un conflit ce jour-là." },
  { id: "edtadm.list", icon: <List />, title: "Les cours", message: "Touchez un cours pour le modifier ou le retirer. Les étiquettes rouges signalent un conflit : prof, salle ou classe déjà occupés." },
  { id: "edtadm.add", icon: <Plus />, title: "Ajouter un cours", message: "Choisissez la classe, la matière, l’enseignant affecté, le jour et l’horaire. Les conflits s’affichent avant d’enregistrer." },
  { id: "edtadm.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const DAYS: [number, string, string][] = [[1, "Lun", "Lundi"], [2, "Mar", "Mardi"], [3, "Mer", "Mercredi"], [4, "Jeu", "Jeudi"], [5, "Ven", "Vendredi"], [6, "Sam", "Samedi"]];
type Mode = "classe" | "enseignant" | "salle";
type Person = { id: string; name: string };
type Slot = { id: string; day_of_week: number; start_time: string; end_time: string; room: string | null; class_section_id: string; subject_id: string | null; teacher_id: string | null; classes: { name: string } | null; matieres: { name: string } | null; profils: { first_name: string | null; last_name: string | null } | null };
type Draft = { slotId: string | null; classId: string; subjectId: string; teacherId: string; day: number; start: string; end: string; room: string };
type Kind = "classe" | "teacher" | "room";
type Conflict = { id: string; kind: Kind; message: string; slotId: string; otherSlotId: string; day: number; start: string };

const mins = (t: string) => {
  const [h, m] = t.slice(0, 5).split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const clockFr = (v: number | string) => {
  const m = typeof v === "number" ? v : mins(v);
  return m % 60 === 0 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
};
const hours = (m: number) => (m % 60 === 0 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);
const dayName = (d: number) => DAYS.find((x) => x[0] === d)?.[2] ?? "Jour";
const todayDow = () => {
  const d = new Date().getDay();
  return d >= 1 && d <= 6 ? d : null;
};
const teacherName = (s: Slot) => (s.profils ? personName(s.profils.first_name, s.profils.last_name) || null : null);

/** Shared model (iOS SchoolTimetableView.Model): conflicts, options for the editor, free slots. */
class Model {
  constructor(
    readonly classes: SchoolClass[],
    readonly subjects: { id: string; name: string }[],
    readonly teachers: Person[],
    readonly assignments: Assignment[],
    readonly slots: Slot[],
    readonly classNames: Record<string, string>,
  ) {}
  describe(s: Slot) {
    return [s.matieres?.name ?? "Matière", teacherName(s) ?? "sans enseignant", s.room ? `salle ${s.room}` : null].filter(Boolean).join(" · ");
  }
  conflicts(d: Draft, excluding: string | null) {
    const s = mins(d.start);
    const e = mins(d.end);
    if (e <= s) return [];
    const roomKey = d.room.trim().toLowerCase();
    const out: { kind: Kind; message: string; otherSlotId: string }[] = [];
    for (const slot of this.slots) {
      if (slot.id === excluding || slot.day_of_week !== d.day) continue;
      if (!(s < mins(slot.end_time) && mins(slot.start_time) < e)) continue;
      const when = `${clockFr(slot.start_time)}–${clockFr(slot.end_time)}`;
      const other = this.classNames[slot.class_section_id] ?? "une autre classe";
      const detail = ` : ${this.describe(slot)}`;
      if (slot.class_section_id === d.classId) out.push({ kind: "classe", message: `Cette classe a déjà un cours à ${when}${detail}.`, otherSlotId: slot.id });
      if (d.teacherId && slot.teacher_id === d.teacherId) {
        const who = this.teachers.find((t) => t.id === d.teacherId)?.name ?? "Cet enseignant";
        out.push({ kind: "teacher", message: `${who} est déjà en cours (${other}) à ${when}${detail}.`, otherSlotId: slot.id });
      }
      if (roomKey && slot.room?.trim().toLowerCase() === roomKey && slot.class_section_id !== d.classId)
        out.push({ kind: "room", message: `La salle « ${d.room.trim()} » est déjà prise (${other}) à ${when}${detail}.`, otherSlotId: slot.id });
    }
    return out;
  }
  subjectsFor(classId: string, keep: string) {
    const ids = new Set(this.assignments.filter((a) => a.class_section_id === classId).map((a) => a.subject_id));
    if (keep) ids.add(keep);
    return this.subjects.filter((s) => ids.has(s.id)).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }
  teachersFor(classId: string, subject: string, keep: string) {
    const ids = new Set(this.assignments.filter((a) => a.class_section_id === classId && a.subject_id === subject).map((a) => a.teacher_id));
    if (keep) ids.add(keep);
    return this.teachers.filter((t) => ids.has(t.id));
  }
  freeSlotsText(d: Draft) {
    const t = d.teacherId ? this.teachers.find((x) => x.id === d.teacherId) : null;
    if (!t) return null;
    const busy = this.slots
      .filter((s) => s.teacher_id === d.teacherId && s.day_of_week === d.day && s.id !== d.slotId)
      .map((s) => [mins(s.start_time), mins(s.end_time)] as const)
      .sort((a, b) => a[0] - b[0]);
    const free: [number, number][] = [];
    let cursor = 7 * 60;
    for (const [s, e] of busy) {
      if (Math.min(s, 17 * 60) - cursor >= 30) free.push([cursor, Math.min(s, 17 * 60)]);
      cursor = Math.max(cursor, e);
    }
    if (17 * 60 - cursor >= 30) free.push([cursor, 17 * 60]);
    if (!free.length) return `Aucun créneau libre pour ${t.name} ce jour (07:00–17:00).`;
    return `Créneaux libres pour ${t.name} ce jour : ${free.map(([a, b]) => `${clockFr(a)}–${clockFr(b)}`).join(", ")}`;
  }
}
const draftOf = (s: Slot): Draft => ({ slotId: s.id, classId: s.class_section_id, subjectId: s.subject_id ?? "", teacherId: s.teacher_id ?? "", day: s.day_of_week, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5), room: s.room ?? "" });

export default function SchoolTimetableNative() {
  const { schoolId, schools } = useAuth();
  const qc = useQueryClient();
  const classesQ = useSchoolClasses();
  const subjectsQ = useSchoolSubjects();
  const teachersQ = useSchoolTeachers();
  const assignQ = useSchoolAssignments();
  const slotsQ = useQuery({
    queryKey: ["edt", schoolId, "ios"],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("creneaux_edt")
        .select("id, day_of_week, start_time, end_time, room, class_section_id, subject_id, teacher_id, classes!inner(name, school_id), matieres(name), profils(first_name, last_name)")
        .eq("classes.school_id", schoolId!)
        .order("day_of_week")
        .order("start_time");
      if (error) throw error;
      return (data ?? []) as unknown as Slot[];
    },
  });
  const classes = useMemo(() => classesQ.data ?? [], [classesQ.data]);
  const teachers = useMemo(() => teachersQ.data ?? [], [teachersQ.data]);
  const slots = useMemo(() => slotsQ.data ?? [], [slotsQ.data]);
  const assignments = useMemo(() => assignQ.data ?? [], [assignQ.data]);
  const [mode, setMode] = useState<Mode>("classe");
  const [classId, setClassId] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [room, setRoom] = useState("");
  const [day, setDay] = useState(() => todayDow() ?? 1);
  const [editing, setEditing] = useState<Draft | null>(null);
  const conflictsRef = useRef<HTMLDivElement>(null);
  const classNames = useMemo(() => {
    const m: Record<string, string> = Object.fromEntries(classes.map((c) => [c.id, c.name]));
    for (const s of slots) if (s.classes?.name) m[s.class_section_id] = s.classes.name;
    return m;
  }, [classes, slots]);
  const rooms = useMemo(() => [...new Set(slots.map((s) => s.room?.trim() ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true })), [slots]);
  const model = useMemo(() => new Model(classes, subjectsQ.data ?? [], teachers, assignments, slots, classNames), [classes, subjectsQ.data, teachers, assignments, slots, classNames]);
  useEffect(() => {
    if (classes.length && (!classId || !classes.some((c) => c.id === classId))) setClassId(classes[0]!.id);
  }, [classes, classId]);
  const filterTeachers = useMemo(() => {
    if (!classId) return teachers;
    const ids = new Set([...assignments.filter((a) => a.class_section_id === classId).map((a) => a.teacher_id), ...slots.filter((s) => s.class_section_id === classId).flatMap((s) => (s.teacher_id ? [s.teacher_id] : []))]);
    return teachers.filter((t) => ids.has(t.id));
  }, [classId, teachers, assignments, slots]);
  const filtered = useMemo(() => {
    if (mode === "enseignant") return teacherId ? slots.filter((s) => s.teacher_id === teacherId) : [];
    if (mode === "salle") return room ? slots.filter((s) => (s.room?.trim() ?? "") === room) : [];
    return classId ? slots.filter((s) => s.class_section_id === classId && (!teacherFilter || s.teacher_id === teacherFilter)) : [];
  }, [mode, teacherId, room, classId, teacherFilter, slots]);
  const planned = filtered.reduce((n, s) => n + Math.max(0, mins(s.end_time) - mins(s.start_time)), 0);
  const conflicts = useMemo(() => {
    const seen = new Set<string>();
    const out: Conflict[] = [];
    for (const s of filtered)
      for (const c of model.conflicts(draftOf(s), s.id)) {
        const key = `${c.kind}|${[s.id, c.otherSlotId].sort().join(":")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ id: key, kind: c.kind, message: c.message, slotId: s.id, otherSlotId: c.otherSlotId, day: s.day_of_week, start: s.start_time });
      }
    return out.sort((a, b) => a.day - b.day || mins(a.start) - mins(b.start));
  }, [filtered, model]);
  const badges = (id: string) => {
    const kinds = new Set(conflicts.filter((c) => c.slotId === id || c.otherSlotId === id).map((c) => c.kind));
    return (["teacher", "room", "classe"] as Kind[]).filter((k) => kinds.has(k));
  };
  const switchMode = (m: Mode) => {
    setMode(m);
    if (m === "classe") setTeacherFilter("");
    if (m === "enseignant" && (!teacherId || !teachers.some((t) => t.id === teacherId))) setTeacherId(teachers[0]?.id ?? "");
    if (m === "salle" && (!room || !rooms.includes(room))) setRoom(rooms[0] ?? "");
  };
  const openCreate = (d?: number, startMin = 8 * 60) => {
    const start = Math.min(23 * 60, Math.max(6 * 60, Math.floor(startMin / 15) * 15));
    setEditing({ slotId: null, classId: mode === "classe" ? classId : "", subjectId: "", teacherId: mode === "enseignant" ? teacherId : "", day: d ?? todayDow() ?? 1, start: clock(start), end: clock(Math.min(start + 60, 23 * 60 + 45)), room: mode === "salle" ? room : "" });
  };
  const nextStart = (d: number) => {
    const last = Math.max(0, ...filtered.filter((s) => s.day_of_week === d).map((s) => mins(s.end_time)));
    return last <= 0 ? 8 * 60 : Math.min(Math.ceil(last / 15) * 15, 23 * 60);
  };
  const viewLabel = mode === "classe" ? classNames[classId] ?? "—" : mode === "enseignant" ? teachers.find((t) => t.id === teacherId)?.name ?? "Enseignant" : room ? `Salle ${room}` : "Salle";
  const exportPdf = () => {
    if (!filtered.length) return;
    try {
      const t = mode === "classe" && teacherFilter ? teachers.find((x) => x.id === teacherFilter) : null;
      const doc = generateEmploiDuTempsPdf({
        schoolName: schools.find((s) => s.id === schoolId)?.name ?? schools[0]?.name ?? "École",
        className: viewLabel,
        extraLine: t ? `Enseignant : ${t.name}` : null,
        slots: filtered.map((s) => ({ day_of_week: s.day_of_week, start_time: s.start_time, end_time: s.end_time, subjectName: s.matieres?.name ?? "Matière", teacherName: mode === "enseignant" ? classNames[s.class_section_id] ?? null : teacherName(s), room: s.room })),
      });
      const safe = viewLabel.replace(/\s+/g, "-").replace(/[^\w\-àâäéèêëïîôùûüç]/gi, "");
      doc.save(`emploi-du-temps-${safe || "vue"}.pdf`);
      toast.success("Emploi du temps téléchargé");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Téléchargement impossible");
    }
  };
  const ready = !classesQ.isLoading && !slotsQ.isLoading && !teachersQ.isLoading;
  const tour = useTabTour("emplois-du-temps-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const reload = () => {
    void qc.invalidateQueries({ queryKey: ["edt"] });
    invalidateSchool(qc, "emploi-du-temps", "creneaux");
  };
  const items = filtered.filter((s) => s.day_of_week === day).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const byMatiere = Object.entries(filtered.reduce<Record<string, number>>((m, s) => ((m[s.matieres?.name ?? "Matière"] = (m[s.matieres?.name ?? "Matière"] ?? 0) + Math.max(0, mins(s.end_time) - mins(s.start_time))), m), {})).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const peak = Math.max(byMatiere[0]?.[1] ?? 1, 1);
  const err = slotsQ.error ?? classesQ.error;

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Emplois du temps" subtitle="Lundi à samedi · touchez un cours pour le modifier." onHelp={tour.start} helpCoach="edtadm.help">
        <div className="flex gap-2">
          <button type="button" disabled={!filtered.length} onClick={exportPdf} className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] border border-white/40 bg-white/15 px-3 text-[15px] font-semibold text-white disabled:opacity-50">
            <FileDown className="h-4 w-4" /> PDF
          </button>
          <button
            type="button"
            disabled={!classes.length}
            onClick={() => openCreate()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] px-4 text-[15px] font-semibold disabled:opacity-50"
            style={{ background: "#ffffff", color: "#0f766e" }}
            {...coachTarget("edtadm.add")}
          >
            <Plus className="h-4 w-4" /> Ajouter un créneau
          </button>
        </div>
      </SchoolBanner>
      {err ? <p className="text-[15px] text-[#d4372e]">{(err as Error).message}</p> : null}
      {classes.length === 0 ? (
        <Empty text="Créez d’abord des classes pour planifier l’emploi du temps." />
      ) : (
        <>
          <section className={cn(HOME_CARD, "space-y-2.5 p-3")} {...coachTarget("edtadm.mode")}>
            <div className="flex gap-0.5 rounded-[9px] bg-[#f1f5f9] p-0.5 dark:bg-white/[0.06]">
              {(["classe", "enseignant", "salle"] as Mode[]).map((m) => (
                <button key={m} type="button" onClick={() => switchMode(m)} className={cn("min-h-9 flex-1 rounded-[7px] text-[15px] font-semibold", mode === m ? "bg-white text-[#0f766e] shadow-sm dark:bg-white/15 dark:text-teal-200" : MUTED)}>
                  {m === "classe" ? "Classe" : m === "enseignant" ? "Enseignant" : "Salle"}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              {mode === "classe" ? (
                <>
                  <MenuPick icon={<Users />} value={classId} onChange={(v) => (setClassId(v), setTeacherFilter(""))} options={classes.map((c) => ({ value: c.id, label: c.name }))} label={classNames[classId] ?? "Classe"} />
                  <MenuPick icon={<User />} value={teacherFilter} onChange={setTeacherFilter} options={[{ value: "", label: "Tous les enseignants" }, ...filterTeachers.map((t) => ({ value: t.id, label: t.name }))]} label={teachers.find((t) => t.id === teacherFilter)?.name ?? "Tous les enseignants"} />
                </>
              ) : mode === "enseignant" ? (
                <MenuPick icon={<User />} value={teacherId} onChange={setTeacherId} options={teachers.map((t) => ({ value: t.id, label: t.name }))} label={teachers.find((t) => t.id === teacherId)?.name ?? "Enseignant"} />
              ) : (
                <MenuPick icon={<DoorOpen />} value={room} onChange={setRoom} options={rooms.map((r) => ({ value: r, label: r }))} label={room ? `Salle ${room}` : "Salle"} />
              )}
            </div>
          </section>
          <div className="flex items-center gap-2">
            {conflicts.length ? (
              <button type="button" onClick={() => conflictsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[#fff1f2] px-2.5 text-[12px] font-semibold text-[#be123c] dark:bg-rose-500/15 dark:text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5" /> {plural(conflicts.length, "conflit")}
              </button>
            ) : null}
            <span className={cn("text-[12px]", MUTED)}>{hours(planned)} planifiées</span>
          </div>
          {mode === "salle" && !rooms.length ? (
            <Empty text="Aucune salle renseignée sur les créneaux." />
          ) : mode === "enseignant" && !teachers.length ? (
            <Empty text="Aucun enseignant actif dans l’école." />
          ) : (
            <>
              <div className="grid grid-cols-6 gap-1.5" {...coachTarget("edtadm.days")}>
                {DAYS.map(([d, short]) => {
                  const on = day === d;
                  const n = filtered.filter((s) => s.day_of_week === d).length;
                  const clash = conflicts.some((c) => c.day === d);
                  return (
                    <button key={d} type="button" onClick={() => setDay(d)} className={cn("relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-[8px]", on ? "bg-[#0f766e] text-white" : cn(HOME_CARD, INK))}>
                      <span className="text-[12px] font-semibold">{short}</span>
                      <span className="text-[15px] font-bold tabular-nums">{n}</span>
                      {clash ? <span className="absolute right-1 top-1 h-[7px] w-[7px] rounded-full bg-[#be123c]" /> : null}
                    </button>
                  );
                })}
              </div>
              <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("edtadm.list")}>
                <p className={cn("p-4 text-[17px] font-semibold", INK)}>{dayName(day)}</p>
                {!items.length ? <p className={cn("px-4 pb-4 text-[15px]", MUTED)}>Aucun cours ce jour sur cette vue.</p> : null}
                <ul>
                  {items.map((s, i) => {
                    const sub = [mode === "enseignant" ? null : teacherName(s), mode === "classe" ? null : classNames[s.class_section_id], s.room ? `Salle ${s.room}` : null].filter(Boolean).join(" · ");
                    const b = badges(s.id);
                    return (
                      <li key={s.id} className={cn(i > 0 && "ml-4 border-t border-[#e2e8f0] dark:border-[var(--border)]")}>
                        <button type="button" onClick={() => setEditing(draftOf(s))} className={cn("flex w-full items-start gap-3 py-2.5 pr-4 text-left", i === 0 ? "pl-4" : "")}>
                          <span className="flex w-11 shrink-0 flex-col items-center">
                            <span className={cn("text-[15px] font-bold tabular-nums", INK)}>{clockFr(s.start_time)}</span>
                            <span className={cn("text-[12px] tabular-nums", MUTED)}>{clockFr(s.end_time)}</span>
                          </span>
                          <span className="h-10 w-1 shrink-0 rounded-[2px]" style={{ background: subjectBorder(s.matieres?.name) }} />
                          <span className="min-w-0 flex-1 space-y-0.5">
                            <span className={cn("block text-[15px] font-semibold", INK)}>{s.matieres?.name ?? "Matière"}</span>
                            <span className={cn("line-clamp-2 block text-[12px]", MUTED)}>{sub}</span>
                            {b.length ? (
                              <span className="flex gap-1">
                                {b.map((k) => (
                                  <span key={k} className="rounded-[4px] bg-[#fff1f2] px-1.5 py-0.5 text-[10px] font-bold text-[#be123c] dark:bg-rose-500/15 dark:text-rose-300">
                                    {k === "teacher" ? "Prof" : k === "room" ? "Salle" : "Classe"}
                                  </span>
                                ))}
                              </span>
                            ) : null}
                          </span>
                          <ChevronRight className={cn("mt-2.5 h-4 w-4 shrink-0", SUBTLE)} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <button type="button" onClick={() => openCreate(day, nextStart(day))} className="flex min-h-11 w-full items-center gap-1.5 border-t border-[#e2e8f0] px-4 text-[15px] font-semibold text-[#0f766e] dark:border-[var(--border)] dark:text-teal-300">
                  <Plus className="h-4 w-4" /> Ajouter un cours {dayName(day).toLowerCase()}
                </button>
              </section>
              {conflicts.length ? (
                <section ref={conflictsRef} className="overflow-hidden rounded-[14px] border border-[#fecdd3] bg-[#fff1f2] dark:border-rose-500/30 dark:bg-rose-500/10">
                  <p className="flex items-center gap-1.5 p-4 text-[15px] font-semibold text-[#be123c] dark:text-rose-300">
                    <AlertTriangle className="h-4 w-4" /> {plural(conflicts.length, "conflit")}
                  </p>
                  {conflicts.map((c) => (
                    <button key={c.id} type="button" onClick={() => { const s = slots.find((x) => x.id === c.slotId); if (s) setEditing(draftOf(s)); }} className="flex w-full items-start gap-2.5 border-t border-[#fecdd3] px-4 py-2.5 text-left dark:border-rose-500/20">
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className="block text-[12px] font-semibold text-[#be123c] dark:text-rose-300">
                          {dayName(c.day)} · {clockFr(c.start)}
                        </span>
                        <span className={cn("block text-[12px]", INK)}>{c.message}</span>
                      </span>
                      <span className="text-[12px] font-semibold text-[#0f766e] dark:text-teal-300">Ouvrir</span>
                    </button>
                  ))}
                </section>
              ) : null}
              <section className={cn(HOME_CARD, "space-y-2.5 p-4")}>
                <div className="flex items-center justify-between">
                  <p className={cn("text-[15px] font-semibold", INK)}>Heures par matière</p>
                  <span className={cn("text-[12px]", MUTED)}>{hours(planned)} planifiées</span>
                </div>
                {!byMatiere.length ? <p className={cn("text-[15px]", MUTED)}>Aucune heure planifiée.</p> : null}
                {byMatiere.map(([name, m]) => (
                  <div key={name} className="flex items-center gap-2">
                    <span className={cn("w-[110px] shrink-0 truncate text-[12px] font-medium", INK)}>{name}</span>
                    <span className="relative h-2 flex-1 rounded-full bg-[#f1f5f9] dark:bg-white/[0.08]">
                      <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(4, (m / peak) * 100)}%`, background: subjectBorder(name) }} />
                    </span>
                    <span className={cn("w-[52px] shrink-0 text-right text-[12px] tabular-nums", MUTED)}>{hours(m)}</span>
                  </div>
                ))}
              </section>
            </>
          )}
        </>
      )}
      {editing ? <SlotEditorSheet initial={editing} model={model} onClose={() => setEditing(null)} onSaved={reload} /> : null}
      {tour.overlay}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className={cn(HOME_CARD, "p-4 text-[15px]", MUTED)}>{text}</p>;
}

/** iOS Menu button (icon, title, ⇅) backed by a native select. */
function MenuPick({ icon, label, value, onChange, options }: { icon: React.ReactNode; label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="relative flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-[8px] bg-[#f1f5f9] px-3 text-[#0f766e] dark:bg-white/[0.08] dark:text-teal-300 [&>svg:first-child]:h-3.5 [&>svg:first-child]:w-3.5">
      {icon}
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{label}</span>
      <ChevronsUpDown className="h-3 w-3 shrink-0" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 opacity-0">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function SlotEditorSheet({ initial, model, onClose, onSaved }: { initial: Draft; model: Model; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const subjects = model.subjectsFor(d.classId, d.subjectId);
  const teachers = model.teachersFor(d.classId, d.subjectId, d.teacherId);
  const live = d.classId ? model.conflicts(d, d.slotId) : [];
  const badRange = mins(d.end) <= mins(d.start);
  const free = model.freeSlotsText(d);
  const save = async () => {
    if (!d.classId || !d.subjectId || !d.teacherId) return setError("Choisissez classe, matière et enseignant");
    if (badRange) return setError("L’heure de fin doit être après l’heure de début.");
    if (live[0]) return setError(live[0].message);
    setSaving(true);
    const p = { class_section_id: d.classId, subject_id: d.subjectId, teacher_id: d.teacherId, day_of_week: d.day, start_time: d.start, end_time: d.end, room: d.room.trim() || null };
    const { error: e } = d.slotId ? await supabase.from("creneaux_edt").update(p).eq("id", d.slotId) : await supabase.from("creneaux_edt").insert(p);
    setSaving(false);
    if (e) return setError(e.message);
    onSaved();
    onClose();
  };
  return (
    <EduFormSheet open title={d.slotId ? "Modifier le créneau" : "Nouveau créneau"} primary={saving ? "Enregistrement…" : "Enregistrer"} primaryDisabled={saving || !d.classId || !d.subjectId || !d.teacherId} busy={saving} onPrimary={() => void save()} onClose={onClose} size="large">
      <div className="space-y-5">
        <EduSheetSection
          footer={
            d.classId && !subjects.length
              ? "Aucune matière affectée à cette classe — créez une affectation dans Enseignants."
              : d.subjectId && !teachers.length
                ? "Aucun enseignant n’est affecté à cette matière pour cette classe."
                : undefined
          }
        >
          <SelectRow label="Classe" value={d.classId} onChange={(v) => setD({ ...d, classId: v, subjectId: "", teacherId: "" })} options={[{ value: "", label: "Choisir…" }, ...model.classes.map((c) => ({ value: c.id, label: c.name }))]} />
          <SelectRow
            label="Matière"
            disabled={!d.classId}
            value={d.subjectId}
            onChange={(v) => setD((x) => ({ ...x, subjectId: v, teacherId: model.teachersFor(x.classId, v, "").some((t) => t.id === x.teacherId) ? x.teacherId : "" }))}
            options={[{ value: "", label: "Choisir…" }, ...subjects.map((s) => ({ value: s.id, label: s.name }))]}
          />
          <SelectRow label="Enseignant" disabled={!d.subjectId} value={d.teacherId} onChange={(v) => setD({ ...d, teacherId: v })} options={[{ value: "", label: "Choisir…" }, ...teachers.map((t) => ({ value: t.id, label: t.name }))]} />
        </EduSheetSection>
        <EduSheetSection footer={free ?? undefined}>
          <SelectRow label="Jour" value={String(d.day)} onChange={(v) => setD({ ...d, day: Number(v) })} options={DAYS.map(([n, , full]) => ({ value: String(n), label: full }))} />
          <SelectRow label="Début" value={d.start} onChange={(v) => setD({ ...d, start: v })} options={timeOpts} />
          <SelectRow label="Fin" value={d.end} onChange={(v) => setD({ ...d, end: v })} options={timeOpts} />
          <InputRow placeholder="Salle (facultatif)" value={d.room} onChange={(v) => setD({ ...d, room: v })} />
        </EduSheetSection>
        {badRange || live.length ? (
          <EduSheetSection title="Conflits">
            {badRange ? <p className="text-[15px] text-[#d4372e]">L’heure de fin doit être après l’heure de début.</p> : null}
            {live.map((c, i) => (
              <p key={i} className="text-[15px] text-[#d4372e]">
                {c.message}
              </p>
            ))}
          </EduSheetSection>
        ) : null}
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
        {d.slotId ? (
          <EduSheetSection>
            <button type="button" onClick={() => setConfirming(true)} className="flex min-h-11 w-full items-center justify-center gap-1.5 text-[17px] text-[#d4372e]">
              <Trash2 className="h-4 w-4" /> Retirer le créneau
            </button>
          </EduSheetSection>
        ) : null}
      </div>
      <ConfirmPasswordDialog
        open={confirming}
        title="Retirer ce créneau ?"
        description="Ce créneau sera retiré de l’emploi du temps. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Retirer le créneau"
        onCancel={() => setConfirming(false)}
        onVerified={async () => {
          setConfirming(false);
          const { error: e } = await supabase.from("creneaux_edt").delete().eq("id", d.slotId!);
          if (e) return setError("Suppression impossible.");
          onSaved();
          onClose();
        }}
      />
    </EduFormSheet>
  );
}
