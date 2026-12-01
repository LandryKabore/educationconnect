/* Harness only (not shipped): the Android teacher screens on fake data, for screenshots. */
import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Menu, Bell } from "lucide-react";
import "@/index.css";
import { supabase } from "@/lib/supabase";
import { AuthContext, type AuthState } from "@/contexts/AuthContext";
import { EduSheetHost } from "@/native/common";
import { installFake, TABLES, RPCS } from "./fake";

installFake(supabase as unknown as Record<string, unknown>);
document.documentElement.classList.add("native-app");
const q = new URLSearchParams(location.search);
const path = q.get("path") ?? "/";
const tour = q.get("tour");
for (const k of ["accueil-enseignant", "a-faire-enseignant", "mes-classes-enseignant", "mes-eleves-enseignant", "exercices-maison-enseignant", "examens-evaluations-enseignant", "appel-enseignant", "emploi-du-temps.v4"]) {
  if (k !== tour) localStorage.setItem(`edufaso.tour.${k}.v1`, "1");
  else localStorage.removeItem(`edufaso.tour.${k}.v1`);
}

// ------------------------------------------------------------------ fixtures (today = real date)
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const dow = (() => { const w = new Date().getDay(); return w === 0 ? 7 : w; })();
/** ISO date of weekday d (1 = lundi) in the current week. */
const dateOf = (d: number) => day(d - dow);
const T = "t1", SC = "sc1";
const CLS = { c1: { id: "c1", name: "6ème A", grade_level: "6eme", school_id: SC }, c2: { id: "c2", name: "5ème B", grade_level: "5eme", school_id: SC }, c3: { id: "c3", name: "3ème A", grade_level: "3eme", school_id: SC } } as const;
type CId = keyof typeof CLS;
const MAT = { s1: { id: "s1", name: "Mathématiques" }, s6: { id: "s6", name: "Physique-Chimie" } } as const;
type SId = keyof typeof MAT;
const A: [CId, SId][] = [["c1", "s1"], ["c2", "s1"], ["c3", "s1"], ["c3", "s6"]];
TABLES.affectations_enseignement = A.map(([c, s], i) => ({ id: `a${i}`, teacher_id: T, class_section_id: c, subject_id: s, classes: CLS[c], matieres: MAT[s] }));
const S: [number, string, string, CId, SId, string][] = [
  [1, "07:30", "09:30", "c1", "s1", "12"], [1, "10:00", "12:00", "c3", "s6", "Labo"], [1, "15:00", "17:00", "c2", "s1", "8"],
  [2, "07:30", "09:30", "c3", "s1", "4"], [2, "10:00", "12:00", "c1", "s1", "12"], [2, "15:00", "17:00", "c2", "s1", "8"],
  [3, "07:30", "09:30", "c3", "s6", "Labo"], [3, "10:00", "12:00", "c2", "s1", "8"],
  [4, "07:30", "09:30", "c1", "s1", "12"], [4, "10:00", "12:00", "c3", "s1", "4"],
  [5, "07:30", "09:30", "c2", "s1", "8"], [5, "15:00", "17:00", "c3", "s6", "Labo"],
  [6, "08:00", "10:00", "c1", "s1", "12"],
];
TABLES.creneaux_edt = S.map(([d, a, b, c, s, room], i) => ({ id: `sl${i}`, teacher_id: T, day_of_week: d, start_time: `${a}:00`, end_time: `${b}:00`, room, class_section_id: c, subject_id: s, matieres: MAT[s], classes: CLS[c] }));
const FIRST = ["Awa", "Ali", "Fatimata", "Issouf", "Mariam", "Boukary", "Salimata", "Ousmane", "Aïcha", "Hamidou"];
const LAST = ["Ouédraogo", "Sawadogo", "Kaboré", "Traoré", "Zongo", "Compaoré", "Ilboudo", "Sankara", "Nikiéma", "Kiemtoré"];
const STUDENTS = (Object.keys(CLS) as CId[]).flatMap((c, ci) => FIRST.slice(0, 8).map((f, i) => ({ id: `st${ci}${i}`, c, first_name: FIRST[(i + ci * 3) % 10], last_name: LAST[(i * 3 + ci) % 10] })));
void STUDENTS.map((s) => s);
TABLES.inscriptions = STUDENTS.map((s) => ({ id: `in-${s.id}`, student_id: s.id, class_section_id: s.c, status: "active", classes: CLS[s.c], profils: { id: s.id, first_name: s.first_name, last_name: s.last_name } }));
// roll calls taken (lesson done): today c3/s1 ; yesterday c1/s1 and c2/s1 ; earlier days all
const taken: [string, CId, SId][] = [[day(0), "c3", "s1"]];
if (dow > 1) taken.push([dateOf(dow - 1), "c1", "s1"], [dateOf(dow - 1), "c2", "s1"]);
// earlier days (2 to 7 days ago): everything done
const wd = (n: number) => { const w = new Date(); w.setDate(w.getDate() - n); return w.getDay() === 0 ? 7 : w.getDay(); };
const pastDone: [string, CId, SId, string][] = [];
for (let n = 2; n <= 7; n++) for (const r of S) if (r[0] === wd(n)) pastDone.push([day(-n), r[3], r[4], `${r[0]}`]);
for (const [d, c, s] of pastDone) taken.push([d, c, s]);
const ST = ["present", "present", "present", "present", "present", "absent", "present", "late"];
TABLES.presences = taken.flatMap(([d, c, s]) => STUDENTS.filter((x) => x.c === c).map((x, i) => ({ id: `p-${d}-${x.id}-${s}`, student_id: x.id, class_section_id: c, subject_id: s, date: d, status: ST[i] })));
const slotId = (d: number, c: CId, s: SId) => TABLES.creneaux_edt.find((r) => r.day_of_week === d && r.class_section_id === c && r.subject_id === s)?.id ?? null;
TABLES.cahier_entrees = [
  ...pastDone.map(([d, c, s, w], i) => ({ id: `cp${i}`, teacher_id: T, creneau_id: slotId(Number(w), c, s), class_section_id: c, subject_id: s, entry_date: d, content: "Séance du programme.", homework: null, homework_due: null, matieres: MAT[s] })),
  { id: "ce1", teacher_id: T, creneau_id: slotId(2, "c3", "s1"), class_section_id: "c3", subject_id: "s1", entry_date: day(0), content: "Théorème de Thalès : énoncé et premières applications.", homework: "Exercices 12 et 14 page 98", homework_due: day(2), matieres: MAT.s1 },
  ...(dow > 1 ? [{ id: "ce2", teacher_id: T, creneau_id: slotId(dow - 1, "c2", "s1"), class_section_id: "c2", subject_id: "s1", entry_date: dateOf(dow - 1), content: "Les nombres relatifs : addition et soustraction.", homework: "Apprendre la règle des signes", homework_due: null, matieres: MAT.s1 }] : []),
];
const ev = (id: string, type: string, title: string, c: CId, s: SId, d: number | null, extra: Record<string, unknown> = {}) => ({
  id, teacher_id: T, type, title, class_section_id: c, subject_id: s, eval_date: d === null ? null : day(d), start_time: null, end_time: null,
  period_label: "Trimestre 1", max_score: 20, admin_confirmed: true, description: null, created_at: `${day(-20)}T10:00:00Z`, session_id: null,
  matieres: MAT[s], classes: { name: CLS[c].name }, ...extra,
});
TABLES.evaluations = [
  ev("e1", "interrogation", "Les fractions", "c1", "s1", -3),
  ev("e2", "examen", "Devoir surveillé n°2", "c3", "s1", 4, { admin_confirmed: false, start_time: "07:30:00", end_time: "09:30:00" }),
  ev("e3", "interrogation", "Les puissances", "c2", "s1", -8),
  ev("e4", "devoir", "Exercices 3 à 7 page 45", "c1", "s1", 2, { max_score: 10, description: "Sur le cahier d’exercices." }),
  ev("e5", "devoir", "Problème : le circuit électrique", "c3", "s6", 5),
  ev("e6", "examen", "Devoir surveillé n°1", "c3", "s6", -12),
  ev("e7", "interrogation", "Proportionnalité", "c2", "s1", 6),
  ev("e8", "devoir", "Fiche de calcul mental", "c2", "s1", -4, { max_score: 10 }),
  // composition papers of 5ème B (planned by the administration)
  { id: "cp1", teacher_id: "t9", type: "composition", session_id: "cs1", class_section_id: "c2", subject_id: "s1", eval_date: day(3), start_time: "07:30:00", end_time: "10:30:00", matieres: { name: "Mathématiques" } },
  { id: "cp2", teacher_id: "t9", type: "composition", session_id: "cs1", class_section_id: "c2", subject_id: "s2", eval_date: day(4), start_time: "07:30:00", end_time: "10:30:00", matieres: { name: "Français" } },
];
TABLES.composition_sessions = [{ id: "cs1", class_section_id: "c2", title: "Compositions du premier trimestre", period_label: "Trimestre 1", starts_on: day(3), ends_on: day(4) }];
const graded: [string, CId, SId, string, number][] = [["e3", "c2", "s1", "Les puissances", -8], ["e6", "c3", "s6", "Devoir surveillé n°1", -12], ["e8", "c2", "s1", "Fiche de calcul mental", -4]];
const SC_ = [14, 9.5, 16, 12, 7, 15.5, 11, 18];
TABLES.notes = graded.flatMap(([e, c, s, title, d]) => STUDENTS.filter((x) => x.c === c).map((x, i) => ({
  id: `n-${e}-${x.id}`, evaluation_id: e, student_id: x.id, subject_id: s, score: e === "e8" ? SC_[i] / 2 : SC_[i], max_score: e === "e8" ? 10 : 20, is_absent: false,
  period_label: "Trimestre 1", comment: null, created_at: `${day(d)}T10:00:00Z`, evaluations: { title, type: e === "e6" ? "examen" : e === "e8" ? "devoir" : "interrogation", eval_date: day(d) },
})));
TABLES.messages = [{ id: "m1", recipient_id: T, read_at: null, is_announcement: false }, { id: "m2", recipient_id: T, read_at: null, is_announcement: false }];
TABLES.annees_scolaires = [{ id: "y1", start_date: "2026-10-01", end_date: "2027-06-30", is_current: true }];
TABLES.periodes_scolaires = [];
RPCS.ef_teacher_class_stats = {
  counts: { c1: 8, c2: 8, c3: 8 },
  averages: [{ classId: "c1", subjectId: "s1", avg: 13.4, n: 8 }, { classId: "c2", subjectId: "s1", avg: 9.1, n: 16 }, { classId: "c3", subjectId: "s1", avg: 11.8, n: 8 }, { classId: "c3", subjectId: "s6", avg: 12.9, n: 8 }],
};

