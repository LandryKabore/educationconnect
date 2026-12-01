import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { HOME_CARD, INK, MUTED } from "@/native/eleve/kit";
import { coachTarget } from "@/native/common/CoachMarks";

/** Colours of TeacherHomeView (light) with their dark-mode classes. */
export const TONE = {
  emerald: "text-[#059669] bg-[#ecfdf5] dark:text-emerald-300 dark:bg-emerald-500/15",
  amber: "text-[#b45309] bg-[#fffbeb] dark:text-amber-300 dark:bg-amber-500/15",
  sky: "text-[#075985] bg-[#e0f2fe] dark:text-sky-300 dark:bg-sky-500/15",
  slate: "text-[#64748b] bg-[#f1f5f9] dark:text-slate-300 dark:bg-white/[0.06]",
  brand: "text-[#0f766e] bg-[#f0fdfa] dark:text-teal-300 dark:bg-teal-500/15",
  rose: "text-[#be123c] bg-[#fff1f2] dark:text-rose-300 dark:bg-rose-500/15",
} as const;
export type ToneName = keyof typeof TONE;

export const EMERALD = "#059669";
export const AMBER = "#b45309";
export const AMBER_DOT = "#f59e0b";
export const ROSE = "#be123c";

/** Where each iOS destination lives on Android (the full web screens keep every feature). */
export const go = {
  appel: (classId: string, subjectId?: string | null, date?: string | null) => {
    const p = new URLSearchParams();
    if (date) p.set("date", date);
    if (subjectId) p.set("matiere", subjectId);
    const q = p.toString();
    return `/classes/${classId}/presences${q ? `?${q}` : ""}`;
  },
  cahier: (classId: string, subjectId: string, date: string) =>
    `/cahier-de-textes?${new URLSearchParams({ date, classe: classId, matiere: subjectId }).toString()}`,
  classHub: (classId: string) => `/classes/${classId}`,
  grades: (classId: string, evalId: string) => `/classes/${classId}/notes/${evalId}`,
  lesson: (slotId: string, date: string) => `/cours/${slotId}?date=${date}`,
};

/** White-on-teal stat tile (bannerTile / stat of the teacher banners). */
export function Tile({ label, value, hint, to, unit }: { label: string; value: ReactNode; hint: string; to?: string; unit?: string }) {
  const body = (
    <>
      <p className="truncate text-[10px] font-semibold uppercase tracking-[0.6px] text-white/70">{label}</p>
      <p className="mt-1 flex items-baseline gap-px truncate text-[22px] font-bold tabular-nums leading-tight text-white">
        {value}
        {unit ? <span className="text-[12px] font-semibold text-white/70">{unit}</span> : null}
      </p>
      <p className="mt-1 truncate text-[11px] text-white/80">{hint}</p>
    </>
  );
  const cls = "block min-w-0 flex-1 rounded-[6px] border border-white/15 bg-white/10 p-3 text-left";
  return to ? (
    <Link to={to} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Tag({ tone, icon, children }: { tone: ToneName; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-[5px] text-[11px] font-bold uppercase tracking-[0.6px] [&>svg]:h-3 [&>svg]:w-3", TONE[tone])}>
      {icon}
      {children}
    </span>
  );
}

/** 36 pt icon tile + headline + caption + trailing (cardHeader). */
export function CardHeader({ icon, tone, title, subtitle, trailing }: { icon: ReactNode; tone: ToneName; title: string; subtitle: string; trailing?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] [&>svg]:h-4 [&>svg]:w-4", TONE[tone])}>{icon}</span>
      <div className="min-w-0 flex-1">
        <h2 className={cn("text-[17px] font-semibold leading-tight", INK)}>{title}</h2>
        <p className={cn("text-[12px]", MUTED)}>{subtitle}</p>
      </div>
      {trailing}
    </div>
  );
}

export function Card({ children, className, coach, ...rest }: { children: ReactNode; className?: string; coach?: string; "data-push"?: string }) {
  return (
    <section className={cn(HOME_CARD, className)} {...(coach ? coachTarget(coach) : {})} {...rest}>
      {children}
    </section>
  );
}

/** « EN COURS » 10 pt badge. */
export function LiveBadge({ text = "EN COURS" }: { text?: string }) {
  return <span className="rounded-[3px] bg-[#059669] px-[5px] py-[2px] text-[10px] font-bold leading-none text-white">{text}</span>;
}

/** Horizontal class chips (dot + class + subjects + count) of Mes élèves / Exercices / Évaluations. */
export function ClassChip({
  on,
  dot,
  label,
  sub,
  count,
  countTone = "teal",
  icon,
  onClick,
}: {
  on: boolean;
  dot?: string;
  label: string;
  sub?: string;
  count?: number;
  countTone?: "teal" | "amber" | "plain";
  icon?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "flex min-h-[44px] shrink-0 items-center gap-2 rounded-[6px] border px-3 py-1.5 text-left",
        on
          ? "border-[#0f766e] bg-[#0f766e] text-white"
          : "border-[#e2e8f0] bg-white text-[#0f172a] dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100",
      )}
    >
      {dot ? <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot }} /> : icon}
      <span className="min-w-0">
        <span className="block max-w-[11rem] truncate text-[15px] font-semibold leading-tight">{label}</span>
        {sub ? <span className={cn("block max-w-[11rem] truncate text-[10px]", on ? "text-white/80" : MUTED)}>{sub}</span> : null}
      </span>
      {count != null && (count > 0 || countTone === "plain") ? (
        <span
          className={cn(
            "rounded-[6px] px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
            on ? "bg-white/20 text-white" : countTone === "amber" ? TONE.amber : countTone === "plain" ? TONE.slate : TONE.brand,
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

/** Small segmented control inside a card (À venir / Passés, trimestres). */
export function MiniSegments<T extends string>({ items, value, onChange, coach }: { items: { value: T; label: string; count: number }[]; value: T; onChange: (v: T) => void; coach?: string }) {
  return (
    <div className="flex gap-0.5 overflow-x-auto rounded-[6px] bg-[#f1f5f9] p-0.5 dark:bg-white/[0.06]" role="tablist" {...(coach ? coachTarget(coach) : {})}>
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(it.value)}
            className={cn(
              "flex min-h-[36px] flex-1 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[4px] px-3 text-[12px] font-semibold",
              on ? "bg-white text-[#0f172a] shadow-sm dark:bg-[var(--surface)] dark:text-slate-100" : MUTED,
            )}
          >
            {it.label}
            <span className={cn("rounded-[3px] px-1 text-[11px] font-bold tabular-nums", on ? TONE.brand : "text-[#94a3b8]")}>{it.count}</span>
          </button>
        );
      })}
    </div>
  );
}

export const plural = (n: number, word: string, pl = `${word}s`) => `${n} ${n > 1 ? pl : word}`;

export function Spinner() {
  return (
    <div className="flex min-h-[240px] items-center justify-center" aria-label="Chargement en cours">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-teal-200 border-t-[#0f766e]" />
    </div>
  );
}

export function ErrorText({ text }: { text?: string | null }) {
  return text ? <p className="text-[15px] text-[#d4372e]">{text}</p> : null;
}

export function EmptyNote({ text }: { text: string }) {
  return <div className={cn(HOME_CARD, "px-4 py-7 text-center text-[15px]", MUTED)}>{text}</div>;
}
