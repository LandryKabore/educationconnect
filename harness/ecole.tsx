/* Harness only (not shipped): the Android school-admin screens on fake data, for screenshots. */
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
import { NativeSupportBanner } from "@/native/superadmin/SupportBanner";

installFake(supabase as unknown as Record<string, unknown>);
document.documentElement.classList.add("native-app");
const q = new URLSearchParams(location.search);
const path = (q.get("path") ?? "/ecole") + (q.get("classe") ? `?classe=${q.get("classe")}` : "") + (q.get("teacherId") ? `?teacherId=${q.get("teacherId")}` : "");
const tour = q.get("tour");
// every guided tour counts as seen, except the one asked with ?tour=
const realGet = Storage.prototype.getItem;
Storage.prototype.getItem = function (k: string) {
  const m = /^edufaso\.tour\.(.+)\.v\d+$/.exec(k);
  if (m) return m[1] === tour ? null : "1";
  return realGet.call(this, k);
};

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const A = "adm1", SC = "sc1";
const CLS = ["6ème A", "6ème B", "5ème A", "4ème A", "3ème A", "2nde C", "1ère D", "Tle D"].map((name, i) => ({ id: `c${i}`, name, grade_level: name, school_id: SC }));
TABLES.classes = CLS;
TABLES.matieres = ["Mathématiques", "Français", "Anglais", "Histoire-Géographie", "SVT", "Physique-Chimie", "EPS", "Philosophie", "Allemand", "Espagnol", "Arts plastiques"].map((name, i) => ({ id: `s${i}`, name, school_id: SC }));
TABLES.roles_utilisateurs = [
  ...Array.from({ length: 312 }, (_, i) => ({ id: `rs${i}`, user_id: `st${i}`, role: "student", school_id: SC, active: true })),
  ...Array.from({ length: 24 }, (_, i) => ({ id: `rt${i}`, user_id: `t${i}`, role: "teacher", school_id: SC, active: true })),
  ...Array.from({ length: 180 }, (_, i) => ({ id: `rp${i}`, user_id: `p${i}`, role: "parent", school_id: SC, active: true })),
];
TABLES.annees_scolaires = [{ id: "y1", label: "2026-2027", is_current: true, school_id: SC, start_date: "2026-10-01", end_date: "2027-06-30" }];
TABLES.ecoles = [{ id: SC, name: "Lycée Philippe Zinda Kaboré", code: "LPZK", school_type: "lycee", region: "Centre", city: "Ouagadougou", address: "Avenue de l’Indépendance", phone: "+226 25 30 00 00", email: "" }];
const P = (f: string, l: string) => ({ first_name: f, last_name: l });
TABLES.presences = [
  { id: "pr1", status: "absent", date: day(0), class_section_id: "c2", matieres: { name: "Mathématiques" }, profils: P("Awa", "Ouédraogo"), classes: { name: "5ème A", school_id: SC } },
  { id: "pr2", status: "absent", date: day(0), class_section_id: "c4", matieres: { name: "Français" }, profils: P("Issouf", "Sawadogo"), classes: { name: "3ème A", school_id: SC } },
  { id: "pr3", status: "late", date: day(0), class_section_id: "c0", matieres: { name: "SVT" }, profils: P("Mariam", "Kaboré"), classes: { name: "6ème A", school_id: SC } },
  { id: "pr4", status: "excused", date: day(0), class_section_id: "c6", matieres: null, profils: P("Boukary", "Traoré"), classes: { name: "1ère D", school_id: SC } },
];
if (q.get("path") === "/presences-ecole") {
  const names = [["Salif", "Zongo"], ["Aïcha", "Nikiéma"], ["Rasmané", "Ilboudo"], ["Fatou", "Compaoré"], ["Hamado", "Kiemtoré"], ["Bintou", "Sankara"]];
  TABLES.presences = [
    { id: "pr1", status: "absent", date: day(-1), class_section_id: "c2", note: null, matieres: { name: "Mathématiques" }, profils: P("Awa", "Ouédraogo"), classes: { name: "5ème A", school_id: SC } },
    { id: "pr2", status: "absent", date: day(-1), class_section_id: "c4", note: null, matieres: { name: "Français" }, profils: P("Issouf", "Sawadogo"), classes: { name: "3ème A", school_id: SC } },
    ...names.map(([f, l], i) => ({ id: `pa${i}`, status: "absent", date: day(-2 - i), class_section_id: `c${i}`, note: null, matieres: { name: ["SVT", "Anglais", "EPS", "Histoire-Géographie", "Physique-Chimie", "Français"][i] }, profils: P(f!, l!), classes: { name: CLS[i]!.name, school_id: SC } })),
  ];
}
const ex = (id: string, title: string, c: number, s: string, d: number | null, ok: boolean, st: string | null = "07:30:00", en: string | null = "09:30:00") => ({
  id, type: "examen", title, class_section_id: `c${c}`, eval_date: d === null ? null : day(d), start_time: st, end_time: en, admin_confirmed: ok, confirmed_at: ok ? `${day(-2)}T10:00:00Z` : null,
  classes: { id: `c${c}`, name: CLS[c]!.name, school_id: SC }, matieres: { name: s }, teacher: P("Issa", "Ouédraogo"), teacher_id: "t1", subject_id: "s0", period_label: "Trimestre 1", max_score: 20, description: null,
});
TABLES.evaluations = [
  ex("e1", "Devoir surveillé n°2", 4, "Mathématiques", 3, false),
  ex("e2", "Contrôle de lecture", 0, "Français", 5, false, "10:00:00", "11:30:00"),
  ex("e3", "Devoir de synthèse", 7, "Philosophie", 2, true, "08:00:00", "12:00:00"),
  ex("e4", "Devoir surveillé n°1", 5, "Physique-Chimie", 6, true),
];
TABLES.messages = [
  { id: "m1", recipient_id: A, subject: "Réunion des parents d’élèves", body: "La réunion du premier trimestre aura lieu samedi à 9h dans la grande salle.", created_at: `${day(-1)}T08:00:00Z`, read_at: `${day(-1)}T09:00:00Z`, is_announcement: true, sender: P("Direction", "") },
  { id: "m2", recipient_id: A, subject: "Absence de mon fils", body: "Bonjour, Issouf était malade ce matin, je vous apporte le certificat demain.", created_at: `${day(0)}T07:40:00Z`, read_at: null, is_announcement: false, sender: P("Adama", "Sawadogo") },
  { id: "m3", recipient_id: A, subject: "Cahier de textes", body: "Le cahier de 3ème A est à jour jusqu’à aujourd’hui.", created_at: `${day(-2)}T16:00:00Z`, read_at: `${day(-2)}T17:00:00Z`, is_announcement: false, sender: P("Issa", "Ouédraogo") },
];
RPCS.ef_departures_summary = { total: 3, byReason: {} };
RPCS.ef_students_without_class = { count: 5, sample: [] };
RPCS.ef_school_home_stats = {
  absent: 2, late: 1, excused: 1, classesWithEdt: 6, todaySlotCount: 34,
  classesWithoutEdt: [{ id: "c6", name: "1ère D" }, { id: "c7", name: "Tle D" }],
  studentsWithoutClass: { count: 5, sample: [{ id: "x1", name: "Salimata Ilboudo" }, { id: "x2", name: "Ousmane Zongo" }, { id: "x3", name: "Aïcha Nikiéma" }] },
};
RPCS.ef_school_setup_counts = { classesWithProgramme: 8, enrollments: 307, assignments: 0, timetableSlots: 120 };
const cov = (c: number, s: string, t: string, e: number, w: number, last: number | null) => ({ classId: `c${c}`, className: CLS[c]!.name, subjectId: s, subject: s, teacherId: "t", teacher: t, entries: e, lastDate: last === null ? null : day(last), slotsPerWeek: w });
RPCS.ef_cahier_coverage = [
  cov(0, "Mathématiques", "Issa Ouédraogo", 8, 4, -1), cov(0, "Français", "Mariam Compaoré", 6, 5, 0), cov(0, "SVT", "Hamidou Kiemtoré", 0, 2, null),
  cov(4, "Mathématiques", "Issa Ouédraogo", 7, 4, 0), cov(4, "Physique-Chimie", "Ali Sankara", 3, 3, -6), cov(4, "Anglais", "Fatimata Zongo", 0, 3, null),
  cov(7, "Philosophie", "Ousmane Traoré", 5, 4, -2),
];
RPCS.ef_space_school_classes = [
  { classId: "c4", name: "3ème A", gradeLevel: "3eme", posts: 42, postsWeek: 9, groups: 3, openReports: 1 },
  { classId: "c5", name: "2nde C", gradeLevel: "2nde", posts: 18, postsWeek: 4, groups: 1, openReports: 0 },
  { classId: "c7", name: "Tle D", gradeLevel: "tle", posts: 63, postsWeek: 15, groups: 5, openReports: 1 },
];
RPCS.ef_space_reports_list = [
  { targetType: "reply", targetId: "r1", classId: "c4", className: "3ème A", count: 2, reasons: ["Moquerie"], firstAt: `${day(0)}T09:00:00Z`, handled: false, text: "Ta réponse est nulle, tu ne comprends jamais rien.", authorName: "Élève de 3ème A", postId: "po1", groupId: null, hidden: null },
  { targetType: "post", targetId: "po2", classId: "c7", className: "Tle D", count: 1, reasons: ["Hors sujet"], firstAt: `${day(-1)}T15:00:00Z`, handled: false, text: "Quelqu’un a les réponses de la compo de demain ?", authorName: "Élève de Tle D", postId: "po2", groupId: null, hidden: true },
];
RPCS.ef_space_feed = [];
RPCS.ef_space_groups_list = [];
const FIRST = ["Awa", "Issouf", "Mariam", "Boukary", "Salif", "Aïcha", "Rasmané", "Fatou", "Hamado", "Bintou", "Ousmane", "Salimata", "Adama", "Rokia", "Inoussa", "Ramata"];
const LAST = ["Ouédraogo", "Sawadogo", "Kaboré", "Traoré", "Zongo", "Nikiéma", "Ilboudo", "Compaoré", "Kiemtoré", "Sankara", "Zerbo", "Yaméogo"];
const STUDENTS = Array.from({ length: 64 }, (_, i) => ({
  id: `st${i}`, first_name: FIRST[i % FIRST.length], last_name: LAST[(i * 7) % LAST.length], email: `eleve${i}@edufaso.local`, matricule: i % 3 ? `LPZK-26-${String(100 + i)}` : null,
  className: i < 5 ? null : CLS[i % CLS.length]!.name, classSectionId: i < 5 ? null : CLS[i % CLS.length]!.id, cred: null, must_change_password: false,
}));
RPCS.ef_students_page = (p?: Record<string, unknown>) => {
  const c = String(p?.p_class ?? ""), s = String(p?.p_search ?? "").toLowerCase();
  let r = c === "__none__" ? STUDENTS.filter((x) => !x.classSectionId) : c === "__former__" ? [] : c ? STUDENTS.filter((x) => x.classSectionId === c) : STUDENTS;
  if (s) r = r.filter((x) => `${x.first_name} ${x.last_name} ${x.matricule ?? ""}`.toLowerCase().includes(s));
  const off = Number(p?.p_offset ?? 0), lim = Number(p?.p_limit ?? 50);
  return { total: r.length, rows: r.slice(off, off + lim) };
};
const TNAMES = [["Issa", "Ouédraogo", "70 12 34 56"], ["Mariam", "Compaoré", "76 45 12 90"], ["Hamidou", "Kiemtoré", null], ["Ali", "Sankara", "71 22 33 44"], ["Fatimata", "Zongo", null], ["Ousmane", "Traoré", "78 00 11 22"]];
const TEACHERS = TNAMES.map(([f, l, ph], i) => ({ id: `t${i}`, first_name: f, last_name: l, phone: ph, email: `${f!.toLowerCase()}.${i}@edufaso.local` }));
RPCS.ef_admin_users_page = (p?: Record<string, unknown>) => {
  const s = String(p?.p_search ?? "").toLowerCase();
  const r = TEACHERS.filter((t) => !s || `${t.first_name} ${t.last_name}`.toLowerCase().includes(s));
  return { total: r.length, rows: r };
};
TABLES.identifiants_temporaires = [
  { user_id: "t0", username: "issa.ouedraogo", temp_password_hint: null, used: true },
  { user_id: "t1", username: "mariam.compaore", temp_password_hint: "Faso-4821", used: false },
  { user_id: "t2", username: "hamidou.kiemtore", temp_password_hint: "Zinda-7310", used: false },
  { user_id: "t3", username: "ali.sankara", temp_password_hint: null, used: true },
];
const aff = (id: string, t: number, c: number, s: number) => ({ id, teacher_id: `t${t}`, class_section_id: `c${c}`, subject_id: `s${s}`, classes: { name: CLS[c]!.name, school_id: SC }, matieres: { name: TABLES.matieres![s]!.name } });
TABLES.affectations_enseignement = [aff("a1", 0, 4, 0), aff("a2", 0, 5, 0), aff("a3", 0, 7, 0), aff("a4", 1, 0, 1), aff("a5", 1, 1, 1), aff("a6", 3, 4, 5), aff("a7", 3, 5, 5), aff("a8", 5, 7, 7)];
RPCS.ef_students_without_class = { count: 5, sample: [] };
for (const c of CLS) Object.assign(c, { academic_year_id: "y1", affectations_enseignement: TABLES.affectations_enseignement.filter((a) => a.class_section_id === c.id).map(({ teacher_id, class_section_id, subject_id }) => ({ teacher_id, class_section_id, subject_id })) });
TABLES.roles_utilisateurs.push(...TEACHERS.map((t) => ({ id: `rr${t.id}`, user_id: t.id, role: "teacher", school_id: SC, active: true, profils: { id: t.id, first_name: t.first_name, last_name: t.last_name } })));
const sl = (id: string, d: number, st: string, en: string, c: number, s: number, t: number, room: string | null) => ({ id, day_of_week: d, start_time: `${st}:00`, end_time: `${en}:00`, room, class_section_id: `c${c}`, subject_id: `s${s}`, teacher_id: `t${t}`, classes: { name: CLS[c]!.name, school_id: SC }, matieres: { name: TABLES.matieres![s]!.name }, profils: { first_name: TEACHERS[t]!.first_name, last_name: TEACHERS[t]!.last_name } });
const dow = Math.min(6, Math.max(1, new Date().getDay() || 1));
TABLES.creneaux_edt = [
  sl("k1", dow, "07:00", "09:00", 0, 0, 0, "12"), sl("k2", dow, "09:00", "10:00", 0, 1, 1, "12"), sl("k3", dow, "10:15", "12:15", 0, 5, 3, "Labo"),
  sl("k4", dow, "15:00", "17:00", 0, 2, 4, "12"), sl("k5", dow, "07:30", "09:30", 7, 0, 0, "8"), sl("k6", dow, "11:00", "12:00", 5, 5, 3, "Labo"),
  sl("k7", 1 + (dow % 6), "07:00", "09:00", 0, 3, 2, "12"), sl("k8", 1 + (dow % 6), "09:00", "11:00", 0, 0, 0, "12"), sl("k9", 1 + ((dow + 1) % 6), "08:00", "10:00", 0, 6, 5, null),
];
TABLES.classes.push({ id: "c8", name: "Seconde A", grade_level: "Seconde", school_id: SC, academic_year_id: "y1" });
RPCS.ef_school_statistics = {
  year: { id: "y1", label: "2026-2027", startDate: "2026-10-01", endDate: "2027-06-30", isCurrent: true },
  totals: { students: 307, male: 158, female: 141, unknownSex: 8, unknownBirth: 12, classes: 8 },
  byLevel: [
    { grade: "6eme", classes: 2, total: 82, male: 43, female: 37, unknownSex: 2, graded: 78, passed: 61, average: 11.42, gradedMale: 41, passedMale: 31, gradedFemale: 35, passedFemale: 29 },
    { grade: "3eme", classes: 1, total: 41, male: 20, female: 21, unknownSex: 0, graded: 40, passed: 29, average: 10.87, gradedMale: 19, passedMale: 13, gradedFemale: 21, passedFemale: 16 },
    { grade: "terminale", classes: 1, total: 38, male: 22, female: 15, unknownSex: 1, graded: 36, passed: 24, average: 10.31, gradedMale: 21, passedMale: 14, gradedFemale: 15, passedFemale: 10 },
  ],
  byClass: [
    { classId: "c0", name: "6ème A", grade: "6eme", total: 42, male: 22, female: 19, unknownSex: 1, attendanceRecords: 900, absent: 31, late: 12, excused: 9, graded: 40, passed: 32, average: 11.8 },
    { classId: "c1", name: "6ème B", grade: "6eme", total: 40, male: 21, female: 18, unknownSex: 1, attendanceRecords: 860, absent: 22, late: 7, excused: 4, graded: 38, passed: 29, average: 11.04 },
    { classId: "c4", name: "3ème A", grade: "3eme", total: 41, male: 20, female: 21, unknownSex: 0, attendanceRecords: 880, absent: 18, late: 15, excused: 6, graded: 40, passed: 29, average: 10.87 },
  ],
  ages: [{ age: 11, male: 18, female: 15, unknownSex: 1 }, { age: 12, male: 30, female: 27, unknownSex: 2 }, { age: 13, male: 25, female: 24, unknownSex: 0 }, { age: 15, male: 20, female: 22, unknownSex: 1 }, { age: 18, male: 16, female: 12, unknownSex: 0 }],
  departures: { total: 3, male: 2, female: 1, unknownSex: 0, byReason: { transfert: 2, demenagement: 1 } },
  results: { graded: 154, passed: 114, gradedMale: 81, passedMale: 58, gradedFemale: 71, passedFemale: 55, average: 10.94 },
};
const subj = (id: string, name: string, coef: number, t: string, st: number, cl: number, rank: number) => ({ subject_id: id, subject_name: name, coefficient: coef, teacher_name: t, student_avg: st, class_avg: cl, class_min: 4.5, class_max: 17.5, ecart: st - cl, rank, ranked_count: 42 });
RPCS.ef_bulletin_class_stats = { class_name: "6ème A", year_label: "2026-2027", class_size: 42, period_label: "Trimestre 1", is_annual: false,
  subjects: [subj("s0", "Mathématiques", 4, "Issa Ouédraogo", 14.5, 10.9, 5), subj("s1", "Français", 4, "Mariam Compaoré", 12.25, 11.2, 12), subj("s4", "SVT", 2, "Hamidou Kiemtoré", 15, 11.8, 3), subj("s2", "Anglais", 2, "Fatimata Zongo", 11, 10.4, 17)],
  general: { student_avg: 13.31, class_avg: 11.02, class_min: 6.8, class_max: 16.4, ecart: 2.29, rank: 6, ranked_count: 42 }, attendance: { absences: 2, lates: 1 } };
