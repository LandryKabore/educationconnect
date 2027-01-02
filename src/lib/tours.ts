import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Filter,
  Flag,
  GraduationCap,
  LayoutGrid,
  ListChecks,
  Lock,
  Menu,
  MessageSquare,
  MessagesSquare,
  MousePointerClick,
  PencilLine,
  PenSquare,
  Rocket,
  Search,
  Settings,
  Sparkles,
  UserPlus,
  Users,
  CalendarPlus,
  Copy,
  Download,
  ImagePlus,
  KeyRound,
  Link2,
  Plus,
  Save,
  Upload,
  UserCog,
  Wand2,
  PlayCircle,
} from "lucide-react";
import type { AppRole } from "@/lib/types";

/**
 * One stop of a tour: the element marked `data-tour={target}` (none = a centred message).
 * Guide steps also say which page to open (`path`) and which part they belong to.
 */
export type TourStep = {
  target?: string;
  title: string;
  body: string;
  icon?: LucideIcon;
  path?: string;
  part?: string;
  partId?: string;
  /** when the element is not on the page: skip the step (default; use it when there is then nothing to do) or show the bubble in the middle */
  ifMissing?: "skip" | "center";
  /** when the element is not on the page (a button that only shows up when there is something to do):
   * point at this one instead, with a text saying why */
  fallback?: { target: string; body: string };
};
/** `id` carries a version: change it when a tour changes enough to be shown again. */
export type Tour = { id: string; steps: TourStep[] };

const S = (target: string | undefined, icon: LucideIcon, title: string, body: string): TourStep => ({ target, icon, title, body });

