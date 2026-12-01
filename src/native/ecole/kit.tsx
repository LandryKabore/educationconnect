import type { ReactNode } from "react";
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