TABLES.inscriptions = [{ student_id: "st5", class_section_id: "c5", status: "active", classes: { name: "2nde C" } }];
if (q.get("statsError")) RPCS.ef_school_statistics = () => { throw new Error("Réseau indisponible"); };

// ---- Signalements, Années, Périodes, Parents, Matières, Paramètres, Programmes, Compositions, Saisie
TABLES.annees_scolaires.push({ id: "y0", label: "2025-2026", is_current: false, school_id: SC, start_date: "2025-10-01", end_date: "2026-06-30" });
const ago = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
TABLES.signalements = [
  { id: "sg1", created_at: ago(3), role: "teacher", route: "/presences", app_version: "2.4.0", platform: "android", online: true, viewport: "412x915", user_agent: "Android 14", error_messages: ["TypeError: null is not an object"], message: "L’appel ne s’enregistre pas pour la 5ème A quand je coche tous les élèves présents.", status: "nouveau", admin_note: null, handled_at: null, auteur: P("Issa", "Ouédraogo"), ecole: { name: "Lycée Philippe Zinda Kaboré" } },
  { id: "sg2", created_at: ago(30), role: "parent", route: "/enfants/st1/bulletins", app_version: "2.4.0", platform: "ios", online: true, viewport: "390x844", user_agent: "iPhone", error_messages: [], message: "Le bulletin du trimestre 1 ne s’ouvre pas.", status: "en_cours", admin_note: "Vérifier la période clôturée.", handled_at: null, auteur: P("Aminata", "Kaboré"), ecole: { name: "Lycée Philippe Zinda Kaboré" } },
  { id: "sg3", created_at: ago(90), role: "student", route: "/espace-classe", app_version: "2.3.9", platform: "web", online: false, viewport: "1440x900", user_agent: "Chrome", error_messages: [], message: "Je ne vois pas les fiches de ma classe.", status: "resolu", admin_note: null, handled_at: ago(80), auteur: P("Salif", "Zongo"), ecole: { name: "Lycée Philippe Zinda Kaboré" } },
];
TABLES.periodes_scolaires = [
  { id: "pe1", label: "Trimestre 1", status: "cloturee", start_date: "2026-10-01", end_date: "2026-12-20", closed_at: ago(12), reopened_at: null, reopen_reason: null, school_id: SC, academic_year_id: "y1" },
];
RPCS.ef_period_bounds_for_year = (p?: Record<string, unknown>) => {
  const l = String(p?.p_label ?? "");
  return [l === "Trimestre 1" ? { start_date: "2026-10-01", end_date: "2026-12-20" } : l === "Trimestre 2" ? { start_date: "2027-01-05", end_date: "2027-03-28" } : { start_date: "2027-04-07", end_date: "2027-06-30" }];
};
TABLES.periodes_scolaires_log = [{ id: "lg1", action: "close", actor_id: A, reason: null, created_at: ago(12), period_id: "pe1" }];
TABLES.profils = [{ id: A, first_name: "Kalam", last_name: "Largouet" }];
const PARENTS = [["Aminata", "Kaboré", ["Mariam Kaboré"]], ["Moussa", "Ouédraogo", ["Awa Ouédraogo", "Adama Ouédraogo"]], ["Rasmata", "Sawadogo", ["Issouf Sawadogo"]], ["Oumarou", "Traoré", []]].map(([f, l, ch], i) => ({ id: `pa${i}`, first_name: f, last_name: l, phone: i === 3 ? null : `70 0${i} 11 22`, email: `${String(f).toLowerCase()}.${i}@edufaso.local`, children: ch, cred: i === 0 ? "temp" : i === 3 ? "none" : "active" }));
RPCS.ef_parents_page = { total: PARENTS.length, rows: PARENTS };
const CODES: Record<string, string> = { "Mathématiques": "MATH", "Français": "FR", "Anglais": "ANG", "Histoire-Géographie": "HG", "SVT": "SVT", "Physique-Chimie": "PC", "EPS": "EPS", "Philosophie": "PHILO", "Allemand": "ALL", "Espagnol": "ESP", "Arts plastiques": "ART" };
for (const m of TABLES.matieres as { name: string; code?: string }[]) m.code = CODES[m.name];
RPCS.ef_programme_counts = { c0: 9, c1: 9, c2: 8, c4: 8, c5: 8 };
TABLES.programme_classe = [["s0", 4], ["s1", 4], ["s2", 3], ["s3", 3], ["s4", 3], ["s5", 3], ["s6", 1]].map(([sid, coef], i) => ({ id: `pg${i}`, class_section_id: "c0", subject_id: sid, coefficient: coef, created_at: ago(100 - i), matieres: { id: sid, name: TABLES.matieres![Number(String(sid).slice(1))]!.name } }));
RPCS.ef_family_overview = { level: "6eme", managed: 120, belowLevelWithLogin: 4, belowLevelNeverLoggedIn: 11, managedWithoutParent: 3, withoutParentSample: [{ id: "st1", name: "Issouf Sawadogo", className: "6ème A" }] };
TABLES.composition_sessions = [
  { id: "cs1", title: "Composition du 1er trimestre", period_label: "Trimestre 1", starts_on: day(6), ends_on: day(8), class_section_id: "c0", classes: { id: "c0", name: "6ème A" } },
  { id: "cs2", title: "Composition du 1er trimestre", period_label: "Trimestre 1", starts_on: day(7), ends_on: day(9), class_section_id: "c4", classes: { id: "c4", name: "3ème A" } },
];
const pap = (id: string, sid: string, s: number, dd: number, st: string, en: string) => ({ id, session_id: sid, type: "composition", subject_id: `s${s}`, eval_date: day(dd), start_time: `${st}:00`, end_time: `${en}:00`, matieres: { name: TABLES.matieres![s]!.name } });
const PAPERS = [pap("e1", "cs1", 0, 6, "07:00", "09:00"), pap("e2", "cs1", 1, 6, "09:30", "11:30"), pap("e3", "cs1", 4, 7, "07:00", "09:00"), pap("e4", "cs2", 0, 7, "07:30", "10:30"), pap("e5", "cs2", 3, 8, "15:00", "17:00")];
if (path.startsWith("/compositions-ecole") || path.startsWith("/espace-classe-ecole")) TABLES.evaluations = PAPERS;