/** School administration: one tour per tab. Keys are paths; `*` stands for one path segment. */
const SCHOOL_ADMIN: Record<string, TourStep[]> = {
  "/ecole": [
    S(undefined, Sparkles, "Bienvenue", "On vous montre cette page en une minute. Pour la revoir : « Visite guidée », en haut."),
    S("sidebar", Menu, "Le menu", "Ici, vous pouvez aller sur toutes les pages de l’école."),
    S("search", Search, "Rechercher", "Ici, vous pouvez trouver vite un élève, un parent, un enseignant ou une classe."),
    S("home-banner", LayoutGrid, "Aujourd’hui", "Ici, vous pouvez voir le Trimestre en cours et les chiffres du jour."),
    S("home-todo", ListChecks, "À faire", "Ici, ce que vous avez à faire. Cliquez sur une ligne pour le faire."),
    S("today-calls", ClipboardCheck, "Appels du jour", "Ici, vous pouvez voir si les enseignants ont fait l’appel aujourd’hui."),
    S("today-repeated", Users, "Absences répétées", "Ici, les élèves absents 3 jours ou plus ce mois-ci."),
    S("home-week", CalendarDays, "Cette semaine", "Ici, les examens de la semaine et vos derniers messages."),
    S("home-shortcuts", MousePointerClick, "Raccourcis", "Ici, ce que vous faites le plus souvent, en un clic."),
  ],
  "/presences-ecole": [
    S("today-calls", ClipboardCheck, "Appels du jour", "Ici, les appels du jour. « En retard » : le cours a commencé et l’appel n’est pas fait."),
    S("today-repeated", Users, "Absences répétées", "Ici, les élèves qui manquent souvent. Pensez à prévenir les parents."),
    S("pres-filters", Filter, "Filtrer", "Ici, vous pouvez choisir les jours, la classe ou l’élève."),
    S("pres-stats", BarChart3, "Les chiffres", "Ici, le nombre d’absences et de retards sur ces jours."),
    S("pres-list", CheckCircle2, "Justifier", "Un parent a donné un mot d’excuse ? Cochez l’absence ici, puis « Justifier »."),
  ],
  "/cahier-ecole": [
    S("banner-actions", Filter, "Période et classe", "Ici, vous pouvez choisir les jours et la classe."),
    S("cahier-table", BookOpenCheck, "Qui remplit le cahier", "Ici, vous pouvez voir si les enseignants remplissent le cahier de textes. Case vide : pas rempli."),
  ],
  "/espace-classe-ecole": [
    S("banner-stats", MessagesSquare, "Espace classe", "Ici, les élèves de chaque classe discutent entre eux. Vous pouvez tout lire."),
    S("espace-reports", Flag, "Signalements", "Ici, les messages signalés. Vous les masquez ou vous les gardez."),
    S("espace-classes", Users, "Les classes", "Cliquez sur une classe pour lire ses messages."),
  ],
  "/devoirs-ecole": [
    S("banner-actions", FileText, "Créer un examen", "Ici, vous pouvez créer un examen. Les élèves le voient tout de suite."),
    S("exam-tabs", CheckCircle2, "À confirmer", "Ici, les examens créés par les enseignants. Confirmez-les pour que les élèves les voient."),
    S("exam-list", CalendarDays, "Jour par jour", "Ici, les examens jour par jour. En orange : deux examens à la même heure."),
  ],
  "/compositions-ecole": [
    S("banner-actions", ClipboardList, "Nouvelle composition", "Ici, vous pouvez créer une composition : plusieurs matières sur plusieurs jours."),
    S("compo-tabs", CalendarRange, "Filtrer", "Ici, vous pouvez voir les compositions à venir, en cours ou passées."),
    S("compo-list", MousePointerClick, "Les sessions", "Cliquez sur une composition pour voir ses épreuves et ses horaires."),
  ],
  "/saisie-enseignant": [
    S("saisie-pick", PencilLine, "Saisir pour un enseignant", "Un enseignant ne peut pas saisir ses notes ? Faites-le ici à sa place."),
  ],
  "/suivi-notes": [
    S("banner-actions", Filter, "Le Trimestre", "Ici, vous pouvez choisir le Trimestre."),
    S("suivi-legend", CheckCircle2, "Les couleurs", "Vert : toutes les notes sont là. Orange : il en manque. Rouge : aucune note."),
    S("grid-table", LayoutGrid, "La grille", "Ici, chaque classe et chaque matière. Passez la souris sur une case pour voir qui doit saisir."),
  ],
  "/bulletins": [
    S("bul-pick", Filter, "Choisir", "Ici, vous pouvez choisir le Trimestre, puis la classe."),
    S("bul-list", FileText, "Aperçu ou PDF", "Ici, vous pouvez voir ou imprimez le bulletin d’un élève, ou de toute la classe."),
    S(undefined, Lock, "Bulletins émis", "En bas de la page, vous retrouvez les bulletins déjà imprimés."),
  ],
  "/statistiques": [
    S("banner-actions", FileSpreadsheet, "Exporter", "Ici, vous pouvez télécharger les chiffres en Excel, ou vous les imprimez."),
    S("banner", BarChart3, "L’école en chiffres", "Ici, les chiffres de l’école. Vous pouvez changer d’année."),
    S("stats-levels", GraduationCap, "Le détail", "Ici, le détail par niveau et par classe."),
  ],
  "/messages": [
    S("msg-write", PenSquare, "Écrire", "Ici, vous pouvez écrire à un parent, un enseignant, un élève ou une classe."),
    S("msg-list", MessageSquare, "Conversations", "Ici, vos conversations. Celles en gras ne sont pas lues."),
    S("msg-thread", MessagesSquare, "Répondre", "Ici, vous pouvez répondre. Vos messages sont signés « Administration »."),
  ],
  "/annonces": [
    S("msg-list", MessageSquare, "Les annonces", "Ici, les annonces envoyées à toute l’école."),
    S("msg-thread", PenSquare, "Nouvelle annonce", "Ici, vous pouvez écrire une annonce et vous choisissez qui la reçoit."),
  ],
  "/ecole/configuration": [
    S("banner", Rocket, "Mise en route", "Ici, tout ce qu’il faut pour préparer l’école, dans l’ordre."),
    S("guide-start", PlayCircle, "Guide pas à pas", "Cliquez ici : on vous emmène sur chaque page et on vous montre quoi faire."),
    S("setup-steps", ListChecks, "Les étapes", "Une étape vous bloque ? « Montrer comment » vous la montre."),
  ],
  "/classes/*": [
    S("banner", GraduationCap, "Une classe", "Ici, tout sur cette classe : élèves, matières, emploi du temps, notes."),
    S("banner-actions", UserPlus, "Ajouter des élèves", "Ici, vous pouvez ajouter des élèves à cette classe."),
    S("class-tabs", LayoutGrid, "Les onglets", "Cliquez sur un onglet pour changer de sujet."),
  ],
  "/annees/rentree": [
    S("rentree-step-1", CalendarRange, "1. La nouvelle année", "Ici, vous pouvez donner un nom et des dates à la nouvelle année."),
    S("rentree-step-2", Users, "2. Le passage", "Ici, les élèves passent en classe supérieure. Marquez ceux qui redoublent ou qui partent."),
    S("rentree-step-3", Rocket, "3. Commencer", "Cliquez ici : tous les élèves changent de classe en même temps."),
  ],
  "/signalements": [
    S("banner-stats", Flag, "Signalements", "Ici, les problèmes que les utilisateurs vous ont envoyés."),
    S("report-detail", MousePointerClick, "Traiter", "Cliquez sur un problème pour le marquer comme réglé."),
  ],
};


