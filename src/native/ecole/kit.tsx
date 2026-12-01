import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronRight, Ellipsis, Hourglass, KeyRound, Link2, Search, SlidersHorizontal, XCircle } from "lucide-react";
import { copyToClipboard } from "@/lib/clipboard";
import { eduNotice } from "@/native/common/EduFormSheet";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn, personName } from "@/lib/utils";
import { coachTarget } from "@/native/common/CoachMarks";
import { T } from "@/native/common/theme";
import { gradeRank } from "@/native/enseignant/data";
import { classColor } from "@/native/enseignant/TeacherStudentsIOS";
import { frDate, frTime } from "@/native/eleve/kit";
import { HOME_CARD, INK, MUTED, TONES, type Tone } from "./ui";

/** Shared pieces of the iOS school-admin lists (filters card, banner button, sheet rows, school lookups). */

export const TIME_OPTIONS = Array.from({ length: 18 }, (_, i) => i + 6).flatMap((h) => [0, 15, 30, 45].map((m) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`));
/** « 7h – 9h30 » (iOS clockFr). */
export const slotFr = (start?: string | null, end?: string | null) => (start ? (end ? `${frTime(start)} – ${frTime(end)}` : frTime(start)) : null);
export const dayFr = (iso?: string | null, pattern = "EEE d MMM yyyy") => (iso ? frDate(iso.slice(0, 10), pattern).replace(/^./, (c) => c.toUpperCase()) : null);
export { classColor, gradeRank };

export type Opt = { value: string; label: string };
const SELECT = "min-h-11 max-w-[62%] truncate bg-transparent text-right text-[15px] font-medium text-[#0f766e] outline-none dark:text-teal-300";

/** White card of « Label ……… Picker » rows (iOS Form pickers of the filters). */
export function FilterCard({ rows, coach }: { rows: { label: string; value: string; onChange: (v: string) => void; options: Opt[] }[]; coach?: string }) {
  return (
    <section className={cn(HOME_CARD, "divide-y divide-[#e2e8f0] px-4 py-0.5 dark:divide-[var(--border)]")} {...(coach ? coachTarget(coach) : {})}>
      {rows.map((r) => (
        <label key={r.label} className="flex items-center justify-between gap-3">
          <span className={cn("text-[15px]", INK)}>{r.label}</span>
          <select className={SELECT} value={r.value} onChange={(e) => r.onChange(e.target.value)} aria-label={r.label}>
            {r.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
    </section>
  );
}

/** White button inside the teal banner (« Créer un examen », « Nouvel élève »…). */
export function BannerButton({ onClick, icon, children, disabled, coach }: { onClick: () => void; icon?: ReactNode; children: ReactNode; disabled?: boolean; coach?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] px-4 text-[15px] font-semibold disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4"
      // iOS keeps the white button in dark mode too (the global dark theme remaps bg-white)
      style={{ background: "#ffffff", color: "#0f766e" }}
      {...(coach ? coachTarget(coach) : {})}
    >
      {icon}
      {children}
    </button>
  );
}

export function Tag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-[6px] px-2 py-[3px] text-[12px] font-bold", TONES[tone])}>{children}</span>;
}

export function ActionButton({ primary, onClick, children, disabled, danger }: { primary?: boolean; danger?: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[6px] px-3 text-[12px] font-semibold disabled:opacity-50 [&>svg]:h-3.5 [&>svg]:w-3.5",
        primary
          ? "bg-[#0f766e] text-white"
          : danger
            ? "text-[#d4372e]"
            : "border border-[#cbd5e1] bg-white text-[#0f172a] dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100",
      )}
    >
      {children}
    </button>
  );
}

/** Class header of grouped lists: colour dot, name, count. */
export function GroupHeader({ id, name, count }: { id?: string; name: string; count: string }) {
  void id;
  return (
    <div className="flex items-center gap-2">
      <span className="h-2 w-2 rounded-full" style={{ background: classColor(name) }} />
      <h3 className={cn("text-[17px] font-semibold", INK)}>{name}</h3>
      <span className={cn("text-[12px]", MUTED)}>{count}</span>
    </div>
  );
}

// ---------------------------------------------------------------- sheet rows (inside EduSheetSection)

const rowCls = "flex min-h-[44px] items-center justify-between gap-3";
export const sheetInput = cn("min-h-[26px] w-full bg-transparent text-[17px] outline-none placeholder:text-[#94a3b8]", T.ink);

export function SelectRow({ label, value, onChange, options, disabled }: { label: string; value: string; onChange: (v: string) => void; options: Opt[]; disabled?: boolean }) {
  return (
    <label className={cn(rowCls, disabled && "opacity-50")}>
      <span className={cn("text-[17px]", T.ink)}>{label}</span>
      <select className={SELECT} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function InputRow({ placeholder, value, onChange, type = "text", multiline }: { placeholder: string; value: string; onChange: (v: string) => void; type?: string; multiline?: boolean }) {
  return multiline ? (
    <textarea className={cn(sheetInput, "min-h-[60px] resize-none")} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} aria-label={placeholder} />
  ) : (
    <input className={sheetInput} type={type} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} aria-label={placeholder} />
  );
}

export function DateRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className={rowCls}>
      <span className={cn("text-[17px]", T.ink)}>{label}</span>
      <input type="date" className="min-h-11 rounded-[6px] bg-[#f1f5f9] px-2 text-[15px] text-[#0f172a] outline-none dark:bg-white/[0.08] dark:text-slate-100" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export const timeOpts: Opt[] = TIME_OPTIONS.map((t) => ({ value: t, label: t }));

// ---------------------------------------------------------------- school lookups

export type SchoolClass = { id: string; name: string; grade_level: string | null; academic_year_id?: string | null };

export function useSchoolClasses() {
  const { schoolId } = useAuth();
  return useQuery({
    queryKey: ["ecole-ios", "classes", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase.from("classes").select("id, name, grade_level, academic_year_id").eq("school_id", schoolId!);
      if (error) throw error;
      return ((data ?? []) as SchoolClass[]).sort((a, b) => gradeRank(a.name, a.grade_level) - gradeRank(b.name, b.grade_level) || a.name.localeCompare(b.name, "fr", { numeric: true }));
    },
  });
}

export function useSchoolTeachers() {
  const { schoolId } = useAuth();
  return useQuery({
    queryKey: ["ecole-ios", "teachers", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data } = await supabase.from("roles_utilisateurs").select("profils(id, first_name, last_name)").eq("school_id", schoolId!).eq("role", "teacher").eq("active", true);
      type R = { profils: { id: string; first_name: string | null; last_name: string | null } | null };
      return ((data ?? []) as unknown as R[])
        .flatMap((r) => (r.profils ? [{ id: r.profils.id, name: personName(r.profils.first_name, r.profils.last_name) || "Enseignant" }] : []))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    },
  });
}

export function useSchoolSubjects() {
  const { schoolId } = useAuth();
  return useQuery({
    queryKey: ["ecole-ios", "subjects", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data } = await supabase.from("matieres").select("id, name").eq("school_id", schoolId!).order("name");
      return (data ?? []) as { id: string; name: string }[];
    },
  });
}

export type Assignment = { teacher_id: string; class_section_id: string; subject_id: string };
export function useSchoolAssignments(enabled = true) {
  const { schoolId } = useAuth();
  return useQuery({
    queryKey: ["ecole-ios", "assignments", schoolId],
    enabled: !!schoolId && enabled,
    queryFn: async () => {
      const { data } = await supabase.from("classes").select("id, affectations_enseignement(teacher_id, class_section_id, subject_id)").eq("school_id", schoolId!);
      return ((data ?? []) as unknown as { affectations_enseignement?: Assignment[] }[]).flatMap((c) => c.affectations_enseignement ?? []);
    },
  });
}

/** iOS search field (magnifier, clear button) used at the top of the filter cards. */
export function SearchRow({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="flex min-h-11 items-center gap-2 rounded-[10px] bg-[#f1f5f9] px-3 dark:bg-white/[0.08]">
      <Search className="h-4 w-4 shrink-0 text-[#94a3b8]" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoCapitalize="none"
        autoCorrect="off"
        className={cn("min-h-11 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#94a3b8]", INK)}
      />
      {value ? (
        <button type="button" aria-label="Effacer" onClick={() => onChange("")} className="flex h-8 w-8 items-center justify-center text-[#94a3b8]">
          <XCircle className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

/** « Label ……… Picker » row on its own (inside a custom filter card). */
export function PickerLine({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Opt[] }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className={cn("text-[15px]", INK)}>{label}</span>
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Android keeps 100 % of the web features: what iOS sends to the website (CSV/Excel import, exports, advanced
 * options) stays reachable in the app through the complete screen (`?vue=complete`, the web page in the school frame).
 */
export function FullViewLink({ children = "Import, export et options avancées" }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <Link to={`${pathname}?vue=complete`} className={cn(HOME_CARD, "flex min-h-11 items-center gap-2 px-4 py-3 text-[13px] font-semibold text-[#0f766e] dark:text-teal-300")}>
      <SlidersHorizontal className="h-4 w-4" />
      <span className="flex-1">{children}</span>
      <ChevronRight className="h-4 w-4 text-[#94a3b8]" />
    </Link>
  );
}

/** Initials avatar of the iOS people lists. */
export function Initials({ first, last }: { first?: string | null; last?: string | null }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ccfbf1] text-[12px] font-bold text-[#0f766e] dark:bg-teal-500/15 dark:text-teal-300">
      {`${(first ?? "").slice(0, 1)}${(last ?? "").slice(0, 1)}`.toUpperCase() || "?"}
    </span>
  );
}

/** Bottom bar for bulk actions (iOS safeAreaInset). */
export function BulkBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 space-y-2 border-t border-[#e2e8f0] bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur dark:border-[var(--border)] dark:bg-[var(--surface)]/95">
      {children}
    </div>
  );
}

/** iOS Toggle row inside a sheet section. */
export function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={cn("flex min-h-11 items-center justify-between text-[17px]", INK)}>
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn("relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors", checked ? "bg-[#0f766e]" : "bg-[#e2e8f0] dark:bg-white/15")}
      >
        <span className={cn("absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-[#ffffff] shadow transition-transform", checked ? "translate-x-[22px]" : "translate-x-[2px]")} />
      </button>
    </label>
  );
}

export type SchoolYear = { id: string; label: string; is_current: boolean; start_date: string; end_date: string };
/** School years, newest first (iOS fetchYears sorted by start date). */
export function useSchoolYears() {
  const { schoolId } = useAuth();
  return useQuery({
    queryKey: ["annees", schoolId, "ios"],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase.from("annees_scolaires").select("id, label, is_current, start_date, end_date").eq("school_id", schoolId!);
      if (error) throw error;
      return ((data ?? []) as SchoolYear[]).sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""));
    },
  });
}

/** Invalidate every list that depends on the school structure (classes, programme, setup, home). */
export function invalidateSchool(qc: { invalidateQueries: (f: { queryKey: unknown[] }) => unknown }, ...keys: string[]) {
  for (const k of ["ecole-ios", "school-setup", "ecole-home-ios", "classes", "classes-with-programme", ...keys]) void qc.invalidateQueries({ queryKey: [k] });
}

/** « Nouveau mot de passe » / « Lien oublié » (gerer-identifiant), shared by Enseignants and Parents like iOS manageCredential. */
export async function manageCredential(opts: { schoolId: string; userId: string; reset: boolean; who: string }) {
  const { data: ps } = await supabase.from("platform_settings").select("invite_site_url").limit(1).maybeSingle();
  const site = ((ps as { invite_site_url?: string | null } | null)?.invite_site_url || "https://edufaso.bf").replace(/\/+$/, "");
  const { data, error } = await supabase.functions.invoke("gerer-identifiant", {
    body: { action: opts.reset ? "reset_password" : "recovery_link", userId: opts.userId, schoolId: opts.schoolId, redirectTo: `${site}/premiere-connexion` },
  });
  if (error) throw error;
  const res = data as { error?: string; tempPassword?: string; username?: string; recoveryLink?: string };
  if (res.error) throw new Error(res.error);
  if (opts.reset && res.tempPassword) {
    await eduNotice("Nouveau mot de passe temporaire", `${res.username ?? ""}\n${res.tempPassword}`, `${res.username ?? ""}\n${res.tempPassword}`);
    return "reset" as const;
  }
  if (res.recoveryLink) {
    await copyToClipboard(res.recoveryLink);
    await eduNotice("Lien de réinitialisation copié", `Envoyez-le ${opts.who}.`, res.recoveryLink);
  }
  return "link" as const;
}

/** Row « ⋯ » menu (iOS Menu) with the two credential actions. */
export function CredentialMenu({ busy, open, onToggle, onAction }: { busy: boolean; open: boolean; onToggle: () => void; onAction: (reset: boolean) => void }) {
  return (
    <div className="relative">
      <button type="button" aria-label="Plus d’options" onClick={onToggle} className="flex h-9 w-9 items-center justify-center rounded-[6px] text-[#0f766e] dark:text-teal-300">
        {busy ? <Hourglass className="h-4 w-4" /> : <Ellipsis className="h-5 w-5" />}
      </button>
      {open ? (
        <div className="absolute right-0 top-10 z-30 w-56 overflow-hidden rounded-[12px] border border-[#e2e8f0] bg-white shadow-xl dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <button type="button" onClick={() => onAction(true)} className={cn("flex min-h-11 w-full items-center justify-between px-4 text-left text-[15px]", INK)}>
            Nouveau mot de passe <KeyRound className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => onAction(false)} className={cn("flex min-h-11 w-full items-center justify-between border-t border-[#e2e8f0] px-4 text-left text-[15px] dark:border-[var(--border)]", INK)}>
            Lien oublié <Link2 className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Username / temporary password tags of the iOS account rows. */
export function CredTags({ username, tempPassword }: { username: string; tempPassword?: string | null }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className="select-text rounded-[4px] bg-[#f1f5f9] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#64748b] dark:bg-white/[0.08] dark:text-slate-300">{username}</span>
      {tempPassword ? <span className="select-text rounded-[4px] bg-[#fffbeb] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#b45309] dark:bg-amber-500/15 dark:text-amber-300">{tempPassword}</span> : null}
    </div>
  );
}
