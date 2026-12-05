import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { subjectSwatch } from "@/lib/subjectColors";
import { EDU, TEAL_GRADIENT } from "@/native/common/theme";
import { TourHelpButton, coachTarget } from "@/native/common/CoachMarks";

/**
 * Building blocks of the iOS student screens (StudentHomeView, ExamsBoardView, ExercisesBoardView,
 * StudentCompositionsView…): the teal banner with the Faso stripe, white cards, panels, segmented
 * pickers and the date helpers. Android only; every block has its dark-mode colours.
 */

export const C = {
  teal: EDU.teal,
  tealDark: EDU.tealDark,
  brand800: "#115e59",
  brand600: "#0d9488",
  brand50: "#f0fdfa",
  rose: "#e11d48",
  amber: "#d97706",
  emerald: "#059669",
  soft: "#f8fafc",
  track: "#f1f5f9",
  ink: EDU.ink,
  muted: EDU.muted,
  subtle: EDU.subtle,
  border: EDU.border,
  borderStrong: EDU.borderStrong,
  compoText: "#92400e",
  compoBg: "#fef3c7",
  skyText: "#075985",
  skyBg: "#e0f2fe",
  orange: "#ff9500",
} as const;

export const INK = "text-[#0f172a] dark:text-slate-100";
export const MUTED = "text-[#64748b] dark:text-slate-300";
export const SUBTLE = "text-[#94a3b8] dark:text-slate-400";
export const TEALT = "text-[#0f766e] dark:text-teal-300";
/** HomeCardStyle: white, 1 px border, radius 6, soft shadow. */
export const HOME_CARD =
  "rounded-[6px] border border-[#e2e8f0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05)] dark:border-[var(--border)] dark:bg-[var(--surface)]";
/** softFill rows inside the cards. */
export const SOFT = "rounded-[6px] bg-[#f8fafc] dark:bg-white/[0.04]";
export const BRAND50 = "bg-[#f0fdfa] dark:bg-teal-500/10";

// ------------------------------------------------------------------ dates and times

