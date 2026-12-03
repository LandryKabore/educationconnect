import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  BookText,
  Building2,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronRight,
  CircleUser,
  ClipboardList,
  CreditCard,
  FileText,
  LayoutGrid,
  ListChecks,
  ListTodo,
  LogOut,
  Mail,
  MailPlus,
  Megaphone,
  MessageSquareWarning,
  MessagesSquare,
  PenLine,
  Settings,
  SquareStack,
  Users,
  UsersRound,
  X,
  BookMarked,
  Baby,
  LayoutPanelTop,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { AppRole } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useNativeBack } from "@/lib/nativeBack";
import { EDU, T, TEAL_GRADIENT } from "./theme";
import { FasoStripe } from "./EduFormSheet";

/**
 * Side menu of the Android app = iOS SideDrawerView (same as the web sidebar): logo + close,
 * teal ID card (photo, name, role · school, Faso stripe) that opens Profil, sections with small
 * teal caps titles and a rule, items hanging off a thin line, red badges, « Déconnexion » at the bottom.
 */
export type NativeMenuItem = {
  /** iOS AppScreen raw value (dashboard, grades, messages…), used for badges and tests */
  screen: string;
  to: string;
  label: string;
  icon: ReactNode;
  /** parents: page of the selected child (/enfants/:id/<childPage>) */
  childPage?: string;
  /** active only on this exact path */
  exact?: boolean;
};

export type NativeMenuSection = { id: string; title?: string; items: NativeMenuItem[] };

const ic = (C: typeof Mail) => <C className="h-[17px] w-[17px]" strokeWidth={2.2} />;

const ITEM: Record<string, Omit<NativeMenuItem, "screen">> = {
  profile: { to: "/profil", label: "Profil", icon: ic(CircleUser) },
  messages: { to: "/messages", label: "Messages", icon: ic(Mail) },
  announcements: { to: "/annonces", label: "Annonces", icon: ic(Megaphone) },
  // super admin
  adminSchools: { to: "/admin/ecoles", label: "Écoles", icon: ic(Building2) },
  adminUsers: { to: "/admin/utilisateurs", label: "Utilisateurs", icon: ic(Users) },
  adminInvites: { to: "/admin/invitations", label: "Invitations", icon: ic(MailPlus) },
  adminReports: { to: "/admin/rapports", label: "Rapports", icon: ic(ChartNoAxesColumn) },
  adminBilling: { to: "/admin/abonnements", label: "Abonnements", icon: ic(CreditCard) },
  adminSettings: { to: "/admin/parametres", label: "Paramètres", icon: ic(Settings) },
  adminAudit: { to: "/admin/audit", label: "Journal d'audit", icon: ic(ClipboardList) },
  adminSuperAdmins: { to: "/admin/super-admins", label: "Super admins", icon: ic(Users) },
  signalements: { to: "/signalements", label: "Signalements", icon: ic(MessageSquareWarning) },
  // school admin
  schoolConfig: { to: "/ecole/configuration", label: "Configuration", icon: ic(Settings) },
  schoolTimetable: { to: "/emplois-du-temps", label: "Emplois du temps", icon: ic(CalendarDays) },
  schoolAttendance: { to: "/presences-ecole", label: "Présences", icon: ic(ListChecks) },
  schoolHomework: { to: "/devoirs-ecole", label: "Examens", icon: ic(FileText) },
  schoolCompositions: { to: "/compositions-ecole", label: "Compositions", icon: ic(BookText) },
  teacherEntry: { to: "/saisie-enseignant", label: "Saisie enseignant", icon: ic(PenLine) },
  bulletins: { to: "/bulletins", label: "Bulletins", icon: ic(ChartNoAxesColumn) },
  schoolCahier: { to: "/cahier-ecole", label: "Cahier de textes", icon: ic(BookOpen) },
  statistics: { to: "/statistiques", label: "Statistiques", icon: ic(ChartNoAxesColumn) },
  teachers: { to: "/enseignants", label: "Enseignants", icon: ic(Users) },
  students: { to: "/eleves", label: "Élèves", icon: ic(Users) },
  parents: { to: "/parents", label: "Parents", icon: ic(Baby) },
  schoolSettings: { to: "/ecole/parametres", label: "Paramètres école", icon: ic(Building2) },
  years: { to: "/annees", label: "Années scolaires", icon: ic(CalendarDays) },
  periods: { to: "/periodes", label: "Périodes et clôture", icon: ic(CalendarDays) },
  subjects: { to: "/matieres", label: "Matières", icon: ic(BookOpen) },
  classes: { to: "/classes", label: "Classes", icon: ic(LayoutPanelTop) },
  programmes: { to: "/programmes", label: "Programmes", icon: ic(SquareStack) },
  schoolClassSpace: { to: "/espace-classe-ecole", label: "Espace classe", icon: ic(MessagesSquare) },
  // teacher
  teacherTodo: { to: "/a-faire", label: "À faire", icon: ic(ListTodo) },
  teacherClasses: { to: "/mes-classes", label: "Mes classes", icon: ic(LayoutPanelTop) },
  teacherStudents: { to: "/mes-eleves", label: "Mes élèves", icon: ic(Users) },
  teacherExercises: { to: "/exercices-maison", label: "Exercices de maison", icon: ic(BookMarked) },
  teacherEvaluations: { to: "/devoirs", label: "Évaluations & notes", icon: ic(FileText) },
  teacherAttendance: { to: "/presences", label: "Appel", icon: ic(ListChecks) },
  // student
  cahier: { to: "/mon-cahier", label: "Cahier de textes", icon: ic(BookOpen) },
  exercises: { to: "/mes-exercices", label: "Exercices de maison", icon: ic(FileText) },
  compositions: { to: "/mes-compositions", label: "Compositions", icon: ic(BookText) },
  grades: { to: "/mes-notes", label: "Mes notes", icon: ic(BookOpen) },
  bulletin: { to: "/mon-bulletin", label: "Mon bulletin", icon: ic(ChartNoAxesColumn) },
  attendance: { to: "/mes-presences", label: "Mes présences", icon: ic(ListChecks) },
  timetable: { to: "/mon-emploi-du-temps", label: "Mon emploi du temps", icon: ic(CalendarDays) },
  myTeachers: { to: "/mes-profs", label: "Mes profs", icon: ic(UsersRound) },
  classSpace: { to: "/espace-classe", label: "Espace classe", icon: ic(MessagesSquare) },
  // parent (one child at a time)
  childNotes: { to: "/enfants/:child/notes", childPage: "notes", label: "Notes", icon: ic(BookOpen) },
  childAttendance: { to: "/enfants/:child/presences", childPage: "presences", label: "Présences", icon: ic(ListChecks) },
  childExams: { to: "/enfants/:child/devoirs", childPage: "devoirs", label: "Examens", icon: ic(FileText) },
  childExercises: { to: "/enfants/:child/exercices", childPage: "exercices", label: "Exercices", icon: ic(FileText) },
  childCompositions: { to: "/enfants/:child/compositions", childPage: "compositions", label: "Compositions", icon: ic(BookText) },
  childBulletin: { to: "/enfants/:child/bulletin", childPage: "bulletin", label: "Bulletins", icon: ic(ChartNoAxesColumn) },
  childTimetable: { to: "/enfants/:child/emploi-du-temps", childPage: "emploi-du-temps", label: "Emploi du temps", icon: ic(CalendarDays) },
  childCahier: { to: "/enfants/:child/cahier", childPage: "cahier", label: "Cahier de textes", icon: ic(BookOpen) },
};