import SchoolHomeIOS from "@/native/ecole/SchoolHomeIOS";
import SchoolConfigIOS from "@/native/ecole/SchoolConfigIOS";
import SchoolCahierIOS from "@/native/ecole/SchoolCahierIOS";
import SchoolClassSpaceIOS from "@/native/ecole/SchoolClassSpaceIOS";
import SchoolExamsIOS from "@/native/ecole/SchoolExamsIOS";
import SchoolAttendanceIOS from "@/native/ecole/SchoolAttendanceIOS";
import SchoolStudentsIOS from "@/native/ecole/SchoolStudentsIOS";
import SchoolTeachersIOS from "@/native/ecole/SchoolTeachersIOS";
import SchoolClassesIOS from "@/native/ecole/SchoolClassesIOS";
import SchoolTimetableIOS from "@/native/ecole/SchoolTimetableIOS";
import SchoolBulletinsIOS from "@/native/ecole/SchoolBulletinsIOS";
import SchoolStatisticsIOS from "@/native/ecole/SchoolStatisticsIOS";
import SchoolSignalsIOS from "@/native/ecole/SchoolSignalsIOS";
import SchoolYearsIOS from "@/native/ecole/SchoolYearsIOS";
import SchoolPeriodsIOS from "@/native/ecole/SchoolPeriodsIOS";
import SchoolParentsIOS from "@/native/ecole/SchoolParentsIOS";
import SchoolSubjectsIOS from "@/native/ecole/SchoolSubjectsIOS";
import SchoolSettingsIOS from "@/native/ecole/SchoolSettingsIOS";
import SchoolProgrammesIOS from "@/native/ecole/SchoolProgrammesIOS";
import SchoolCompositionsIOS from "@/native/ecole/SchoolCompositionsIOS";
import SchoolTeacherEntryIOS from "@/native/ecole/SchoolTeacherEntryIOS";
import { SchoolScreen } from "@/native/ecole/SchoolScreen";
import ExamensEcole from "@/pages/ecole/ExamensEcole";