/* ------------------------------------------------------------------------------------------------
 * The full guide: preparing a school from nothing, page by page, every action in order.
 * ---------------------------------------------------------------------------------------------- */

type PartDef = { id: string; title: string; path: string; steps: Omit<TourStep, "part" | "partId">[] };
const C = (target: string | undefined, icon: LucideIcon, title: string, body: string) =>
  ({ target, icon, title, body, ifMissing: "center" as const });

export const SETUP_PARTS: PartDef[] = [
  {
    id: "profil",
    title: "1. La fiche de l’école",
    path: "/ecole/parametres",
    steps: [
      C(undefined, Rocket, "Préparer l’école, pas à pas", "On vous emmène sur chaque page et on vous montre quoi faire.\n« Faire maintenant » : vous le faites tout de suite. « Suivant » : on continue."),
      C("settings-form", Settings, "Remplir la fiche", "Ici, vous pouvez écrire le nom de l’école, sa ville et son téléphone."),
      C("settings-save", Save, "Enregistrer", "Cliquez ici pour garder ce que vous avez écrit."),
      C("settings-logo", ImagePlus, "Ajouter le logo", "Ici, vous pouvez ajouter le logo de l’école. Il sera en haut des bulletins."),
      C("settings-head", UserCog, "Qui signe les bulletins", "Ici, vous pouvez écrire qui signe les bulletins. Par exemple : Le Directeur, M. Ouédraogo."),
      C("settings-bulletin-save", Save, "Enregistrer", "Cliquez ici pour garder la signature."),
    ],
  },
  {
    id: "annee",
    title: "2. L’année",
    path: "/annees",
    steps: [
      { ...C("year-create", CalendarPlus, "Créer l’année", "Ici, vous pouvez créer l’année scolaire. Par exemple : 2026-2027."), fallback: { target: "year-card", body: "Ici, votre année scolaire. Elle est déjà créée." } },
      C("year-dates", CalendarDays, "Vérifier les dates", "La rentrée ou la fin de l’année change ? Changez les dates ici."),
      C("trimester-dates", CalendarRange, "Dates des Trimestres", "Ici, vous pouvez mettre le début et la fin de chaque Trimestre."),
    ],
  },
  {
    id: "classes",
    title: "3. Les classes",
    path: "/classes",
    steps: [
      C("classes-list", CheckCircle2, "Cocher les classes", "Ici, vous pouvez cocher les classes de votre école. Vous avez deux 6ème ? « + Section » ajoute la 6ème B."),
      C("classes-custom", Plus, "Un nom spécial ?", "Votre classe n’est pas dans la liste ? Créez-la ici."),
      { ...C("classes-create", Save, "Créer", "Cliquez ici pour créer les classes cochées."), fallback: { target: "classes-list", body: "Cochez une classe : le bouton « Créer » apparaîtra en bas." } },
    ],
  },
  {
    id: "matieres",
    title: "4. Les matières",
    path: "/matieres",
    steps: [
      C("matieres-list", CheckCircle2, "Cocher les matières", "Ici, vous pouvez cocher les matières enseignées dans votre école."),
      C("matieres-custom", Plus, "Une autre matière ?", "Votre matière n’est pas dans la liste ? Créez-la ici. Par exemple : Mooré."),
      { ...C("matieres-add", Save, "Ajouter", "Cliquez ici pour ajouter les matières cochées."), fallback: { target: "matieres-list", body: "Cochez une matière : le bouton « Ajouter » apparaîtra en bas." } },
    ],
  },
  {
    id: "programmes",
    title: "5. Les coefficients",
    path: "/programmes",
    steps: [
      { ...C("prog-fill", Wand2, "Mettre les coefficients", "Cliquez ici : on met les coefficients habituels dans toutes vos classes."), ifMissing: "skip" },
      C("prog-cell", LayoutGrid, "Changer un coefficient", "Un coefficient est faux ? Cliquez sur la case et tapez le bon chiffre."),
      C("prog-col-tools", Copy, "Copier une classe", "Ici, vous pouvez copier les coefficients d’une classe vers une autre."),
      { ...C("prog-save", Save, "Enregistrer", "Cliquez ici pour garder vos changements."), fallback: { target: "prog-cell", body: "Changez une case : le bouton « Enregistrer » apparaîtra en bas." } },
    ],
  },
  {
    id: "enseignants",
    title: "6. Les enseignants",
    path: "/enseignants",
    steps: [
      C("teachers-new", UserPlus, "Ajouter un enseignant", "Ici, vous pouvez créer un enseignant."),
      C("list-table", KeyRound, "Les identifiants", "Ici, vos enseignants. Cochez-les pour imprimer leurs identifiants de connexion."),
    ],
  },
  {
    id: "affectations",
    title: "7. Qui enseigne quoi",
    path: "/affectations",
    steps: [
      C("aff-cell", Link2, "Choisir l’enseignant", "Ici, vous pouvez choisir qui enseigne cette matière dans cette classe."),
      C("aff-row", Users, "Plusieurs classes d’un coup", "Un enseignant a plusieurs classes ? Cliquez sur la matière pour les lui donner d’un coup."),
      { ...C("aff-save", Save, "Enregistrer", "Cliquez ici pour garder vos changements."), fallback: { target: "aff-cell", body: "Choisissez un enseignant : le bouton « Enregistrer » apparaîtra en bas." } },
    ],
  },
  {
    id: "eleves",
    title: "8. Les élèves",
    path: "/eleves",
    steps: [
      C("students-import", Upload, "Importer un fichier Excel", "Vous avez la liste de vos élèves dans un fichier Excel ? Importez-la ici, tous d’un coup."),
      C("students-new", UserPlus, "Ajouter un élève", "Ici, vous pouvez ajouter un élève à la fois."),
      { ...C("students-noclass", Filter, "Élèves sans classe", "Ici, les élèves qui n’ont pas de classe. Cochez-les pour leur en donner une."), ifMissing: "skip" },
      C("students-passwords", Download, "Mots de passe", "Ici, vous pouvez imprimer les mots de passe des élèves pour les leur donner."),
    ],
  },
  {
    id: "parents",
    title: "9. Les parents",
    path: "/parents",
    steps: [
      C("parents-new", UserPlus, "Ajouter un parent", "Ici, vous pouvez créer un parent et vous lui ajoutez ses enfants."),
      C("parents-sheets", FileText, "Fiches famille", "Ici, vous pouvez imprimer une fiche par famille avec ses identifiants, à donner aux parents."),
    ],
  },
  {
    id: "emploi",
    title: "10. Les emplois du temps",
    path: "/emplois-du-temps",
    steps: [
      C("edt-add", Plus, "Ajouter un cours", "Ici, vous pouvez ajouter un cours : le jour, l’heure et la matière."),
      C("edt-grid", CalendarDays, "Modifier un cours", "Cliquez sur un cours pour le changer ou le retirer."),
      { ...C("edt-copy", Copy, "Copier une semaine", "Les 6ème A et 6ème B ont le même emploi du temps ? Copiez-le ici."), fallback: { target: "edt-mode", body: "Choisissez une classe qui a déjà ses cours : le bouton « Copier » apparaîtra." } },
      C("edt-mode", LayoutGrid, "Voir par enseignant ou salle", "Ici, vous pouvez voir la semaine d’un enseignant ou d’une salle."),
    ],
  },
  {
    id: "routine",
    title: "11. Pendant l’année",
    path: "/ecole",
    steps: [
      C("home-todo", ListChecks, "Chaque jour : « À faire »", "Ici, ce que vous avez à faire. Cliquez sur une ligne pour le faire."),
      { ...C("today-calls", ClipboardCheck, "Les appels", "Ici, vous pouvez voir si les enseignants ont fait l’appel."), path: "/presences-ecole" },
      { ...C("exam-tabs", CheckCircle2, "Confirmer les examens", "Ici, vous pouvez confirmer les examens des enseignants. Sinon, les élèves ne les voient pas."), path: "/devoirs-ecole" },
      { ...C("grid-table", BarChart3, "Vérifier les notes", "Ici, vous pouvez voir si toutes les notes sont saisies. Orange ou rouge : il en manque."), path: "/suivi-notes" },
      { ...C("bul-pick", FileText, "Imprimer les bulletins", "Ici, vous pouvez imprimer les bulletins de la classe."), path: "/bulletins" },
      { ...C("trimester-close", Lock, "Clôturer le Trimestre", "Après les bulletins, cliquez ici. Les notes ne pourront plus changer."), path: "/annees", fallback: { target: "year-trimesters", body: "Le bouton « Clôturer » apparaîtra ici, après les bulletins." } },
      { ...C(undefined, Sparkles, "C’est prêt", "Votre école est prête. Pour revoir une page : « Visite guidée », en haut de la page."), path: "/ecole/configuration" },
    ],
  },
];

