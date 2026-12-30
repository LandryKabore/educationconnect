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
} from "lucide-react";
import type { AppRole } from "@/lib/types";

/** One stop of a page tour: the element marked `data-tour={target}` (none = a centred message). */
export type TourStep = { target?: string; title: string; body: string; icon?: LucideIcon };
/** `id` carries a version: change it when a tour changes enough to be shown again. */
export type Tour = { id: string; steps: TourStep[] };

const S = (target: string | undefined, icon: LucideIcon, title: string, body: string): TourStep => ({ target, icon, title, body });

/** School administration: one tour per tab. Keys are paths; `*` stands for one path segment. */
const SCHOOL_ADMIN: Record<string, TourStep[]> = {
  "/ecole": [
    S(undefined, Sparkles, "Bienvenue dans l’administration", "En une minute, voici comment se lit cette page. Vous pourrez revoir chaque visite avec « Visite guidée » en haut de la page."),
    S("sidebar", Menu, "Le menu", "Toutes les pages de l’école, par thème : les personnes, la vie scolaire, les notes et examens, la communication et la configuration."),
    S("search", Search, "Rechercher", "Un élève, un parent, un enseignant ou une classe : tapez quelques lettres. Raccourci : Ctrl K."),
    S("home-banner", LayoutGrid, "Votre école aujourd’hui", "La date, le Trimestre en cours, et les chiffres du jour : élèves inscrits, enseignants, classes et absents."),
    S("home-todo", ListChecks, "À faire", "Ce qui demande votre attention, le plus urgent en premier. Chaque ligne a son bouton pour s’en occuper tout de suite."),
    S("today-calls", ClipboardCheck, "Appels d’aujourd’hui", "Les cours de la journée : appel fait, en retard ou à venir. Mis à jour toutes les deux minutes."),
    S("today-repeated", Users, "Absences répétées", "Les élèves absents trois jours ou plus sur 30 jours, sans justification. Touchez un nom pour voir ses absences et ses parents."),
    S("home-week", CalendarDays, "Cette semaine et messages", "Les examens et compositions des sept prochains jours, et vos derniers messages, les non lus en premier."),
    S("home-shortcuts", MousePointerClick, "Raccourcis", "Les actions les plus fréquentes : annonce, inscription, présences, suivi des notes, bulletins, paramètres."),
  ],
  "/eleves": [
    S("banner-actions", UserPlus, "Inscrire des élèves", "« Nouvel élève » pour un seul, « Importer » pour toute une liste Excel ou CSV : les comptes et mots de passe sont créés pour vous."),
    S("list-filters", Filter, "Chercher et filtrer", "Cherchez par nom, identifiant ou téléphone, et choisissez une classe. « Sans classe » montre les élèves à placer."),
    S("list-table", MousePointerClick, "La liste", "Cliquez sur une ligne pour ouvrir la fiche de l’élève. Cochez plusieurs élèves pour les affecter à une classe ou en changer d’un coup."),
  ],
  "/enseignants": [
    S("banner-actions", UserPlus, "Ajouter un enseignant", "« Nouvel enseignant » crée son compte. « Qui enseigne quoi » donne à chacun ses classes et ses matières."),
    S("list-filters", Filter, "Chercher", "Par nom ou téléphone."),
    S("list-table", MousePointerClick, "La liste", "Chaque ligne montre les classes et matières de l’enseignant. Cliquez dessus pour ouvrir sa fiche : identifiants, affectations, emploi du temps."),
  ],
  "/parents": [
    S("banner-actions", UserPlus, "Ajouter un parent", "Créez le compte d’un parent et reliez-le à ses enfants. Les fiches famille (PDF) donnent les identifiants à imprimer."),
    S("list-filters", Filter, "Chercher", "Par nom, téléphone ou nom de l’enfant."),
    S("list-table", MousePointerClick, "La liste", "Cliquez sur un parent pour voir ses enfants, ses identifiants et lui écrire."),
  ],
  "/presences-ecole": [
    S("today-calls", ClipboardCheck, "Appels d’aujourd’hui", "Quels cours ont leur appel, lesquels sont en retard. Un appel en retard veut dire qu’un cours a commencé sans appel."),
    S("today-repeated", Users, "Absences répétées", "Les élèves qui manquent souvent : à suivre avec leurs parents."),
    S("pres-filters", Filter, "Choisir la période", "Les dates, la classe, le statut (absent, en retard, excusé) ou un élève."),
    S("pres-stats", BarChart3, "Les chiffres de la période", "Taux de présence, absences, retards et absences justifiées."),
    S("pres-list", CheckCircle2, "Justifier en lot", "Cochez les absences et justifiez-les ensemble, avec un motif. Les parents voient la justification."),
  ],
  "/emplois-du-temps": [
    S("edt-mode", LayoutGrid, "Trois façons de voir", "Par classe, par enseignant ou par salle. Les conflits (un enseignant ou une salle à deux endroits) sont signalés."),
    S("banner-actions", CalendarDays, "Ajouter et imprimer", "« Ajouter un créneau », ou cliquez sur une case vide de la grille. « PDF » imprime l’emploi du temps choisi."),
    S(undefined, MousePointerClick, "Modifier un cours", "Cliquez sur un cours de la grille pour changer l’heure, la salle ou l’enseignant, ou pour le retirer."),
  ],
  "/cahier-ecole": [
    S("banner-actions", Filter, "Période et classe", "Les 7, 14 ou 30 derniers jours, pour toute l’école ou une classe."),
    S("cahier-table", BookOpenCheck, "Qui remplit le cahier", "Pour chaque classe et matière : les cours faits et ce que l’enseignant a écrit. Une case vide est un cahier à relancer."),
  ],
  "/espace-classe-ecole": [
    S("banner-stats", MessagesSquare, "Espace classe", "Les élèves du secondaire s’entraident par classe. Vous lisez tout et vous modérez."),
    S("espace-reports", Flag, "Signalements", "Les messages signalés par les élèves : masquez-les ou laissez-les, en un clic."),
    S("espace-classes", Users, "Les classes", "Ouvrez une classe pour lire ses questions, fiches et groupes."),
  ],
  "/devoirs-ecole": [
    S("banner-actions", FileText, "Créer un examen", "L’administration peut créer un examen pour une classe. Il est confirmé tout de suite et visible par les élèves."),
    S("exam-tabs", CheckCircle2, "À confirmer", "Les examens proposés par les enseignants attendent votre confirmation. Les élèves et les parents ne les voient qu’une fois confirmés."),
    S("exam-list", CalendarDays, "Jour par jour", "Les examens classés par date. Un conflit (deux examens à la même heure dans une classe) est signalé en orange."),
  ],
  "/compositions-ecole": [
    S("banner-actions", ClipboardList, "Nouvelle composition", "Une session de deux ou trois jours, avec plusieurs matières, planifiée par l’administration."),
    S("compo-tabs", CalendarRange, "À venir, en cours, passées", "Filtrez les sessions par moment."),
    S("compo-list", MousePointerClick, "Les sessions", "Ouvrez une session pour ses épreuves et ses horaires. « Copier vers d’autres classes » évite de tout ressaisir."),
  ],
  "/saisie-enseignant": [
    S("saisie-pick", PencilLine, "Saisir à la place d’un enseignant", "Quand un enseignant n’a pas de connexion : choisissez-le, puis sa classe et son devoir, et saisissez les notes. C’est noté dans l’historique."),
  ],
  "/suivi-notes": [
    S("banner-actions", Filter, "Le Trimestre", "Choisissez le Trimestre et l’année à vérifier."),
    S("suivi-legend", CheckCircle2, "Les couleurs", "Vert : notes complètes. Orange : des élèves sans note. Rouge : aucun devoir noté. « Seulement ce qui manque » garde les cases à régler."),
    S("grid-table", LayoutGrid, "Toutes les classes, toutes les matières", "Une ligne par matière, une colonne par classe. Survolez une case pour savoir qui doit saisir. Faites défiler vers la droite pour les autres classes."),
  ],
  "/bulletins": [
    S("bul-pick", Filter, "Choisir", "Le Trimestre (ou l’année), puis une classe. Le lien « suivi des notes » montre les classes prêtes."),
    S("bul-list", FileText, "Aperçu ou PDF", "Pour chaque élève : l’aperçu, ou le PDF officiel avec moyenne, rang, mention et QR code. Toute la classe se télécharge d’un coup."),
    S(undefined, Lock, "Bulletins émis", "Chaque bulletin téléchargé reçoit un code vérifiable. En bas de la page, retrouvez-les ou annulez un bulletin émis par erreur."),
  ],
  "/statistiques": [
    S("banner-actions", FileSpreadsheet, "Exporter", "Téléchargez les chiffres en Excel ou imprimez-les pour l’inspection."),
    S("banner", BarChart3, "L’école en chiffres", "Les effectifs de l’année choisie : élèves, filles et garçons, sorties de l’école. Changez d’année en haut à droite."),
    S("stats-levels", GraduationCap, "Par niveau et par classe", "Les effectifs détaillés, puis les âges des élèves et les sorties."),
  ],
  "/messages": [
    S("msg-write", PenSquare, "Écrire", "Écrivez à un parent, un enseignant, un élève ou toute une classe."),
    S("msg-list", MessageSquare, "Vos conversations", "Les non lues sont en gras. Cherchez une personne ou une classe en haut."),
    S("msg-thread", MessagesSquare, "La conversation", "Ouvrez une conversation pour la lire et répondre. Vos messages partent au nom de l’Administration."),
  ],
  "/annonces": [
    S("msg-list", MessageSquare, "Les annonces", "Les informations officielles de l’école : celles que vous avez envoyées et celles reçues."),
    S("msg-thread", PenSquare, "Nouvelle annonce", "Choisissez qui la reçoit (toute l’école, des classes, les parents, les enseignants), écrivez-la et envoyez. Chacun reçoit une notification."),
  ],
  "/ecole/configuration": [
    S("banner", Rocket, "Mise en route", "Les étapes pour préparer l’année, dans l’ordre. La barre montre où vous en êtes."),
    S("setup-steps", ListChecks, "Une étape à la fois", "Chaque étape dit ce qui manque et ouvre la bonne page. Elle passe au vert quand c’est fait."),
  ],
  "/classes": [
    S("section-tabs", LayoutGrid, "Classes et matières", "Quatre pages qui se suivent : les classes, les matières, les programmes (coefficients) et qui enseigne quoi."),
    S("classes-list", CheckCircle2, "Cocher les classes", "Cochez les niveaux et sections de l’année. « Classe personnalisée » pour un nom à part."),
  ],
  "/matieres": [
    S("section-tabs", LayoutGrid, "Classes et matières", "Après les classes : les matières enseignées dans l’école."),
    S("matieres-list", CheckCircle2, "Les matières", "Cochez celles de l’école. Leurs coefficients se règlent dans « Programmes »."),
  ],
  "/programmes": [
    S("section-tabs", LayoutGrid, "Programmes", "Ce que chaque classe étudie, et avec quel coefficient."),
    S("grid-table", LayoutGrid, "Une grille pour toute l’année", "Une ligne par matière, une colonne par classe. Tapez un coefficient dans une case ; une case vide veut dire « pas enseignée dans cette classe ». Faites défiler vers la droite."),
  ],
  "/affectations": [
    S("section-tabs", LayoutGrid, "Qui enseigne quoi", "Le dernier pas : un enseignant pour chaque matière de chaque classe."),
    S("grid-table", Users, "Une grille pour toute l’année", "Choisissez l’enseignant dans chaque case. Il voit aussitôt ses classes, ses élèves et son cahier de textes."),
  ],
  "/classes/*": [
    S("banner", GraduationCap, "La page d’une classe", "Tout sur une classe : ses élèves, son programme, son emploi du temps, ses présences et ses notes."),
    S("banner-actions", UserPlus, "Ajouter des élèves", "« Ajouter des élèves à cette classe » : en inscrire un, importer une liste, ou y placer des élèves déjà inscrits."),
    S("class-tabs", LayoutGrid, "Les onglets", "Passez d’un sujet à l’autre sans quitter la classe."),
  ],
  "/annees": [
    S("year-card", CalendarRange, "L’année", "Ses dates, et combien de jours il reste. « Dates de l’année » pour les changer."),
    S("year-timeline", CalendarDays, "Où en est l’année", "Les trois Trimestres sur une ligne ; le trait rouge, c’est aujourd’hui."),
    S("year-rentree", Rocket, "La rentrée", "À la fin de l’année : créez la suivante avec les mêmes classes, puis faites passer tous les élèves en une fois."),
    S("year-trimesters", Lock, "Clôturer un Trimestre", "Clôturer verrouille ses notes : plus personne ne peut les changer sans le rouvrir, avec une raison gardée dans le journal."),
    S("year-all", ListChecks, "Toutes les années", "Les années passées et à venir. Cliquez sur une année pour voir ses Trimestres."),
  ],
  "/annees/rentree": [
    S("rentree-step-1", CalendarRange, "1. La nouvelle année", "Son nom et ses dates, et ce qui suit : classes, coefficients, enseignants, emplois du temps. Les élèves ne bougent pas encore."),
    S("rentree-step-2", Users, "2. Le passage", "Chaque classe passe dans la suivante (6ème A → 5ème A). Ouvrez une classe pour marquer qui redouble ou qui quitte l’école. Vos choix sont gardés."),
    S("rentree-step-3", Rocket, "3. Commencer", "Quand tout est prêt : un clic, et tous les élèves changent de classe en même temps. Imprimez les bulletins de l’année avant."),
  ],
  "/ecole/parametres": [
    S("settings-bulletin", FileText, "Sur le bulletin", "Le logo de l’école, le chef d’établissement (titre et nom, à la signature) et la ligne sous le ministère."),
    S("settings-preview", Sparkles, "L’aperçu", "Le haut et le bas du bulletin, tels qu’ils seront imprimés. Il change pendant que vous tapez."),
    S("settings-form", Settings, "La fiche de l’école", "Nom, code, adresse et contacts : ils figurent aussi sur les bulletins et documents."),
  ],
  "/signalements": [
    S("banner-stats", Flag, "Signalements", "Les problèmes signalés par les utilisateurs de l’école, par le bouton « Aide »."),
    S("report-detail", MousePointerClick, "Traiter un signalement", "Lisez le message et la page concernée, changez le statut (vu, en cours, résolu) et gardez une note interne."),
  ],
};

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
  return key ? { id: `${role}:${key}@1`, steps: byPath[key] } : null;
}
