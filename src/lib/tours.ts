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
    S("guide-start", PlayCircle, "Guide pas à pas", "Un guide vous emmène page par page et montre chaque bouton : fiche de l’école, année, classes, matières et coefficients, enseignants, qui enseigne quoi, élèves, parents, emplois du temps. « Montrer comment » sur une étape commence le guide à cet endroit."),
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
      C(undefined, Rocket, "Préparer l’école, de A à Z", "Ce guide vous mène page par page, dans l’ordre : la fiche de l’école, l’année, les classes, les matières et coefficients, les enseignants, qui enseigne quoi, les élèves, les parents et les emplois du temps.\n\nÀ chaque étape, « Faire maintenant » cache le guide pour que vous agissiez ; « Continuer le guide », en bas à droite, reprend où vous en étiez."),
      C("settings-form", Settings, "Les informations de l’école", "Remplissez le nom, le type d’établissement (primaire, post-primaire, lycée…), la région, la ville, l’adresse, le téléphone et l’e-mail. Les champs marqués * sont obligatoires : ils figurent sur les bulletins."),
      C("settings-save", Save, "Enregistrer la fiche", "« Enregistrer » garde la fiche. Tant que rien n’a changé, le bouton reste gris."),
      C("settings-logo", ImagePlus, "Le logo", "« Ajouter le logo » : une image PNG ou JPEG de l’écusson de l’école. Il est imprimé en haut de chaque bulletin. Sans logo, celui d’EduFaso est utilisé."),
      C("settings-head", UserCog, "Qui signe les bulletins", "Le titre au-dessus de la signature (Le Directeur, Le Proviseur, Le Chef d’établissement…), le nom de la personne, et la ligne « Sous le ministère » (ex. Direction régionale du Centre)."),
      C("settings-preview", Sparkles, "Vérifier sur l’aperçu", "Le haut et le bas du bulletin tels qu’ils seront imprimés. Puis « Enregistrer » sous ces champs."),
      C("settings-bulletin-save", Save, "Enregistrer le bulletin", "Ce bouton garde le logo, le titre, le nom et la ligne du ministère."),
    ],
  },
  {
    id: "annee",
    title: "2. L’année et les Trimestres",
    path: "/annees",
    steps: [
      { ...C("year-create", CalendarPlus, "Créer l’année scolaire", "Sans année, le bouton « Créer l’année » est ici : son nom (ex. 2026-2027), la date de rentrée et la date de fin. Elle devient l’année courante, et ses trois Trimestres sont préparés. Une année existe déjà ? Passez à la suite."), fallback: { target: "year-all", body: "Votre année existe déjà, donc « Créer l’année » n’apparaît pas. Pour une autre année : « Année vide » ici. Pour passer à l’année suivante avec les mêmes classes et faire passer les élèves : la carte « Rentrée » en fin d’année." } },
      C("year-card", CalendarRange, "L’année courante", "Ici, ses dates et les jours restants. Toutes les classes, absences et notes sont rangées dans cette année."),
      C("year-dates", CalendarDays, "Changer les dates de l’année", "« Dates de l’année » si la rentrée ou la fin bouge."),
      C("trimester-dates", CalendarRange, "Les dates de chaque Trimestre", "Sur chaque Trimestre, « Dates » : début et fin. Elles décident dans quel Trimestre tombe chaque note et chaque absence. Réglez les trois Trimestres."),
    ],
  },
  {
    id: "classes",
    title: "3. Les classes",
    path: "/classes",
    steps: [
      C("classes-list", CheckCircle2, "Cocher les classes", "Les niveaux de l’école sont rangés par cycle. Touchez une classe grise pour la cocher (ex. 6ème A). « + Section » ajoute une lettre au niveau (6ème B, 6ème C…). Une classe verte existe déjà : touchez-la pour l’ouvrir, × pour la retirer."),
      C("classes-custom", Plus, "Une classe au nom particulier", "« Classe personnalisée » pour un nom hors liste (ex. 6ème Bilingue) : choisissez son niveau pour qu’elle ait le bon programme."),
      { ...C("classes-create", Save, "Créer les classes cochées", "Dès qu’une classe est cochée, une barre apparaît en bas de l’écran : « Créer les N classes ». Rien n’est créé avant ce bouton."), fallback: { target: "classes-list", body: "Aucune classe n’est cochée pour l’instant, donc le bouton « Créer les N classes » n’est pas affiché. Touchez une classe grise : une barre apparaît en bas de l’écran avec ce bouton." } },
    ],
  },
  {
    id: "matieres",
    title: "4. Les matières",
    path: "/matieres",
    steps: [
      C("matieres-list", CheckCircle2, "Cocher les matières", "Les matières sont rangées par domaine. Touchez une matière grise pour la cocher, ou « Tout cocher » sur un domaine. Une matière verte est déjà dans l’école : touchez-la pour la renommer."),
      C("matieres-custom", Plus, "Une matière hors liste", "« Matière personnalisée » pour une matière propre à l’école (ex. Mooré, Informatique)."),
      { ...C("matieres-add", Save, "Ajouter les matières cochées", "Dès qu’une matière est cochée, une barre apparaît en bas de l’écran : « Ajouter les N matières »."), fallback: { target: "matieres-list", body: "Aucune matière n’est cochée pour l’instant, donc le bouton « Ajouter les N matières » n’est pas affiché. Touchez une matière grise : une barre apparaît en bas de l’écran avec ce bouton." } },
    ],
  },
  {
    id: "programmes",
    title: "5. Matières par classe et coefficients",
    path: "/programmes",
    steps: [
      { ...C("prog-fill", Wand2, "Remplir en un clic", "Quand des classes n’ont pas encore de matières, le bouton « Remplir les classes vides avec leur programme habituel » apparaît au-dessus de la grille : il met dans chaque classe ses matières et des coefficients courants pour son niveau."), fallback: { target: "prog-col-tools", body: "Toutes vos classes ont déjà leurs matières, donc le bouton « Remplir les classes vides… » n’apparaît pas. Pour une seule classe : ✦ sous son nom la remplit avec son programme habituel. Rien n’est enregistré avant « Enregistrer »." } },
      C("grid-table", LayoutGrid, "Régler un coefficient", "Une ligne par matière, une colonne par classe. Touchez une case et tapez le coefficient (ex. 4 en Français en 3ème). Videz une case : la matière n’est pas enseignée dans cette classe (elle affiche —). Faites défiler vers la droite pour les autres classes."),
      C("prog-col-tools", Copy, "Une classe à la fois", "Sous le nom de chaque classe : ✦ la remplit avec son programme habituel, ⧉ copie son programme vers d’autres classes (ex. 6ème A vers 6ème B, C, D)."),
      { ...C("prog-save", Save, "Enregistrer les coefficients", "Dès qu’une case change, une barre apparaît en bas de l’écran : « Enregistrer », puis vérifiez la liste des changements et confirmez. Comparez avec la grille officielle de votre ministère."), fallback: { target: "grid-table", body: "Aucun changement pour l’instant, donc pas de bouton « Enregistrer ». Changez une case : une barre apparaît en bas de l’écran avec « Enregistrer », puis vous confirmez la liste des changements." } },
    ],
  },
  {
    id: "enseignants",
    title: "6. Les enseignants",
    path: "/enseignants",
    steps: [
      C("teachers-new", UserPlus, "Créer un compte enseignant", "« Nouvel enseignant » : prénom, nom et téléphone. EduFaso crée son identifiant et un mot de passe temporaire, à lui remettre. Il choisit son propre mot de passe à la première connexion."),
      C("list-table", KeyRound, "Remettre les identifiants", "Cochez des enseignants puis « Identifiants (CSV) » pour la liste des identifiants et mots de passe temporaires. « Affecter » sur une ligne donne des classes à un enseignant."),
    ],
  },
  {
    id: "affectations",
    title: "7. Qui enseigne quoi",
    path: "/affectations",
    steps: [
      C("grid-table", Link2, "Un enseignant par case", "Une ligne par matière, une colonne par classe. Touchez une case pour choisir l’enseignant de cette matière dans cette classe. « Retirer l’enseignant » vide la case."),
      C("aff-row", Users, "Toute une ligne d’un coup", "Touchez le nom d’une matière : choisissez l’enseignant puis cochez ses classes (un niveau entier en un clic). Pratique pour « M. Traoré fait les Mathématiques de toutes les 6ème »."),
      { ...C("aff-save", Save, "Enregistrer", "Dès qu’une case change, une barre apparaît en bas de l’écran : « Enregistrer », puis confirmez. L’enseignant voit aussitôt ses classes, ses élèves et son cahier de textes."), fallback: { target: "grid-table", body: "Aucun changement pour l’instant, donc pas de bouton « Enregistrer ». Choisissez un enseignant dans une case : une barre apparaît en bas de l’écran avec « Enregistrer », puis vous confirmez." } },
    ],
  },
  {
    id: "eleves",
    title: "8. Les élèves",
    path: "/eleves",
    steps: [
      C("students-import", Upload, "Importer toute une liste", "« Importer » : téléchargez le modèle Excel, une ligne par élève (nom, prénom, date de naissance, sexe, classe…), puis choisissez le fichier. Vous voyez un aperçu avant de valider. Chaque élève reçoit son identifiant."),
      C("students-new", UserPlus, "Inscrire un élève", "« Nouvel élève » pour une inscription à la fois, directement dans sa classe."),
      { ...C("students-noclass", Filter, "Placer les élèves sans classe", "Quand des élèves n’ont pas de classe, un encadré orange les compte ici. Filtrez sur « Sans classe », cochez les élèves, choisissez la classe dans la barre du bas puis « Affecter »."), fallback: { target: "list-filters", body: "Tous vos élèves ont une classe, donc l’encadré orange n’apparaît pas. Si des élèves n’en ont pas : choisissez « Sans classe » dans le filtre Classe, cochez-les, puis leur classe dans la barre du bas et « Affecter »." } },
      C("students-passwords", Download, "Les mots de passe des élèves", "« Télécharger les mots de passe temporaires » : la liste à imprimer et à distribuer. Chaque élève choisit son mot de passe à la première connexion."),
    ],
  },
  {
    id: "parents",
    title: "9. Les parents",
    path: "/parents",
    steps: [
      C("parents-new", UserPlus, "Créer un compte parent", "« Nouveau parent » : nom et téléphone, puis cherchez et choisissez ses enfants. Un parent peut suivre plusieurs enfants."),
      C("parents-sheets", FileText, "Les fiches famille", "« Fiches famille (PDF) » : une page par famille, avec les identifiants du parent et de ses enfants, à remettre en main propre."),
    ],
  },
  {
    id: "emploi",
    title: "10. Les emplois du temps",
    path: "/emplois-du-temps",
    steps: [
      C("edt-add", Plus, "Ajouter un cours", "« Ajouter un créneau » : la classe, le jour, l’heure de début et de fin, la matière ; l’enseignant et la salle sont proposés. Ou touchez une case vide de la grille."),
      C("edt-grid", CalendarDays, "La semaine de la classe", "Touchez un cours pour le déplacer, le modifier ou le retirer. Un enseignant ou une salle à deux endroits à la fois est signalé."),
      { ...C("edt-copy", Copy, "Copier vers d’autres classes", "Quand la semaine d’une classe est prête, choisissez cette classe : « Copier vers d’autres classes » apparaît et reprend sa semaine pour les classes du même niveau. Changez ensuite les enseignants si besoin."), fallback: { target: "edt-mode", body: "« Copier vers d’autres classes » apparaît quand la vue « Classe » montre une classe qui a déjà ses cours : choisissez-la, puis copiez sa semaine vers les classes du même niveau." } },
      C("edt-mode", LayoutGrid, "Vérifier par enseignant et par salle", "Passez en vue « Enseignant » ou « Salle » pour voir la semaine de chacun. « PDF » imprime l’emploi du temps affiché."),
    ],
  },
  {
    id: "routine",
    title: "11. Pendant l’année",
    path: "/ecole",
    steps: [
      C("home-todo", ListChecks, "Chaque matin : « À faire »", "L’accueil liste ce qui attend : appels en retard, examens à confirmer, Trimestre à clôturer… Chaque ligne a son bouton."),
      { ...C("today-calls", ClipboardCheck, "Les appels", "Les enseignants font l’appel à chaque cours. Vous suivez ici et dans Présences, où vous justifiez les absences en lot."), path: "/presences-ecole" },
      { ...C("exam-tabs", CheckCircle2, "Confirmer les examens", "Les examens proposés par les enseignants attendent dans « À confirmer ». Élèves et parents ne les voient qu’après votre confirmation."), path: "/devoirs-ecole" },
      { ...C("grid-table", BarChart3, "Avant les bulletins", "Le suivi des notes montre, matière par matière, les classes complètes (vert) et ce qui manque (orange, rouge). Relancez les enseignants concernés."), path: "/suivi-notes" },
      { ...C("bul-pick", FileText, "Imprimer les bulletins", "Choisissez le Trimestre et la classe : aperçu, PDF de chaque élève ou de toute la classe, avec moyenne, rang et QR code de vérification."), path: "/bulletins" },
      { ...C("trimester-close", Lock, "Clôturer le Trimestre", "Une fois les bulletins imprimés : « Clôturer » verrouille les notes du Trimestre. À la fin de l’année, la carte « Rentrée » prépare l’année suivante."), path: "/annees" , fallback: { target: "year-trimesters", body: "« Clôturer » apparaît sur le Trimestre en cours ou terminé : il verrouille ses notes une fois les bulletins imprimés. À la fin de l’année, la carte « Rentrée » prépare l’année suivante." } },
      { ...C(undefined, Sparkles, "C’est prêt", "Votre école est en place. Revoyez une partie de ce guide depuis « Mise en route », ou la visite de n’importe quelle page avec « Visite guidée » en haut de la page ou le bouton Aide."), path: "/ecole/configuration" },
    ],
  },
];

