import { NavLink } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

const GROUPS = {
  ecoles: {
    label: "Écoles",
    tabs: [
      ["/admin/ecoles", "Écoles"],
      ["/admin/abonnements", "Abonnements"],
      ["/admin/rapports", "Rapports"],
    ],
  },
  personnes: {
    label: "Personnes",
    tabs: [
      ["/admin/utilisateurs", "Utilisateurs"],
      ["/admin/invitations", "Invitations"],
      ["/admin/super-admins", "Super admins"],
    ],
  },
  plateforme: {
    label: "Plateforme",
    tabs: [
      ["/signalements", "Signalements"],
      ["/admin/versions", "Versions de l’app"],
      ["/admin/parametres", "Paramètres"],
      ["/admin/audit", "Journal d’audit"],
    ],
  },
  // the school's administration (and a super admin in support mode)
  gens: {
    label: "Personnes",
    tabs: [
      ["/eleves", "Élèves"],
      ["/enseignants", "Enseignants"],
      ["/parents", "Parents"],
    ],
  },
  vie: {
    label: "Vie scolaire",
    tabs: [
      ["/presences-ecole", "Présences"],
      ["/emplois-du-temps", "Emplois du temps"],
      ["/cahier-ecole", "Cahier de textes"],
      ["/espace-classe-ecole", "Espace classe"],
    ],
  },
  notes: {
    label: "Notes et examens",
    tabs: [
      ["/devoirs-ecole", "Examens"],
      ["/compositions-ecole", "Compositions"],
      ["/saisie-enseignant", "Saisie enseignant"],
      ["/suivi-notes", "Suivi des notes"],
      ["/bulletins", "Bulletins"],
      ["/statistiques", "Statistiques"],
    ],
  },
  structure: {
    label: "Classes et matières",
    tabs: [
      ["/classes", "Classes"],
      ["/matieres", "Matières"],
      ["/programmes", "Programmes"],
      ["/affectations", "Qui enseigne quoi"],
    ],
  },
  calendrier: {
    label: "Année et trimestres",
    tabs: [
      ["/annees", "Années scolaires"],
      ["/periodes", "Périodes et clôture"],
    ],
  },
} as const;

const SCHOOL_GROUPS = new Set(["gens", "vie", "notes", "structure", "calendrier"]);

/** The pages of one menu group share this bar, so moving between them is one click. */
export function SectionTabs({ group }: { group: keyof typeof GROUPS }) {
  const { role, supportSchoolId } = useAuth();
  const platform = role === "super_admin" && !supportSchoolId;
  const schoolSide = role === "school_admin" || (role === "super_admin" && !!supportSchoolId);
  // a page shared with other roles only shows the bar to the side it belongs to
  if (SCHOOL_GROUPS.has(group) ? !schoolSide : !platform) return null;
  const g = GROUPS[group];
  return (
    <nav className="mb-4 flex flex-wrap gap-2" aria-label={g.label}>
      {g.tabs.map(([to, label]) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) =>
            cn(
              "rounded-md border px-3 py-1.5 text-sm font-medium",
              isActive
                ? "border-brand-700 bg-brand-700 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-brand-500 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200",
            )
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
