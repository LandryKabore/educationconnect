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
  /** when the element is not on the page: skip the step (default) or show the bubble in the middle */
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
    S(undefined, Sparkles, "Bienvenue", "Une minute pour découvrir cette page. « Visite guidée » la remontre."),
    S("sidebar", Menu, "Le menu", "Toutes les pages de l’école, rangées par thème."),
    S("search", Search, "Rechercher", "Un élève, un parent, un enseignant ou une classe. Raccourci : Ctrl K."),
    S("home-banner", LayoutGrid, "Aujourd’hui", "Le Trimestre en cours et les chiffres du jour."),
    S("home-todo", ListChecks, "À faire", "Ce qui attend votre action. Chaque ligne a son bouton."),
    S("today-calls", ClipboardCheck, "Appels du jour", "Les cours dont l’appel est fait, en retard ou à venir."),
    S("today-repeated", Users, "Absences répétées", "Les élèves absents 3 jours ou plus. Touchez un nom pour le détail."),
    S("home-week", CalendarDays, "Cette semaine", "Les examens à venir et vos derniers messages."),
    S("home-shortcuts", MousePointerClick, "Raccourcis", "Les actions les plus fréquentes, en un clic."),
  ],
  "/presences-ecole": [
    S("today-calls", ClipboardCheck, "Appels du jour", "En retard = le cours a commencé sans appel."),
    S("today-repeated", Users, "Absences répétées", "Les élèves qui manquent souvent, à suivre avec les parents."),
    S("pres-filters", Filter, "Filtrer", "Choisissez les dates, la classe ou un élève."),
    S("pres-stats", BarChart3, "Les chiffres", "Présence, absences et retards de la période."),
    S("pres-list", CheckCircle2, "Justifier", "Cochez des absences et justifiez-les ensemble."),
  ],
  "/cahier-ecole": [
    S("banner-actions", Filter, "Période et classe", "Choisissez les jours et la classe à vérifier."),
    S("cahier-table", BookOpenCheck, "Qui remplit le cahier", "Une case vide = un cahier à relancer."),
  ],
  "/espace-classe-ecole": [
    S("banner-stats", MessagesSquare, "Espace classe", "Les élèves s’entraident par classe. Vous lisez tout."),
    S("espace-reports", Flag, "Signalements", "Masquez ou gardez les messages signalés."),
    S("espace-classes", Users, "Les classes", "Ouvrez une classe pour lire ses échanges."),
  ],
  "/devoirs-ecole": [
    S("banner-actions", FileText, "Créer un examen", "Un examen créé ici est visible tout de suite."),
    S("exam-tabs", CheckCircle2, "À confirmer", "Les examens des enseignants attendent votre accord avant d’être visibles."),
    S("exam-list", CalendarDays, "Jour par jour", "En orange : deux examens à la même heure."),
  ],
  "/compositions-ecole": [
    S("banner-actions", ClipboardList, "Nouvelle composition", "Une session de plusieurs jours et matières."),
    S("compo-tabs", CalendarRange, "Filtrer", "À venir, en cours ou passées."),
    S("compo-list", MousePointerClick, "Les sessions", "Ouvrez une session pour ses épreuves et horaires."),
  ],
  "/saisie-enseignant": [
    S("saisie-pick", PencilLine, "Saisir pour un enseignant", "Choisissez l’enseignant, sa classe et son devoir, puis saisissez les notes."),
  ],
  "/suivi-notes": [
    S("banner-actions", Filter, "Le Trimestre", "Choisissez le Trimestre à vérifier."),
    S("suivi-legend", CheckCircle2, "Les couleurs", "Vert : complet. Orange : notes manquantes. Rouge : aucune note."),
    S("grid-table", LayoutGrid, "La grille", "Survolez une case pour savoir qui doit saisir."),
  ],
  "/bulletins": [
    S("bul-pick", Filter, "Choisir", "Le Trimestre, puis la classe."),
    S("bul-list", FileText, "Aperçu ou PDF", "Un élève ou toute la classe d’un coup."),
    S(undefined, Lock, "Bulletins émis", "En bas de la page : les bulletins déjà téléchargés, à retrouver ou annuler."),
  ],
  "/statistiques": [
    S("banner-actions", FileSpreadsheet, "Exporter", "En Excel ou à imprimer."),
    S("banner", BarChart3, "L’école en chiffres", "Changez d’année en haut à droite."),
    S("stats-levels", GraduationCap, "Le détail", "Par niveau, par classe, âges et sorties."),
  ],
  "/messages": [
    S("msg-write", PenSquare, "Écrire", "À un parent, un enseignant, un élève ou une classe."),
    S("msg-list", MessageSquare, "Conversations", "Les non lues sont en gras."),
    S("msg-thread", MessagesSquare, "Répondre", "Vos messages partent au nom de l’Administration."),
  ],
  "/annonces": [
    S("msg-list", MessageSquare, "Les annonces", "Les informations officielles de l’école."),
    S("msg-thread", PenSquare, "Nouvelle annonce", "Choisissez qui la reçoit, écrivez, envoyez."),
  ],
  "/ecole/configuration": [
    S("banner", Rocket, "Mise en route", "Les étapes pour préparer l’année, dans l’ordre."),
    S("guide-start", PlayCircle, "Guide pas à pas", "Il ouvre chaque page et montre quoi faire."),
    S("setup-steps", ListChecks, "Les étapes", "« Montrer comment » lance le guide à cette étape."),
  ],
  "/classes/*": [
    S("banner", GraduationCap, "Une classe", "Ses élèves, son programme, son emploi du temps, ses notes."),
    S("banner-actions", UserPlus, "Ajouter des élèves", "Inscrire, importer, ou placer des élèves déjà inscrits."),
    S("class-tabs", LayoutGrid, "Les onglets", "Passez d’un sujet à l’autre."),
  ],
  "/annees/rentree": [
    S("rentree-step-1", CalendarRange, "1. La nouvelle année", "Son nom, ses dates, et ce qu’elle reprend."),
    S("rentree-step-2", Users, "2. Le passage", "Chaque classe passe à la suivante. Marquez qui redouble ou part."),
    S("rentree-step-3", Rocket, "3. Commencer", "Tous les élèves changent de classe en même temps."),
  ],
  "/signalements": [
    S("banner-stats", Flag, "Signalements", "Les problèmes envoyés avec le bouton Aide."),
    S("report-detail", MousePointerClick, "Traiter", "Changez le statut et ajoutez une note interne."),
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
      C(undefined, Rocket, "Préparer l’école, pas à pas", "Le guide ouvre chaque page et montre quoi faire.\n« Faire maintenant » : vous le faites. « Continuer » : étape suivante."),
      C("settings-form", Settings, "Remplir la fiche", "Nom, type, ville, téléphone, e-mail. Les champs * sont obligatoires."),
      C("settings-save", Save, "Enregistrer", "Touchez « Enregistrer » une fois la fiche remplie."),
      C("settings-logo", ImagePlus, "Ajouter le logo", "Il sera imprimé en haut des bulletins."),
      C("settings-head", UserCog, "Qui signe les bulletins", "Le titre (ex. Le Directeur) et le nom. L’aperçu à droite montre le résultat."),
      C("settings-bulletin-save", Save, "Enregistrer", "Touchez « Enregistrer » sous ces champs."),
    ],
  },
  {
    id: "annee",
    title: "2. L’année",
    path: "/annees",
    steps: [
      { ...C("year-create", CalendarPlus, "Créer l’année", "Touchez « Créer l’année » : son nom (ex. 2026-2027) et ses dates."), fallback: { target: "year-card", body: "Votre année existe déjà. Rien à faire ici." } },
      C("year-dates", CalendarDays, "Vérifier les dates", "« Dates de l’année » si la rentrée ou la fin change."),
      C("trimester-dates", CalendarRange, "Dates des Trimestres", "Sur chaque Trimestre, « Dates » : son début et sa fin."),
    ],
  },
  {
    id: "classes",
    title: "3. Les classes",
    path: "/classes",
    steps: [
      C("classes-list", CheckCircle2, "Cocher les classes", "Touchez une classe grise pour la cocher. « + Section » ajoute une lettre (6ème B, 6ème C…)."),
      C("classes-custom", Plus, "Un nom spécial ?", "« Classe personnalisée » (ex. 6ème Bilingue)."),
      { ...C("classes-create", Save, "Créer", "Touchez « Créer les classes » en bas de l’écran."), fallback: { target: "classes-list", body: "Cochez une classe : le bouton « Créer » apparaît en bas de l’écran." } },
    ],
  },
  {
    id: "matieres",
    title: "4. Les matières",
    path: "/matieres",
    steps: [
      C("matieres-list", CheckCircle2, "Cocher les matières", "Touchez une matière grise pour la cocher, ou « Tout cocher »."),
      C("matieres-custom", Plus, "Une autre matière ?", "« Matière personnalisée » (ex. Mooré)."),
      { ...C("matieres-add", Save, "Ajouter", "Touchez « Ajouter les matières » en bas de l’écran."), fallback: { target: "matieres-list", body: "Cochez une matière : le bouton « Ajouter » apparaît en bas de l’écran." } },
    ],
  },
  {
    id: "programmes",
    title: "5. Les coefficients",
    path: "/programmes",
    steps: [
      { ...C("prog-fill", Wand2, "Remplir en un clic", "Ce bouton met les matières et les coefficients habituels dans les classes vides."), fallback: { target: "prog-col-tools", body: "Vos classes ont déjà leurs matières. ✦ sous une classe la remplit à nouveau." } },
      C("prog-cell", LayoutGrid, "Changer un coefficient", "Touchez une case et tapez le chiffre. Case vide = matière non enseignée."),
      C("prog-col-tools", Copy, "Copier une classe", "⧉ sous une classe copie ses coefficients vers d’autres classes."),
      { ...C("prog-save", Save, "Enregistrer", "Touchez « Enregistrer » en bas de l’écran, puis confirmez."), fallback: { target: "prog-cell", body: "Changez une case : le bouton « Enregistrer » apparaît en bas de l’écran." } },
    ],
  },
  {
    id: "enseignants",
    title: "6. Les enseignants",
    path: "/enseignants",
    steps: [
      C("teachers-new", UserPlus, "Ajouter un enseignant", "Touchez « Nouvel enseignant » : nom et téléphone. Son identifiant est créé."),
      C("list-table", KeyRound, "Donner les identifiants", "Cochez des enseignants, puis « Identifiants (CSV) » pour les imprimer."),
    ],
  },
  {
    id: "affectations",
    title: "7. Qui enseigne quoi",
    path: "/affectations",
    steps: [
      C("aff-cell", Link2, "Choisir l’enseignant", "Touchez une case et choisissez qui enseigne cette matière dans cette classe."),
      C("aff-row", Users, "Plusieurs classes d’un coup", "Touchez le nom d’une matière pour donner plusieurs classes au même enseignant."),
      { ...C("aff-save", Save, "Enregistrer", "Touchez « Enregistrer » en bas de l’écran, puis confirmez."), fallback: { target: "aff-cell", body: "Choisissez un enseignant : le bouton « Enregistrer » apparaît en bas de l’écran." } },
    ],
  },
  {
    id: "eleves",
    title: "8. Les élèves",
    path: "/eleves",
    steps: [
      C("students-import", Upload, "Importer une liste", "« Importer » : remplissez le modèle Excel, une ligne par élève, puis envoyez-le."),
      C("students-new", UserPlus, "Ou un par un", "« Nouvel élève » inscrit un élève dans sa classe."),
      { ...C("students-noclass", Filter, "Élèves sans classe", "Cochez-les, puis choisissez leur classe dans la barre du bas."), fallback: { target: "list-filters", body: "Tous vos élèves ont une classe. Sinon : filtre Classe → « Sans classe »." } },
      C("students-passwords", Download, "Mots de passe", "Téléchargez la liste et distribuez-la aux élèves."),
    ],
  },
  {
    id: "parents",
    title: "9. Les parents",
    path: "/parents",
    steps: [
      C("parents-new", UserPlus, "Ajouter un parent", "« Nouveau parent » : nom, téléphone, puis ses enfants."),
      C("parents-sheets", FileText, "Fiches famille", "Un PDF par famille avec les identifiants, à remettre aux parents."),
    ],
  },
  {
    id: "emploi",
    title: "10. Les emplois du temps",
    path: "/emplois-du-temps",
    steps: [
      C("edt-add", Plus, "Ajouter un cours", "« Ajouter un créneau » : jour, heure, matière. Ou touchez une case vide."),
      C("edt-grid", CalendarDays, "Modifier un cours", "Touchez un cours pour le changer ou le retirer."),
      { ...C("edt-copy", Copy, "Copier une semaine", "Copie la semaine de cette classe vers les autres classes du niveau."), fallback: { target: "edt-mode", body: "Choisissez une classe qui a ses cours : « Copier vers d’autres classes » apparaît." } },
      C("edt-mode", LayoutGrid, "Voir par enseignant ou salle", "Pour vérifier la semaine de chacun. « PDF » pour imprimer."),
    ],
  },
  {
    id: "routine",
    title: "11. Pendant l’année",
    path: "/ecole",
    steps: [
      C("home-todo", ListChecks, "Chaque jour : « À faire »", "Ce qui attend votre action. Chaque ligne a son bouton."),
      { ...C("today-calls", ClipboardCheck, "Les appels", "Les enseignants font l’appel ; vous suivez et justifiez les absences."), path: "/presences-ecole" },
      { ...C("exam-tabs", CheckCircle2, "Confirmer les examens", "Les élèves ne voient un examen qu’après votre confirmation."), path: "/devoirs-ecole" },
      { ...C("grid-table", BarChart3, "Vérifier les notes", "Vert : complet. Orange ou rouge : des notes manquent."), path: "/suivi-notes" },
      { ...C("bul-pick", FileText, "Imprimer les bulletins", "Choisissez le Trimestre et la classe, puis le PDF."), path: "/bulletins" },
      { ...C("trimester-close", Lock, "Clôturer le Trimestre", "Après les bulletins : les notes sont verrouillées."), path: "/annees", fallback: { target: "year-trimesters", body: "« Clôturer » apparaît sur le Trimestre en cours, après les bulletins." } },
      { ...C(undefined, Sparkles, "C’est prêt", "Revoyez une étape avec « Montrer comment », ou une page avec « Visite guidée »."), path: "/ecole/configuration" },
    ],
  },
];