const TITLES: [RegExp, string][] = [[/^\/ecole$/, "Mon école"], [/^\/ecole\/configuration/, "Configuration"], [/^\/cahier-ecole/, "Cahier de textes"], [/^\/espace-classe-ecole/, "Espace classe"], [/^\/devoirs-ecole/, "Examens"], [/^\/statistiques/, "Statistiques"], [/^\/presences-ecole/, "Présences"], [/^\/eleves/, "Élèves"], [/^\/enseignants/, "Enseignants"], [/^\/classes/, "Classes"], [/^\/bulletins/, "Bulletins"], [/^\/emplois-du-temps/, "Emplois du temps"], [/^\/signalements/, "Signalements"], [/^\/annees/, "Années scolaires"], [/^\/periodes/, "Périodes"], [/^\/parents/, "Parents"], [/^\/matieres/, "Matières"], [/^\/parametres/, "Paramètres école"], [/^\/programmes/, "Programmes"], [/^\/compositions-ecole/, "Compositions"], [/^\/saisie-enseignant/, "Saisie enseignant"]];
const auth = {
  user: { id: A, email: "admin@edufaso.bf" }, role: "school_admin", realRole: "school_admin", roles: ["school_admin"], loading: false, session: { user: { id: A } },
  profile: { id: A, first_name: "Kalam", last_name: "Largouet", role: "school_admin" }, schoolId: SC,
  schools: [{ id: SC, name: "Lycée Philippe Zinda Kaboré", code: "LPZK", school_type: "secondaire", region: "Centre", city: "Ouagadougou", address: "Avenue de l’Indépendance", phone: "+226 25 30 00 00", email: "", plan: "standard", billing_status: "active" }], refreshProfile: async () => {}, supportSchoolId: null, homePath: "/ecole",
} as unknown as AuthState;

