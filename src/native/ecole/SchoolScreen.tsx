import { useLocation } from "react-router-dom";
import { useEffect, useRef, type ReactNode, type ComponentType, Suspense } from "react";
import { BarChart3, BookOpen, Calendar, CircleHelp, ClipboardList, FileText, Flag, LayoutGrid, List, ListFilter, Plus, Search, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { isNativeApp } from "@/lib/platform";
import { useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { focusIds, pushHighlight, usePushFocus, type PushFocus } from "@/native/common/push";
import { SchoolBanner } from "./ui";

/**
 * Android: the school-admin screens whose forms stay the full web screens (every feature kept) get the
 * iOS chrome — teal banner (title, subtitle, « ? »), the screen's guided tour in « vous » (same keys,
 * steps and texts as iOS) and the push focus (scroll to + highlight the item a notification points at).
 * On the web the page is rendered unchanged.
 */
type Step = CoachMarkStep & { at?: string };
type Screen = {
  title: string | ((ctx: { school: string }) => string);
  subtitle: string | ((ctx: { school: string }) => string);
  titleSize?: number;
  tour: string;
  steps: Step[];
  push?: { kinds: string[]; refs: string[] };
};

const HELP = (id: string): Step => ({ id, icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." });
const FILTERS = "select, [role=tablist], input[type=search]";
const NEW = "btn:^\\s*(\\+\\s*)?(Nouve|Ajouter|Créer|Planifier)";
const LIST = "ul, table, ol, [role=list]";

export const SCHOOL_SCREENS: Record<string, Screen> = {
  presences: {
    title: "Présences",
    subtitle: "Passez en revue les absences et justifiez-les en lot.",
    tour: "presences-ecole",
    push: { kinds: ["bilan"], refs: [] },
    steps: [
      { id: "pe.filters", at: FILTERS, icon: <ListFilter />, title: "Filtres", message: "Choisissez la période, la classe, la matière et le statut. Par défaut : les absences à justifier des 30 derniers jours." },
      { id: "pe.kpi", at: ".grid", icon: <BarChart3 />, title: "Sur la période", message: "Le taux de présence, les absences à justifier, les retards et les absences déjà justifiées." },
      { id: "pe.list", at: LIST, icon: <List />, title: "Justifier", message: "« Justifier » une absence avec son motif, ou « Sélectionner » pour en justifier plusieurs d’un coup." },
      HELP("pe.help"),
    ],
  },
  bulletins: {
    title: "Bulletins",
    subtitle: "Recherchez un élève (toutes classes, ou filtrez par classe), puis téléchargez le PDF.",
    tour: "bulletins-ecole",
    push: { kinds: ["periode"], refs: [] },
    steps: [
      { id: "bu.search", at: "input", icon: <Search />, title: "Trouver un élève", message: "Cherchez par nom, prénom ou matricule, dans toutes les classes ou une seule." },
      { id: "bu.list", at: LIST, icon: <FileText />, title: "Le bulletin", message: "Touchez un élève : son bulletin par Trimestre ou pour l’année, tel que le voient l’élève et ses parents, avec le PDF officiel." },
      HELP("bu.help"),
    ],
  },
  classes: {
    title: "Classes",
    subtitle: "Créez les classes de l’année — le programme se fait à l’étape suivante.",
    tour: "classes-ecole",
    steps: [
      { id: "cl.catalog", at: "section, .grid", icon: <LayoutGrid />, title: "Créer les classes", message: "Choisissez l’année, cochez les classes (ou toute une catégorie), puis « Ajouter ». Une classe déjà créée apparaît en vert." },
      { id: "cl.list", at: LIST, icon: <List />, title: "Classes de l’année", message: "Le programme se règle ensuite dans « Programmes ». Une classe se retire avec votre mot de passe." },
      HELP("cl.help"),
    ],
  },
  compositions: {
    title: "Compositions",
    subtitle: "Sessions multi-matières sur 2–3 jours — planifiées par l’administration.",
    tour: "compositions-ecole",
    steps: [
      { id: "co.new", at: NEW, icon: <Plus />, title: "Nouvelle composition", message: "Une session sur 2–3 jours pour une classe : chaque matière du programme devient une épreuve, avec son enseignant, sa date et son horaire." },
      { id: "co.list", at: LIST, icon: <List />, title: "Les sessions", message: "Par classe : la période, les dates et les épreuves. Pendant ces jours, les cours de la classe sont suspendus." },
      HELP("co.help"),
    ],
  },
  examens: {
    title: "Examens",
    subtitle: "Créez un examen pour une classe, ou confirmez ceux proposés par les enseignants.",
    tour: "examens-ecole",
    push: { kinds: ["aconfirmer"], refs: ["eval-a", "eval"] },
    steps: [
      { id: "ex.filters", at: FILTERS, icon: <ListFilter />, title: "Statut et classe", message: "À venir, passés, en attente de confirmation, confirmés ou tous ; pour toutes les classes ou une seule." },
      { id: "ex.list", at: "[data-push]", icon: <FileText />, title: "Confirmer", message: "Les examens proposés par les enseignants ne sont visibles des élèves qu’une fois confirmés. Touchez « Confirmer la date »." },
      { id: "ex.new", at: NEW, icon: <Plus />, title: "Créer un examen", message: "Un examen créé ici est confirmé tout de suite. Un seul examen par jour et par classe." },
      HELP("ex.help"),
    ],
  },
  parents: {
    title: "Parents",
    subtitle: "Comptes, identifiants et liaison avec les élèves.",
    tour: "parents-ecole",
    steps: [
      { id: "pa.new", at: NEW, icon: <Plus />, title: "Nouveau parent", message: "Créez le compte d’un parent et liez-le à son enfant : l’identifiant et le mot de passe temporaire s’affichent." },
      { id: "pa.list", at: LIST, icon: <Users />, title: "Les parents", message: "Pour chaque parent : ses enfants, son identifiant et son mot de passe temporaire tant qu’il ne l’a pas changé. « ⋯ » pour un nouveau mot de passe ou un lien." },
      HELP("pa.help"),
    ],
  },
  periodes: {
    title: "Périodes et clôture",
    titleSize: 24,
    subtitle: "Clôturez un Trimestre pour verrouiller ses notes. Chaque modification de note est gardée dans l’historique.",
    tour: "periodes-ecole",
    steps: [
      { id: "pe.year", at: FILTERS, icon: <Calendar />, title: "Année scolaire", message: "Choisissez l’année : ses trois Trimestres s’affichent." },
      { id: "pe.list", at: LIST, icon: <List />, title: "Clôturer", message: "Clôturer un Trimestre verrouille ses notes : plus personne ne peut les modifier, sauf en le rouvrant avec une raison. Les dates servent à compter les absences de chaque bulletin." },
      HELP("pe.help"),
    ],
  },
  programmes: {
    title: "Programme par classe",
    titleSize: 24,
    subtitle: "Appliquez un modèle à plusieurs classes, ou ajustez une classe en particulier.",
    tour: "programmes-ecole",
    steps: [
      { id: "pg.templates", at: "section, .grid", icon: <LayoutGrid />, title: "Appliquer un modèle", message: "Choisissez un modèle (Primaire, Collège, Série…) : ses matières et coefficients sont proposés, cochez les classes puis « Appliquer »." },
      { id: "pg.adjust", at: LIST, icon: <ClipboardList />, title: "Ajuster une classe", message: "Corrigez un coefficient, ajoutez ou retirez une matière pour une classe en particulier." },
      HELP("pg.help"),
    ],
  },
  parametres: {
    title: "Paramètres de l’école",
    titleSize: 24,
    subtitle: "Ces informations apparaissent sur les bulletins et les documents de l’établissement.",
    tour: "parametres-ecole",
    steps: [
      { id: "pr.identity", at: "form, input", icon: <FileText />, title: "Identité", message: "Le nom, le code et le type d’établissement figurent sur chaque bulletin." },
      { id: "pr.save", at: "btn:Enregistrer", icon: <ClipboardList />, title: "Enregistrer", message: "Tous les champs marqués * sont nécessaires pour que l’étape « Profil de l’école » soit faite." },
      HELP("pr.help"),
    ],
  },
  signalements: {
    title: "Signalements",
    subtitle: "Problèmes signalés par les utilisateurs de votre école.",
    tour: "signalements",
    push: { kinds: ["signalement"], refs: ["sig"] },
    steps: [
      { id: "si.filter", at: FILTERS, icon: <ListFilter />, title: "À traiter", message: "Les signalements pas encore résolus, ou filtrez par statut." },
      { id: "si.list", at: "[data-push], " + LIST, icon: <Flag />, title: "Suivre", message: "Le message, la page et l’appareil de l’utilisateur. Changez le statut et ajoutez une note interne, puis « Enregistrer »." },
      HELP("si.help"),
    ],
  },
  statistiques: {
    title: "Statistiques annuelles",
    titleSize: 24,
    subtitle: ({ school }) => school || "École",
    tour: "statistiques-ecole",
    steps: [
      { id: "st.totals", at: ".grid", icon: <Users />, title: "Effectif", message: "Les élèves en classe, garçons et filles, et ceux sortis de l’école cette année." },
      { id: "st.levels", at: "table", icon: <BarChart3 />, title: "Par niveau et par classe", message: "Effectifs, taux de réussite indicatif (moyenne annuelle ≥ 10) et moyenne ; par classe, les absences et retards." },
      HELP("st.help"),
    ],
  },
  eleves: {
    title: "Élèves",
    subtitle: "Comptes, identifiants, anciens élèves.",
    tour: "eleves-ecole",
    steps: [
      { id: "el.new", at: NEW, icon: <Plus />, title: "Nouvel élève", message: "Créez le compte d’un élève dans sa classe : l’identifiant et le mot de passe temporaire s’affichent. L’import CSV / Excel se fait sur le site." },
      { id: "el.filters", at: FILTERS, icon: <ListFilter />, title: "Classe", message: "Toutes les classes, une classe, les élèves sans classe ou les anciens élèves. Cherchez par nom ou matricule." },
      { id: "el.list", at: LIST, icon: <Users />, title: "Fiche élève", message: "Touchez un élève pour ouvrir sa fiche. Pour les élèves sans classe : « Sélectionner », puis affectez-les à une classe d’un coup." },
      HELP("el.help"),
    ],
  },
  matieres: {
    title: "Matières",
    subtitle: "Catalogue de l’école — le programme se règle ensuite dans chaque classe.",
    tour: "matieres-ecole",
    steps: [
      { id: "ma.catalog", at: "section, .grid", icon: <BookOpen />, title: "Catalogue national", message: "Cochez les matières enseignées dans l’école (ou toute une catégorie), puis « Ajouter au catalogue »." },
      { id: "ma.list", at: LIST, icon: <List />, title: "Matières de l’école", message: "Le programme et les coefficients se règlent ensuite dans chaque classe (« Programmes »). Touchez une matière pour la renommer." },
      HELP("ma.help"),
    ],
  },
  saisie: {
    title: "Saisie pour un enseignant",
    titleSize: 24,
    subtitle: "Quand un professeur n’a pas de connexion, l’administration peut saisir à sa place.",
    tour: "saisie-enseignant",
    steps: [
      { id: "se.teacher", at: "select", icon: <Users />, title: "L’enseignant", message: "Choisissez le professeur qui n’a pas de connexion : les saisies sont enregistrées à son nom." },
      { id: "se.classes", at: LIST + ", .grid", icon: <ClipboardList />, title: "Par classe", message: "Pour chacune de ses classes : faites l’appel ou saisissez ses évaluations et ses notes." },
      HELP("se.help"),
    ],
  },
  enseignants: {
    title: "Enseignants",
    subtitle: "Comptes, identifiants et affectations par enseignant.",
    tour: "enseignants-ecole",
    steps: [
      { id: "en.new", at: NEW, icon: <Plus />, title: "Nouvel enseignant", message: "Créez le compte : l’identifiant et le mot de passe temporaire s’affichent, à donner à l’enseignant." },
      { id: "en.list", at: LIST, icon: <Users />, title: "Les comptes", message: "Pour chaque enseignant : son identifiant, son mot de passe temporaire tant qu’il ne l’a pas changé, et ses classes. « Affecter » ajoute des classes et matières ; « ⋯ » pour un nouveau mot de passe ou un lien." },
      HELP("en.help"),
    ],
  },
  edt: {
    title: "Emplois du temps",
    subtitle: "Lundi à samedi · touchez un cours pour le modifier.",
    tour: "emplois-du-temps-ecole",
    steps: [
      { id: "edtadm.mode", at: "[role=tablist], select", icon: <LayoutGrid />, title: "Classe, enseignant ou salle", message: "Voyez la semaine d’une classe, d’un enseignant ou d’une salle, puis choisissez laquelle juste en dessous." },
      { id: "edtadm.days", at: "table, .grid", icon: <Calendar />, title: "Choisir un jour", message: "Le chiffre indique le nombre de cours ; un point rouge signale un conflit ce jour-là." },
      { id: "edtadm.list", at: LIST + ", table", icon: <List />, title: "Les cours", message: "Touchez un cours pour le modifier ou le retirer. Les étiquettes rouges signalent un conflit : prof, salle ou classe déjà occupés." },
      { id: "edtadm.add", at: NEW, icon: <Plus />, title: "Ajouter un cours", message: "Choisissez la classe, la matière, l’enseignant affecté, le jour et l’horaire. Les conflits s’affichent avant d’enregistrer." },
      HELP("edtadm.help"),
    ],
  },
  annees: {
    title: "Années scolaires",
    subtitle: "Créez, modifiez ou définissez l’année courante.",
    tour: "annees-ecole",
    steps: [
      { id: "an.new", at: NEW, icon: <Plus />, title: "Nouvelle année", message: "Créez l’année scolaire avec ses dates de début et de fin. La première créée devient l’année courante." },
      { id: "an.list", at: LIST, icon: <Calendar />, title: "Année courante", message: "Les classes, notes et bulletins se rapportent à l’année courante. « Définir courante » pour en changer." },
      HELP("an.help"),
    ],
  },
};

/** Puts the tour's data-coach marks on the web screen's own filters / list / « Nouveau » button. */
function markTargets(root: HTMLElement, steps: Step[]) {
  for (const s of steps) {
    if (!s.at || root.querySelector(`[data-coach="${s.id}"]`)) continue;
    let el: Element | null = null;
    if (s.at.startsWith("btn:")) {
      const re = new RegExp(s.at.slice(4), "i");
      el = [...root.querySelectorAll("button, a")].find((b) => re.test(b.textContent ?? "")) ?? null;
    } else {
      try {
        el = root.querySelector(s.at);
      } catch {
        el = null;
      }
    }
    (el ?? root).setAttribute("data-coach", s.id);
  }
}

export function SchoolScreen({ id, children, native: Native }: { id: keyof typeof SCHOOL_SCREENS; children: ReactNode; native?: ComponentType }) {
  const { role } = useAuth();
  const { search } = useLocation();
  if (!isNativeApp() || role !== "school_admin") return <>{children}</>;
  // screen rewritten natively (iOS SwiftUI port); `?vue=complete` keeps the complete web screen reachable
  if (Native && new URLSearchParams(search).get("vue") !== "complete")
    return (
      <Suspense fallback={<div className="py-10 text-center text-[15px] text-[#64748b]">Chargement…</div>}>
        <Native />
      </Suspense>
    );
  return <NativeSchoolScreen id={id}>{children}</NativeSchoolScreen>;
}

function NativeSchoolScreen({ id, children }: { id: keyof typeof SCHOOL_SCREENS; children: ReactNode }) {
  const cfg = SCHOOL_SCREENS[id]!;
  const { schools, schoolId } = useAuth();
  const school = schools.find((s) => s.id === schoolId)?.name ?? schools[0]?.name ?? "";
  const root = useRef<HTMLDivElement>(null);
  const tour = useTabTour(cfg.tour, cfg.steps);

  // the web screen loads its data itself: mark its parts, then start the tour once
  useEffect(() => {
    let n = 0;
    const timer = window.setInterval(() => {
      n += 1;
      if (root.current) markTargets(root.current, cfg.steps.filter((s) => !s.id.endsWith(".help")));
      if (n === 4) tour.autoStartOnce();
      if (n >= 12) window.clearInterval(timer);
    }, 400);
    return () => window.clearInterval(timer);
  }, [cfg, tour]);

  const hi = usePushFocus(cfg.push?.kinds ?? [], !!cfg.push, (f: PushFocus) => {
    if (!cfg.push?.refs.length) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return null;
    }
    const ids = focusIds(f, ...cfg.push.refs);
    return ids.find((x) => document.querySelector(`[data-push="${CSS.escape(x)}"]`)) ?? ids[0] ?? null;
  });
  useEffect(() => {
    if (!hi) return;
    const el = document.querySelector<HTMLElement>(`[data-push="${CSS.escape(hi)}"]`);
    if (!el) return;
    const cls = pushHighlight(true).split(" ");
    el.classList.add(...cls);
    return () => el.classList.remove(...cls);
  }, [hi]);

  const ctx = { school };
  return (
    <div className="space-y-4 pb-8">
      <SchoolBanner
        title={typeof cfg.title === "function" ? cfg.title(ctx) : cfg.title}
        titleSize={cfg.titleSize}
        subtitle={typeof cfg.subtitle === "function" ? cfg.subtitle(ctx) : cfg.subtitle}
        onHelp={tour.start}
        helpCoach={cfg.steps[cfg.steps.length - 1]!.id}
      />
      {/* the web PageHeader title is already hidden in the app; its subtitle repeats the banner */}
      <div ref={root} className="[&_h1.native-hide-title+p]:hidden">
        {children}
      </div>
      {tour.overlay}
    </div>
  );
}