const SETUP_GUIDE: Tour = {
  id: "school_admin:guide@2",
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
    S("year-timeline", CalendarDays, "Où en est l’année", "Le trait rouge, c’est aujourd’hui."),
    S("trimester-close", Lock, "Clôturer un Trimestre", "Verrouille ses notes, après les bulletins."),
    S("year-rentree", Rocket, "La rentrée", "Prépare l’année suivante et fait passer les élèves."),
    S("year-all", ListChecks, "Toutes les années", "« Voir » montre une autre année."),
  ],
  "/classes": partTour("classes", [S("section-tabs", LayoutGrid, "Quatre pages, dans l’ordre", "Classes, matières, coefficients, puis qui enseigne quoi.")]),
  "/matieres": partTour("matieres"),
  "/programmes": partTour("programmes"),
  "/enseignants": [...partTour("enseignants"), S("list-filters", Filter, "Chercher", "Par nom ou téléphone.")],
  "/affectations": partTour("affectations"),
  "/eleves": [...partTour("eleves"), S("list-filters", Filter, "Chercher", "Par nom, identifiant ou classe."), S("list-table", MousePointerClick, "La fiche d’un élève", "Cliquez sur une ligne pour l’ouvrir.")],
  "/parents": [...partTour("parents"), S("list-table", MousePointerClick, "La fiche d’un parent", "Cliquez sur un parent pour l’ouvrir.")],
  "/emplois-du-temps": partTour("emploi"),
});
// tours that changed: shown again once
const VERSION: Record<string, number> = {
  "/ecole/parametres": 2, "/annees": 2, "/classes": 2, "/matieres": 2, "/programmes": 2,
  "/enseignants": 2, "/affectations": 2, "/eleves": 2, "/parents": 2, "/emplois-du-temps": 2, "/ecole/configuration": 2,
};

/** The full setup guide of a role, if it has one. */
export function guideFor(role: AppRole | null | undefined): Tour | null {
  return role === "school_admin" ? SETUP_GUIDE : null;
}

const TOURS: Partial<Record<AppRole, Record<string, TourStep[]>>> = { school_admin: SCHOOL_ADMIN };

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
  return key ? { id: `${role}:${key}@${VERSION[key] ?? 1}`, steps: byPath[key] } : null;
}