function Shell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className={`min-h-screen bg-[#eef2f6] dark:bg-[var(--bg)] ${q.get("support") ? "pt-12" : ""}`}>
      {q.get("support") ? <NativeSupportBanner schoolName="Lycée Philippe Zinda Kaboré" onQuit={() => {}} /> : null}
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
                <Route path="/ecole" element={<SchoolHomeIOS />} />
                <Route path="/ecole/configuration" element={<SchoolConfigIOS />} />
                <Route path="/cahier-ecole" element={<SchoolCahierIOS />} />
                <Route path="/espace-classe-ecole" element={<SchoolClassSpaceIOS />} />
                <Route path="/devoirs-ecole" element={q.get("web") ? <SchoolScreen id="examens"><ExamensEcole /></SchoolScreen> : <SchoolExamsIOS />} />
                <Route path="/presences-ecole" element={<SchoolAttendanceIOS />} />
                <Route path="/eleves" element={<SchoolStudentsIOS />} />
                <Route path="/enseignants" element={<SchoolTeachersIOS />} />
                <Route path="/classes" element={<SchoolClassesIOS />} />
                <Route path="/emplois-du-temps" element={<SchoolTimetableIOS />} />
                <Route path="/statistiques" element={<SchoolStatisticsIOS />} />
                <Route path="/bulletins" element={<SchoolBulletinsIOS />} />
                <Route path="/signalements" element={<SchoolSignalsIOS />} />
                <Route path="/annees" element={<SchoolYearsIOS />} />
                <Route path="/periodes" element={<SchoolPeriodsIOS />} />
                <Route path="/parents" element={<SchoolParentsIOS />} />
                <Route path="/matieres" element={<SchoolSubjectsIOS />} />
                <Route path="/parametres" element={<SchoolSettingsIOS />} />
                <Route path="/programmes" element={<SchoolProgrammesIOS />} />
                <Route path="/compositions-ecole" element={<SchoolCompositionsIOS />} />
                <Route path="/saisie-enseignant" element={<SchoolTeacherEntryIOS />} />
              </Routes>
            </Suspense>
          </Shell>
          <EduSheetHost />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  </StrictMode>,
);