const SETUP_GUIDE: Tour = {
  id: "school_admin:guide@3",
  steps: SETUP_PARTS.flatMap((p) =>
    p.steps.map((s) => ({ path: p.path, ...s, part: p.title, partId: p.id })),
  ),
};

/** A setup part as a page tour (without the guide's opening and closing words). */
function partTour(id: string, lead: TourStep[] = []): TourStep[] {
  const part = SETUP_PARTS.find((p) => p.id === id)!;
  return [...lead, ...part.steps.filter((s) => s.target).map((s) => ({ ...s, ifMissing: "skip" as const }))];
}

// the setup pages' own tours are their part of the guide, word for word
Object.assign(SCHOOL_ADMIN, {
  "/ecole/parametres": partTour("profil"),
  "/annees": [
    ...partTour("annee"),
    S("year-timeline", CalendarDays, "Où en est l’année", "Ici, vous pouvez voir où vous en êtes dans l’année. Le trait rouge : aujourd’hui."),
    S("trimester-close", Lock, "Clôturer un Trimestre", "Après les bulletins, cliquez ici. Les notes ne pourront plus changer."),
    S("year-rentree", Rocket, "La rentrée", "En fin d’année, cliquez ici pour préparer l’année suivante."),
    S("year-all", ListChecks, "Toutes les années", "Ici, toutes vos années scolaires."),
  ],
  "/classes": partTour("classes", [S("section-tabs", LayoutGrid, "Quatre pages, dans l’ordre", "Ces 4 pages se font dans l’ordre : classes, matières, coefficients, puis qui enseigne quoi.")]),
  "/matieres": partTour("matieres"),
  "/programmes": partTour("programmes"),
  "/enseignants": [...partTour("enseignants"), S("list-filters", Filter, "Chercher", "Ici, vous pouvez chercher un enseignant par son nom.")],
  "/affectations": partTour("affectations"),
  "/eleves": [...partTour("eleves"), S("list-filters", Filter, "Chercher", "Ici, vous pouvez chercher un élève, ou vous choisissez une classe."), S("list-table", MousePointerClick, "La fiche d’un élève", "Cliquez sur un élève pour voir sa fiche.")],
  "/parents": [...partTour("parents"), S("list-table", MousePointerClick, "La fiche d’un parent", "Cliquez sur un parent pour voir sa fiche.")],
  "/emplois-du-temps": partTour("emploi"),
});
/** Teachers: one tour per page, in the same plain words (« Ici, vous… »). */
const TEACHER: Record<string, TourStep[]> = {
  "/tableau-de-bord": [
    S(undefined, Sparkles, "Bienvenue", "On vous montre cette page en une minute. Pour la revoir : « Visite guidée », en haut."),
    S("sidebar", Menu, "Le menu", "Ici, vous pouvez aller sur toutes vos pages : classes, notes, appel, messages."),
    S("day-now", PlayCircle, "Maintenant", "Ici, ce qui compte maintenant : votre cours en ce moment, le prochain, ou ce qu’il reste à faire aujourd’hui."),
    S("day-lessons", CalendarDays, "Votre journée", "Ici, tous vos cours d’aujourd’hui. Pour chaque cours : l’appel, puis le cahier de textes."),
    S("day-catchup", ListChecks, "À rattraper", "Ici, ce que vous n’avez pas fini les jours d’avant. Cliquez pour le faire."),
  ],
  "/a-faire": [
    S("todo-lessons", ClipboardCheck, "Vos cours à compléter", "Ici, chaque cours où il manque l’appel ou le cahier. Cliquez sur le bouton pour le faire."),
    S("todo-notes", PencilLine, "Notes à saisir", "Ici, les interrogations où il manque des notes. Cliquez sur « Saisir »."),
  ],
  "/mes-classes": [
    S("banner-stats", BarChart3, "Vos chiffres", "Ici, vos classes, vos élèves et la moyenne dans votre matière."),
    S("class-cards", Users, "Vos classes", "Ici, chaque classe. Cliquez sur « Évaluations », « Appel » ou « Élèves » pour y aller."),
  ],
  "/mes-eleves": [
    S("class-pick", LayoutGrid, "Choisir une classe", "Ici, vous pouvez choisir une classe. « Toutes » : tous vos élèves."),
    S("students-search", Search, "Chercher", "Ici, vous pouvez chercher un élève par son nom."),
  ],
  "/exercices-maison": [
    S("class-pick", LayoutGrid, "Choisir une classe", "Ici, vous pouvez choisir la classe."),
    S("homework-new", Plus, "Donner un exercice", "Ici, vous pouvez donner un exercice à faire à la maison. Les élèves et les parents le voient."),
  ],
  "/devoirs": [
    S("class-pick", LayoutGrid, "Choisir une classe", "Ici, vous pouvez choisir la classe. Le chiffre orange : les notes qui manquent."),
    S("eval-new", Plus, "Nouvelle évaluation", "Ici, vous pouvez créer une interrogation ou un examen. Ensuite, vous mettez les notes."),
  ],
  "/mon-emploi-du-temps": [
    S("banner-actions", Download, "Télécharger", "Ici, vous pouvez télécharger votre emploi du temps en PDF pour l’imprimer."),
    S("edt-grid", CalendarDays, "Votre semaine", "Ici, tous vos cours de la semaine. Cliquez sur un cours pour l’ouvrir."),
  ],
  "/presences": [
    S("appel-day", CalendarDays, "Le jour", "Ici, vous pouvez choisir le jour de l’appel. Par défaut : aujourd’hui."),
    S("appel-list", ClipboardCheck, "Faire l’appel", "Ici, vos cours du jour. Cliquez sur « Faire l’appel » et cochez les absents."),
  ],
};

// bump when the texts change, so every tour is shown once more
const TOURS_VERSION = 3;

/** The full setup guide of a role, if it has one. */
export function guideFor(role: AppRole | null | undefined): Tour | null {
  return role === "school_admin" ? SETUP_GUIDE : null;
}

const TOURS: Partial<Record<AppRole, Record<string, TourStep[]>>> = { school_admin: SCHOOL_ADMIN, teacher: TEACHER };

function matches(pattern: string, path: string) {
  const a = pattern.split("/");
  const b = path.replace(/\/+$/, "").split("/");
  return a.length === b.length && a.every((seg, i) => seg === "*" || seg === b[i]);
}

/** The tour of a page for a role, if there is one. */
export function findTour(role: AppRole | null | undefined, path: string): Tour | null {
  const byPath = role ? TOURS[role] : undefined;
  if (!byPath) return null;
  const key = Object.keys(byPath).find((k) => !k.includes("*") && matches(k, path)) ?? Object.keys(byPath).find((k) => matches(k, path));
  return key ? { id: `${role}:${key}@${TOURS_VERSION}`, steps: byPath[key] } : null;
}
