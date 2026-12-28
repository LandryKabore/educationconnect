import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";

const TABS: [string, string][] = [
  ["/admin/utilisateurs", "Utilisateurs"],
  ["/admin/invitations", "Invitations"],
  ["/admin/super-admins", "Super admins"],
];

/** The three « Personnes » pages share this bar, so moving between them is one click. */
export function PeopleTabs() {
  return (
    <nav className="mb-4 flex flex-wrap gap-2" aria-label="Personnes">
      {TABS.map(([to, label]) => (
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