function item(screen: string, role: AppRole | null): NativeMenuItem {
  if (screen === "dashboard") {
    const home = role === "school_admin" ? "/ecole" : role === "super_admin" ? "/admin" : "/tableau-de-bord";
    const label =
      role === "parent" || role === "student" ? "Accueil" : role === "teacher" ? "Ma journée" : role === "school_admin" ? "Mon école" : "Tableau de bord";
    return { screen, to: home, label, icon: ic(LayoutGrid), exact: true };
  }
  if (screen === "timetable" && role === "teacher") return { screen, ...ITEM.timetable!, label: "Emploi du temps" };
  return { screen, ...ITEM[screen]! };
}

/** The menu of each portal, in the iOS order (appNavSections). */
export function nativeMenuSections(role: AppRole | null, opts: { classSpaceOn?: boolean } = {}): NativeMenuSection[] {
  const s = (id: string, title: string | undefined, screens: string[]): NativeMenuSection => ({
    id,
    title,
    items: screens.filter((x) => opts.classSpaceOn || (x !== "classSpace" && x !== "schoolClassSpace")).map((x) => item(x, role)),
  });
  const account = s("compte", "Compte", ["profile"]);
  switch (role) {
    case "super_admin":
      return [
        s("main", undefined, ["dashboard", "adminSchools", "adminUsers", "adminInvites", "adminReports", "signalements", "adminBilling", "adminSettings", "adminAudit", "adminSuperAdmins"]),
        account,
      ];
    case "school_admin":
      return [
        s("ecole", undefined, ["dashboard", "schoolConfig"]),
        s("vie", "Vie scolaire", ["schoolTimetable", "schoolAttendance", "schoolHomework", "schoolCompositions", "teacherEntry", "bulletins", "schoolCahier", "statistics"]),
        s("personnes", "Personnes", ["teachers", "students", "parents"]),
        s("structure", "Structure", ["schoolSettings", "years", "periods", "signalements", "subjects", "classes", "programmes"]),
        s("com", "Communication", ["messages", "announcements", "schoolClassSpace"]),
        account,
      ];
    case "teacher":
      return [
        s("main", undefined, ["dashboard", "teacherTodo"]),
        s("ens", "Enseignement", ["teacherClasses", "teacherStudents", "teacherExercises", "teacherEvaluations"]),
        s("planning", "Planning", ["timetable", "teacherAttendance"]),
        s("com", "Communication", ["messages", "announcements"]),
        account,
      ];
    case "student":
      return [
        s("main", undefined, ["dashboard"]),
        s("travail", "Travail", ["cahier", "exercises", "compositions"]),
        s("resultats", "Résultats", ["grades", "bulletin", "attendance"]),
        s("classe", "Ma classe", ["timetable", "myTeachers", "classSpace"]),
        s("com", "Communication", ["messages", "announcements"]),
        account,
      ];
    case "parent":
      return [
        s("main", undefined, ["dashboard"]),
        s("enfants", "Mes enfants", ["childNotes", "childAttendance", "childExams", "childExercises", "childCompositions", "childBulletin", "childTimetable", "childCahier"]),
        s("com", "Communication", ["messages", "announcements"]),
        account,
      ];
    default:
      return [account];
  }
}

