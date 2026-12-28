import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_HOME, ROLE_LABELS } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * For people with more than one role or school (admin of two schools, a teacher who is also a parent…):
 * the sidebar shows which « espace » is open and lets them change it. The choice is remembered.
 */
export function SpaceSwitcher({ onDone }: { onDone?: () => void }) {
  const { spaces, activeSpaceKey, switchSpace, schools, supportSchoolId } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  if (spaces.length < 2 || supportSchoolId) return null;

  const label = (s: (typeof spaces)[number]) => {
    const school = s.schoolId && (s.role === "school_admin" || s.role === "teacher") ? schools.find((x) => x.id === s.schoolId)?.name : null;
    const role = s.role === "school_admin" ? "Administration" : ROLE_LABELS[s.role];
    return school ? `${role} · ${school}` : role;
  };
  const current = spaces.find((s) => s.key === activeSpaceKey) ?? spaces[0];

  return (
    <div className="mx-3 mt-2 shrink-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-left text-sm transition hover:border-brand-300 dark:border-[var(--border)] dark:bg-[var(--surface-2)]"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">Espace · {spaces.length}</span>
          <span className="block truncate font-semibold text-slate-800 dark:text-slate-100">{label(current)}</span>
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
      {open ? (
        <ul className="mt-1 overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {spaces.map((s) => {
            const active = s.key === current.key;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (active) return;
                    qc.clear();
                    switchSpace(s.key);
                    navigate(ROLE_HOME[s.role], { replace: true });
                    onDone?.();
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800",
                    active ? "font-semibold text-brand-800 dark:text-brand-100" : "text-slate-700 dark:text-slate-200",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{label(s)}</span>
                  {active ? <Check className="h-4 w-4 shrink-0" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