export const todayIso = () => format(new Date(), "yyyy-MM-dd");
export const dayOffsetIso = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return format(d, "yyyy-MM-dd");
};
export const parseDay = (iso: string | null | undefined) => {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};
/** fr_FR DateFormatter pattern (date-fns tokens). */
export function frDate(iso: string | null | undefined, pattern: string) {
  const d = parseDay(iso);
  return d ? format(d, pattern, { locale: fr }) : (iso ?? "");
}
export const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export function daysUntil(iso: string | null | undefined) {
  const d = parseDay(iso);
  const t = parseDay(todayIso());
  if (!d || !t) return 0;
  return Math.round((d.getTime() - t.getTime()) / 86_400_000);
}
export const countdown = (n: number) => (n === 0 ? "Aujourd’hui" : n === 1 ? "Demain" : `Dans ${n} jours`);
export function minutesOf(hhmm: string | null | undefined) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}
export const nowMinutes = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
export function durationText(minutes: number) {
  const m = Math.max(minutes, 1);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} h` : `${h} h ${String(r).padStart(2, "0")}`;
}
/** iOS FrTime: « 7h », « 7h30 ». */
export function frTime(t: string | null | undefined) {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? "");
  if (!m) return "";
  const h = Number(m[1]);
  const mm = Number(m[2]);
  return mm === 0 ? `${h}h` : `${h}h${String(mm).padStart(2, "0")}`;
}
export const WEEKDAYS: Record<number, string> = {
  1: "Lundi", 2: "Mardi", 3: "Mercredi", 4: "Jeudi", 5: "Vendredi", 6: "Samedi", 7: "Dimanche",
};
/** 1 = Monday … 7 = Sunday (like the database). */
export const isoWeekday = (d = new Date()) => (d.getDay() === 0 ? 7 : d.getDay());
export function fmtNumber(v: number, digits = 1) {
  return v.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
/** « 12 » / « 12,5 » without trailing zeros (NotesMath.plain). */
export const plain = (v: number) => (Number.isInteger(v) ? String(v) : v.toLocaleString("fr-FR", { maximumFractionDigits: 2 }));

// ------------------------------------------------------------------ subject colours

export const rgbOf = (c: readonly [number, number, number], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
export const subjectBorder = (name: string | null | undefined, a = 1) => rgbOf(subjectSwatch(name).border, a);
export const subjectFill = (name: string | null | undefined, a = 1) => rgbOf(subjectSwatch(name).fill, a);
/** Hex colour at an opacity (Color.opacity). */
export const alpha = (hex: string, a: number) =>
  `${hex}${Math.round(Math.min(Math.max(a, 0), 1) * 255).toString(16).padStart(2, "0")}`;

// ------------------------------------------------------------------ banner

/** Faso stripe at the bottom of the teal banners (4 pt). */
export function FasoBand() {
  return (
    <div className="flex h-1" aria-hidden>
      <span className="flex-1" style={{ background: "#d4372e" }} />
      <span className="flex-1" style={{ background: "#efac42" }} />
      <span className="flex-1" style={{ background: "#4b8f4a" }} />
    </div>
  );
}

/**
 * Teal banner of the iOS boards: caption (uppercase), 28 pt title, subtitle, « ? » button,
 * then any content (stats, next card). Gradient brand800 → teal → brand600, white circle.
 */
export function IosBanner({
  eyebrow,
  title,
  subtitle,
  onHelp,
  helpCoach,
  children,
  titleSize = 28,
  secondCircle = false,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  onHelp?: () => void;
  helpCoach?: string;
  children?: ReactNode;
  titleSize?: number;
  secondCircle?: boolean;
}) {
  return (
    <section
      className="relative overflow-hidden rounded-[8px] text-white"
      style={{ background: TEAL_GRADIENT, boxShadow: "0 8px 14px rgba(17,94,89,0.25)" }}
    >
      <span className="pointer-events-none absolute right-[-90px] top-[-110px] h-[260px] w-[260px] rounded-full bg-white/[0.06]" aria-hidden />
      {secondCircle ? (
        <span className="pointer-events-none absolute bottom-[-120px] left-[-20px] h-[220px] w-[220px] rounded-full bg-white/[0.04]" aria-hidden />
      ) : null}
      <div className="relative space-y-[18px] p-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            {eyebrow ? (
              <p className="text-[12px] font-semibold uppercase tracking-[1.4px] text-white/70">{eyebrow}</p>
            ) : null}
            <h1 className="font-bold leading-tight tracking-[-0.4px] text-white" style={{ fontSize: titleSize }}>
              {title}
            </h1>
            {subtitle ? <div className="text-[15px] font-medium text-white/85">{subtitle}</div> : null}
          </div>
          {onHelp ? <TourHelpButton onDark onClick={onHelp} {...(helpCoach ? coachTarget(helpCoach) : {})} /> : null}
        </div>
        {children}
      </div>
      <FasoBand />
    </section>
  );
}

/** White-on-teal stat tile of the banners. */
export function BannerStat({
  label,
  value,
  hint,
  to,
  minH = 92,
  labelSize = 9,
}: {
  label: string;
  value: ReactNode;
  hint: string;
  to?: string;
  minH?: number;
  labelSize?: number;
}) {
  const body = (
    <>
      <p className="line-clamp-2 font-semibold uppercase tracking-[0.6px] text-white/70" style={{ fontSize: labelSize }}>
        {label}
      </p>
      <p className="mt-1 truncate text-[22px] font-bold tabular-nums leading-tight text-white">{value}</p>
      <p className="mt-1 line-clamp-2 text-[11px] text-white/85">{hint}</p>
    </>
  );
  const cls = "block min-w-0 flex-1 rounded-[6px] border border-white/15 bg-white/10 p-[10px] text-left";
  return to ? (
    <Link to={to} className={cls} style={{ minHeight: minH }}>
      {body}
    </Link>
  ) : (
    <div className={cls} style={{ minHeight: minH }}>
      {body}
    </div>
  );
}

/** « PROCHAIN EXAMEN / EXERCICE » card inside a banner. */
export function NextCard({
  label,
  title,
  detail,
  days,
  emptyText = "Rien de prévu pour le moment",
  coach,
}: {
  label: string;
  title?: string | null;
  detail?: string | null;
  days?: number | null;
  emptyText?: string;
  coach?: string;
}) {
  if (title == null || days == null) {
    return (
      <div className="rounded-[6px] bg-white/10 p-4" {...(coach ? coachTarget(coach) : {})}>
        <p className="text-[11px] font-semibold uppercase tracking-[1px] text-white/70">{label}</p>
        <p className="mt-1.5 text-[17px] font-semibold text-white">{emptyText}</p>
      </div>
    );
  }
  return (
    <div className="space-y-2.5 rounded-[6px] bg-white p-4 dark:bg-[var(--surface)]" {...(coach ? coachTarget(coach) : {})}>
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-[5px] text-[11px] font-bold tracking-[0.8px]"
          style={{ color: C.skyText, background: C.skyBg }}
        >
          {label}
        </span>
        <span className="text-[12px] font-bold" style={{ color: days <= 1 ? C.rose : C.muted }}>
          {countdown(days)}
        </span>
      </div>
      <p className={cn("line-clamp-2 text-[20px] font-bold leading-snug", INK)}>{title}</p>
      {detail ? <p className={cn("text-[15px]", MUTED)}>{detail}</p> : null}
    </div>
  );
}

// ------------------------------------------------------------------ cards

export function HomeCard({ className, children, style, ...rest }: { className?: string; children: ReactNode; style?: CSSProperties; "data-coach"?: string; "data-push"?: string }) {
  return (
    <div className={cn(HOME_CARD, className)} style={style} {...rest}>
      {children}
    </div>
  );
}

export function EmptyCard({ text }: { text: string }) {
  return (
    <div className={cn(HOME_CARD, "px-4 py-7 text-center text-[15px]", MUTED)}>{text}</div>
  );
}

/** Home panel: 34 pt brand50 icon tile, headline + caption, content, full-width teal button. */
export function Panel({
  icon,
  title,
  subtitle,
  actionTitle,
  to,
  children,
  coach,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  actionTitle?: string;
  to?: string;
  children: ReactNode;
  coach?: string;
}) {
  return (
    <section className={cn(HOME_CARD, "space-y-3 p-4")} {...(coach ? coachTarget(coach) : {})}>
      <div className="flex items-center gap-2.5">
        <span className={cn("flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[6px] [&>svg]:h-4 [&>svg]:w-4", BRAND50, TEALT)}>
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className={cn("text-[17px] font-semibold leading-tight", INK)}>{title}</h2>
          <p className={cn("text-[12px]", MUTED)}>{subtitle}</p>
        </div>
      </div>
      {children}
      {actionTitle && to ? <TealButton to={to}>{actionTitle}</TealButton> : null}
    </section>
  );
}

export function PanelEmpty({ text }: { text: string }) {
  return <p className={cn("py-3.5 text-center text-[15px]", MUTED)}>{text}</p>;
}

export function TealButton({ to, onClick, children, className }: { to?: string; onClick?: () => void; children: ReactNode; className?: string }) {
  const cls = cn(
    "flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[6px] px-3 text-[15px] font-semibold text-white",
    className,
  );
  return to ? (
    <Link to={to} className={cls} style={{ background: C.teal }}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} style={{ background: C.teal }}>
      {children}
    </button>
  );
}

/** Segmented control: white (or brand50) track, teal selected segment. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  tinted = false,
  className,
  coach,
}: {
  options: { value: T; label: ReactNode; sub?: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  tinted?: boolean;
  className?: string;
  coach?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "flex gap-1 rounded-[8px] border p-1",
        tinted
          ? "border-[#99f6e4] bg-[#f0fdfa] dark:border-teal-500/30 dark:bg-teal-500/10"
          : "border-[#cbd5e1]/70 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]",
        className,
      )}
      {...(coach ? coachTarget(coach) : {})}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex min-h-[40px] min-w-0 flex-1 flex-col items-center justify-center rounded-[6px] px-1 text-[15px] font-semibold leading-tight transition-colors",
              on ? "text-white" : tinted ? "text-[#115e59] dark:text-teal-200" : "text-[#0f172a]/80 dark:text-slate-200",
            )}
            style={on ? { background: C.teal } : undefined}
          >
            {o.label}
            {o.sub ? <span className={cn("mt-0.5 truncate text-[10px] font-normal", on ? "text-white/80" : MUTED)}>{o.sub}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Subject chip (dot + name + count), teal when selected. */
export function SubjectChip({ text, count, dot, on, onClick }: { text: string; count?: number; dot?: string | null; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] border px-3 text-[15px] font-semibold",
        on
          ? "border-[#0f766e] bg-[#0f766e] text-white"
          : "border-[#e2e8f0] bg-white text-[#0f172a]/80 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200",
      )}
    >
      {dot ? <span className="h-2 w-2 rounded-full" style={{ background: dot }} /> : null}
      {text}
      {count != null ? <span className={cn("text-[12px] tabular-nums", on ? "text-white/80" : SUBTLE)}>{count}</span> : null}
    </button>
  );
}

/** Small coloured pill (color on color@12%). */
export function Pill({ color, children, className }: { color: string; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center rounded-[6px] px-2 py-1 text-[12px] font-bold", className)}
      style={{ color, background: alpha(color, 0.12) }}
    >
      {children}
    </span>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-2">
      <div className="min-w-0">{children}</div>
      {right}
    </div>
  );
}

/** White row with the strong border used by the exercise / composition lists. */
export const SUBJECT_ROW =
  "rounded-[6px] border border-[#cbd5e1]/70 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]";

/** Filters that stay under the top bar (and parent child switcher when present). */
export const STICKY_BAR =
  "sticky z-20 -mx-4 bg-[#f3f6f9]/95 px-4 py-2 backdrop-blur dark:bg-[var(--bg)]/95 [top:calc(52px+var(--parent-child-bar,0px))]";