/** Whether a menu item is the current page. */
export function isMenuItemActive(it: NativeMenuItem, pathname: string) {
  if (it.childPage) return new RegExp(`^/enfants/[^/]+/${it.childPage}(/|$)`).test(pathname);
  if (it.exact) return pathname === it.to;
  return pathname === it.to || (it.to.length > 1 && pathname.startsWith(`${it.to}/`));
}

/** Title of the current page for the top bar (label of the matching menu item). */
export function nativeMenuTitle(sections: NativeMenuSection[], pathname: string): string | null {
  let best: NativeMenuItem | null = null;
  for (const it of sections.flatMap((s) => s.items)) {
    if (isMenuItemActive(it, pathname) && (!best || it.to.length > best.to.length)) best = it;
  }
  return best?.label ?? null;
}

export type NativeIdentity = {
  /** « Administration » for school admins (never their name) */
  name: string;
  /** « Élève · Lycée X » */
  roleLine: string;
  avatarUrl?: string | null;
  /** slate initials (administration) instead of the photo */
  admin?: boolean;
};

export function NativeSideMenu({
  open,
  onClose,
  sections,
  pathname,
  identity,
  badges = {},
  onSelect,
  onSignOut,
  topOffset = 0,
}: {
  open: boolean;
  onClose: () => void;
  sections: NativeMenuSection[];
  pathname: string;
  identity: NativeIdentity;
  /** count per screen (messages, announcements…) */
  badges?: Record<string, number | undefined>;
  onSelect: (item: NativeMenuItem) => void;
  onSignOut: () => void;
  /** support banner height */
  topOffset?: number;
}) {
  useNativeBack(onClose, open);
  const navRef = useRef<HTMLElement | null>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);

  const updateScrollFade = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    setHasMoreBelow(el.scrollHeight - el.clientHeight - el.scrollTop > 4);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(updateScrollFade);
    window.addEventListener("resize", updateScrollFade);
    return () => {
      document.body.style.overflow = prev;
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", updateScrollFade);
    };
  }, [open, sections, updateScrollFade]);
  const initials = identity.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  return (
    <>
      <button
        type="button"
        aria-label="Fermer le menu"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className={cn("fixed inset-0 z-40 bg-black/30 transition-opacity duration-300", open ? "opacity-100" : "pointer-events-none opacity-0")}
      />
      <aside
        aria-label="Menu"
        aria-hidden={!open}
        className={cn(
          "fixed bottom-0 left-0 z-50 flex w-[300px] max-w-[85vw] flex-col overflow-hidden overscroll-contain border-r border-[#e2e8f0] bg-white transition-transform duration-300 ease-out dark:border-[var(--border)] dark:bg-[var(--surface)]",
          open ? "translate-x-0 shadow-[8px_0_24px_rgba(0,0,0,0.18)]" : "pointer-events-none -translate-x-full",
        )}
        style={{ top: topOffset }}
      >
        <div className="flex shrink-0 items-center gap-3 px-4 pb-2 pt-2">
          <BrandLogo file="edufaso-logo-tight.png" className="h-9 w-auto max-w-[130px]" imgClassName="h-9" />
          <span className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le menu"
            className="flex h-10 w-10 items-center justify-center"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-[6px] bg-[#f5f7fa] dark:bg-[var(--surface-2)]">
              <X className={cn("h-[17px] w-[17px]", T.ink)} strokeWidth={2.4} />
            </span>
          </button>
        </div>

        {/* teal ID card → Profil */}
        <div className="shrink-0 px-3">
          <button
            type="button"
            data-coach="menu.profile"
            onClick={() => onSelect(item("profile", null))}
            aria-label={`Profil : ${identity.name}, ${identity.roleLine}`}
            className="relative block w-full overflow-hidden rounded-[6px] text-left shadow-[0_4px_8px_rgba(17,94,89,0.25)]"
            style={{ backgroundImage: TEAL_GRADIENT }}
          >
            <span aria-hidden className="absolute -right-10 -top-[50px] h-[130px] w-[130px] rounded-full bg-white/[0.07]" />
            <span className="relative flex items-center gap-3 px-[14px] py-2.5">
              {identity.avatarUrl && !identity.admin ? (
                <img src={identity.avatarUrl} alt="" className="h-[40px] w-[40px] shrink-0 rounded-[6px] border border-white/30 object-cover" />
              ) : (
                <span
                  className={cn(
                    "flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[6px] border border-white/30 text-[15px] font-bold",
                    identity.admin ? "bg-[#e2e8f0] text-[#334155]" : "bg-[#ccfbf1] text-[#115e59]",
                  )}
                >
                  {initials || "?"}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold text-white">{identity.name || "Mon compte"}</span>
                <span className="block truncate text-[12px] text-white/85">{identity.roleLine}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-white/70" strokeWidth={3} />
            </span>
            <FasoStripe height={4} />
          </button>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <nav
            ref={navRef}
            onScroll={updateScrollFade}
            className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 pb-6 pt-1.5 [contain:layout_paint]"
          >
            <div className="space-y-2">
              {sections.map((section) => (
                <div key={section.id} className="space-y-0.5">
                  {section.title ? (
                    <div className="flex items-center gap-2 px-1" role="heading" aria-level={2}>
                      <span className="text-[10px] font-extrabold uppercase tracking-[1.6px]" style={{ color: `${EDU.teal}d9` }}>
                        {section.title}
                      </span>
                      <span className="h-px flex-1 bg-[#e2e8f0] dark:bg-[var(--border)]" />
                    </div>
                  ) : null}
                  <div className={cn("space-y-0.5", section.title && "ml-2 border-l border-[#e2e8f0] pl-1.5 dark:border-[var(--border)]")}>
                    {section.items.map((it) => {
                      const active = isMenuItemActive(it, pathname);
                      const badge = badges[it.screen];
                      return (
                        <button
                          key={it.screen}
                          type="button"
                          onClick={() => onSelect(it)}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex min-h-[38px] w-full items-center gap-3 rounded-[6px] px-[10px] py-[6px] text-left",
                            active && "bg-[#f0fdfa] dark:bg-teal-950/40",
                          )}
                        >
                          <span className={cn("flex w-[22px] justify-center", active ? "text-[#0f766e] dark:text-teal-300" : "text-[#94a3b8]")}>{it.icon}</span>
                          <span
                            className={cn(
                              "min-w-0 flex-1 truncate text-[14.5px]",
                              active ? "font-bold text-[#115e59] dark:text-teal-200" : "font-semibold text-[#0f172a]/75 dark:text-slate-200",
                            )}
                          >
                            {it.label}
                          </span>
                          {badge && badge > 0 ? (
                            <span
                              className="flex h-5 min-w-5 items-center justify-center rounded-[6px] px-1 text-[11px] font-bold text-white"
                              style={{ backgroundColor: EDU.fasoRed }}
                            >
                              {badge > 99 ? "99+" : badge}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </nav>
          {hasMoreBelow ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-white to-transparent dark:from-[var(--surface)]"
            />
          ) : null}
        </div>

        <div className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-t border-[#e2e8f0] bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] dark:border-[var(--border)] dark:bg-[var(--surface)] dark:shadow-[0_-4px_12px_rgba(0,0,0,0.3)]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-[8px] px-2 py-2 text-[15px] font-semibold text-[#d4372e] dark:text-rose-400"
          >
            <LogOut className="h-[18px] w-[18px]" />
            Déconnexion
          </button>
          <ThemeToggle
            showLabel
            className="h-10 shrink-0 rounded-[8px] border-[#e2e8f0] bg-[#f8fafc] px-3 text-[13px] font-semibold text-[#0f172a] dark:border-[var(--border)] dark:bg-[var(--surface-2)] dark:text-slate-100"
          />
        </div>
      </aside>
    </>
  );
}