// ------------------------------------------------------------------ app
import TeacherHome from "@/pages/enseignant/TeacherHome";
import MesClasses from "@/pages/enseignant/MesClasses";
import MesEleves from "@/pages/enseignant/MesEleves";
import MesDevoirsProf from "@/pages/enseignant/MesDevoirsProf";
import MesPresencesProf from "@/pages/enseignant/MesPresencesProf";
import MonEmploiDuTempsProf from "@/pages/enseignant/MonEmploiDuTempsProf";
import TeacherTodoIOS from "@/native/enseignant/TeacherTodoIOS";
import TeacherLessonIOS from "@/native/enseignant/TeacherLessonIOS";
import { TeacherExercisesIOS } from "@/native/enseignant/TeacherExercisesIOS";
import { TeacherStudentProfileIOS } from "@/native/enseignant/TeacherStudentsIOS";

const TITLES: [RegExp, string][] = [
  [/^\/$/, "Ma journée"], [/^\/a-faire/, "À faire"], [/^\/mes-classes/, "Mes classes"], [/^\/mes-eleves\/fiche/, "Fiche élève"], [/^\/mes-eleves/, "Mes élèves"],
  [/^\/exercices-maison/, "Exercices de maison"], [/^\/devoirs/, "Évaluations & notes"], [/^\/presences/, "Appel"], [/^\/mon-emploi-du-temps/, "Emploi du temps"], [/^\/cours/, "Cours"],
];
const auth = {
  user: { id: T }, role: "teacher", realRole: "teacher", roles: ["teacher"], loading: false, session: { user: { id: T } },
  profile: { id: T, first_name: "Issa", last_name: "Ouédraogo", role: "teacher" }, schoolId: SC,
  schools: [{ id: SC, name: "Lycée Philippe Zinda Kaboré" }], supportSchoolId: null, homePath: "/tableau-de-bord",
} as unknown as AuthState;

