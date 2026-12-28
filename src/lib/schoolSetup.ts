export type SetupStepId =
  | "profil"
  | "annee"
  | "classes"
  | "programmes"
  | "enseignants"
  | "affectations"
  | "eleves"
  | "parents"
  | "emploi";

export type SetupStepStatus = "done" | "todo" | "optional";

export interface SetupStepDef {
  id: SetupStepId;
  order: number;
  title: string;
  description: string;
  to: string;
  optional?: boolean;
}

export const SCHOOL_SETUP_STEPS: SetupStepDef[] = [
  { id: "profil", order: 1, title: "Profil de l’école", description: "Nom, adresse, téléphone et type d’établissement : ils figurent sur les bulletins.", to: "/ecole/parametres" },
  { id: "annee", order: 2, title: "Année scolaire", description: "Créez l’année en cours et marquez-la comme courante.", to: "/annees" },
  { id: "classes", order: 3, title: "Classes", description: "Cochez les classes de l’année.", to: "/classes" },
  {
    id: "programmes",
    order: 4,
    title: "Matières et coefficients",
    description: "Un clic remplit chaque classe avec son programme habituel ; changez une case si besoin. Les matières manquantes sont créées.",
    to: "/programmes",
  },
  { id: "enseignants", order: 5, title: "Enseignants", description: "Créez les comptes enseignants et communiquez leurs identifiants.", to: "/enseignants" },
  { id: "affectations", order: 6, title: "Qui enseigne quoi", description: "Donnez un enseignant à chaque matière de chaque classe.", to: "/affectations" },
  { id: "eleves", order: 7, title: "Élèves", description: "Inscrivez les élèves, chacun dans sa classe.", to: "/eleves" },
  { id: "parents", order: 8, title: "Parents", description: "Créez les comptes parents et liez-les à leurs enfants.", to: "/parents", optional: true },
  { id: "emploi", order: 9, title: "Emploi du temps", description: "Planifiez les créneaux de chaque classe (jour, horaire, salle).", to: "/emplois-du-temps", optional: true },
];

/** What the school has, for the current school year. */
export interface SetupCounts {
  profileComplete: boolean;
  years: number;
  currentYear: boolean;
  /** classes of the current year */
  classes: number;
  classesWithoutProgramme: number;
  /** subject × class pairs in the programmes, and those with no teacher */
  programmePairs: number;
  pairsWithoutTeacher: number;
  teachers: number;
  students: number;
  classesWithoutStudents: number;
  /** this year's classes with no active student (names shown in the setup step and on Élèves) */
  emptyClasses?: { id: string; name: string }[];
  studentsWithoutClass: number;
  parents: number;
  classesWithoutTimetable: number;
}

const n = (k: number, one: string, many: string) => `${k} ${k > 1 ? many : one}`;

export function evaluateSetupStep(id: SetupStepId, c: SetupCounts): SetupStepStatus {
  switch (id) {
    case "profil":
      return c.profileComplete ? "done" : "todo";
    case "annee":
      return c.currentYear ? "done" : "todo";
    case "classes":
      return c.classes > 0 ? "done" : "todo";
    case "programmes":
      return c.classes > 0 && c.classesWithoutProgramme === 0 ? "done" : "todo";
    case "enseignants":
      return c.teachers > 0 ? "done" : "todo";
    case "affectations":
      return c.programmePairs > 0 && c.pairsWithoutTeacher === 0 ? "done" : "todo";
    case "eleves":
      return c.students > 0 && c.classesWithoutStudents === 0 && c.studentsWithoutClass === 0 ? "done" : "todo";
    case "parents":
      return c.parents > 0 ? "done" : "optional";
    case "emploi":
      return c.classes > 0 && c.classesWithoutTimetable === 0 ? "done" : "optional";
    default:
      return "todo";
  }
}

/** What is still missing in a step, in a few words (null when there is nothing to say). */
export function setupStepDetail(id: SetupStepId, c: SetupCounts): string | null {
  switch (id) {
    case "profil":
      return c.profileComplete ? null : "Des informations manquent";
    case "annee":
      return c.currentYear ? null : c.years ? "Aucune année n’est marquée comme courante" : "Aucune année créée";
    case "classes":
      return c.classes ? `${n(c.classes, "classe", "classes")} cette année` : "Aucune classe pour l’année en cours";
    case "programmes":
      if (!c.classes) return "Créez d’abord les classes";
      return c.classesWithoutProgramme ? `${n(c.classesWithoutProgramme, "classe", "classes")} sans programme` : "Toutes les classes ont leur programme";
    case "enseignants":
      return c.teachers ? n(c.teachers, "enseignant", "enseignants") : "Aucun enseignant";
    case "affectations":
      if (!c.programmePairs) return "Remplissez d’abord les programmes";
      return c.pairsWithoutTeacher
        ? `${n(c.pairsWithoutTeacher, "matière", "matières")} sans enseignant, toutes classes confondues`
        : "Chaque matière a son enseignant";
    case "eleves": {
      if (!c.students) return "Aucun élève inscrit";
      const parts = [
        c.studentsWithoutClass ? n(c.studentsWithoutClass, "élève sans classe", "élèves sans classe") : null,
        c.classesWithoutStudents
          ? n(c.classesWithoutStudents, "classe sans élève", "classes sans élève") +
            (c.emptyClasses?.length && c.emptyClasses.length <= 3 ? ` (${c.emptyClasses.map((x) => x.name).join(", ")})` : "")
          : null,
      ].filter(Boolean);
      return parts.length ? parts.join(" · ") : `${n(c.students, "élève", "élèves")}, tous dans une classe`;
    }
    case "parents":
      return c.parents ? n(c.parents, "parent", "parents") : null;
    case "emploi":
      if (!c.classes) return null;
      return c.classesWithoutTimetable
        ? `${n(c.classesWithoutTimetable, "classe", "classes")} sans emploi du temps`
        : "Toutes les classes ont leur emploi du temps";
    default:
      return null;
  }
}

export function setupProgress(counts: SetupCounts) {
  const required = SCHOOL_SETUP_STEPS.filter((s) => !s.optional);
  const doneRequired = required.filter((s) => evaluateSetupStep(s.id, counts) === "done").length;
  const allDone = SCHOOL_SETUP_STEPS.filter((s) => evaluateSetupStep(s.id, counts) === "done").length;
  return {
    doneRequired,
    totalRequired: required.length,
    allDone,
    total: SCHOOL_SETUP_STEPS.length,
    percent: Math.round((doneRequired / required.length) * 100),
    complete: doneRequired === required.length,
  };
}
