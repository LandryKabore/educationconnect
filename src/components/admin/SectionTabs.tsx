import { NavLink } from "react-router-dom";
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
} as const;

/** The pages of one super admin menu group share this bar, so moving between them is one click. */
export function SectionTabs({ group }: { group: keyof typeof GROUPS }) {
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