const SETUP_GUIDE: Tour = {
  id: "school_admin:guide@1",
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
    S("year-timeline", CalendarDays, "Où en est l’année", "Les trois Trimestres sur une ligne ; le trait rouge, c’est aujourd’hui."),
    S("trimester-close", Lock, "Clôturer un Trimestre", "Clôturer verrouille ses notes : plus personne ne peut les changer sans le rouvrir, avec une raison gardée dans le journal."),
    S("year-rentree", Rocket, "La rentrée", "À la fin de l’année : créez la suivante avec les mêmes classes, puis faites passer tous les élèves en une fois."),
    S("year-all", ListChecks, "Toutes les années", "Les années passées et à venir. « Voir » montre leurs Trimestres."),
  ],
  "/classes": partTour("classes", [S("section-tabs", LayoutGrid, "Classes et matières", "Quatre pages qui se suivent : les classes, les matières, les programmes (coefficients) et qui enseigne quoi.")]),
  "/matieres": partTour("matieres"),
  "/programmes": partTour("programmes"),
  "/enseignants": [...partTour("enseignants"), S("list-filters", Filter, "Chercher", "Par nom ou téléphone.")],
  "/affectations": partTour("affectations"),
  "/eleves": [...partTour("eleves"), S("list-filters", Filter, "Chercher et filtrer", "Par nom, identifiant ou téléphone, et par classe."), S("list-table", MousePointerClick, "La fiche d’un élève", "Cliquez sur une ligne pour ouvrir sa fiche : parents, absences, notes, identifiants.")],
  "/parents": [...partTour("parents"), S("list-table", MousePointerClick, "La fiche d’un parent", "Cliquez sur un parent pour voir ses enfants, ses identifiants et lui écrire.")],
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