function Shell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-[#f3f6f9] dark:bg-[var(--bg)]">
      <header className="sticky top-0 z-30 flex h-[52px] items-center gap-3 border-b border-slate-200/70 bg-white/95 px-4 backdrop-blur dark:border-[var(--border)] dark:bg-[var(--surface)]/95">
        <Menu className="h-6 w-6 text-[#0f766e]" />
        <span className="flex-1 text-center text-[17px] font-semibold text-slate-900 dark:text-slate-50">{TITLES.find(([r]) => r.test(pathname))?.[1] ?? "EduFaso"}</span>
        <Bell className="h-5 w-5 text-[#0f766e]" />
      </header>
      <main className="px-4 pb-8 pt-3">{children}</main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[path]}>
          <Shell>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/" element={<TeacherHome />} />
                <Route path="/tableau-de-bord" element={<TeacherHome />} />
                <Route path="/a-faire" element={<TeacherTodoIOS />} />
                <Route path="/mes-classes" element={<MesClasses />} />
                <Route path="/mes-eleves" element={<MesEleves />} />
                <Route path="/mes-eleves/fiche/:studentId" element={<TeacherStudentProfileIOS />} />
                <Route path="/exercices-maison" element={<TeacherExercisesIOS />} />
                <Route path="/devoirs" element={<MesDevoirsProf />} />
                <Route path="/presences" element={<MesPresencesProf />} />
                <Route path="/mon-emploi-du-temps" element={<MonEmploiDuTempsProf />} />
                <Route path="/cours/:slotId" element={<TeacherLessonIOS />} />
              </Routes>
            </Suspense>
          </Shell>
          <EduSheetHost />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  </StrictMode>,
);
