import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { TourHelpButton, coachTarget } from "@/native/common/CoachMarks";
import { FasoBand, HOME_CARD, INK, MUTED, SUBTLE } from "@/native/eleve/kit";

/**
 * Pieces of the iOS school-admin screens (SchoolHomeView & co): the teal banner with the Faso band,
 * panels with a brand50 icon tile, soft rows, colour chips and the full-width teal button.
 */

/** LinearGradient([brand800, teal, brand600]) of the school banners. */
export const SCHOOL_GRADIENT = "linear-gradient(135deg, #115e59 0%, #0f766e 50%, #0d9488 100%)";

export const TONES = {
  rose: "text-[#be123c] bg-[#ffe4e6] dark:text-rose-300 dark:bg-rose-500/15",
  amber: "text-[#b45309] bg-[#fffbeb] dark:text-amber-300 dark:bg-amber-500/15",
  sky: "text-[#075985] bg-[#e0f2fe] dark:text-sky-300 dark:bg-sky-500/15",
  emerald: "text-[#059669] bg-[#ecfdf5] dark:text-emerald-300 dark:bg-emerald-500/15",
  slate: "text-[#64748b] bg-[#f1f5f9] dark:text-slate-300 dark:bg-white/[0.06]",
  teal: "text-[#0f766e] bg-[#f0fdfa] dark:text-teal-300 dark:bg-teal-500/15",
} as const;
export type Tone = keyof typeof TONES;

/** Background of the soft rows (slate100 at 70 %). */
export const SOFT_ROW = "rounded-[6px] bg-[#f1f5f9]/70 dark:bg-white/[0.05]";
export const AMBER_ROW = "rounded-[6px] bg-[#fffbeb] dark:bg-amber-500/10";
export const SKY_ROW = "rounded-[6px] bg-[#e0f2fe]/60 dark:bg-sky-500/10";

export function SchoolBanner({
  eyebrow,
  title,
  subtitle,
  onHelp,
  helpCoach,
  titleSize = 26,
  children,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  onHelp?: () => void;
  helpCoach?: string;
  titleSize?: number;
  children?: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[6px] text-white" style={{ background: SCHOOL_GRADIENT }}>
      <div className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            {eyebrow ? <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-white/70">{eyebrow}</p> : null}
            <h1 className="line-clamp-2 font-bold leading-tight text-white" style={{ fontSize: titleSize }}>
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

/** White-on-teal figure (stat of SchoolHomeView). */
export function BannerStat({ label, value, hint, to }: { label: string; value: ReactNode; hint: string; to: string }) {
  return (
    <Link to={to} className="block min-w-0 flex-1 rounded-[6px] border border-white/15 bg-white/10 p-3">
      <p className="truncate text-[10px] font-semibold uppercase tracking-[0.6px] text-white/70">{label}</p>
      <p className="mt-1 text-[22px] font-bold tabular-nums leading-tight text-white">{value}</p>
      <p className="mt-1 truncate text-[11px] text-white/80">{hint}</p>
    </Link>
  );
}

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-[6px] px-2.5 py-1 text-[12px] font-semibold", TONES[tone])}>{children}</span>;
}

export function SmallTag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-[6px] px-2 py-[3px] text-[11px] font-bold", TONES[tone])}>{children}</span>;
}

export function SectionLabel({ children, tone }: { children: ReactNode; tone?: "amber" | "teal" }) {
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.6px] [&>svg]:h-3.5 [&>svg]:w-3.5",
        tone === "amber" ? "text-[#b45309] dark:text-amber-300" : tone === "teal" ? "font-bold text-[#0f766e] dark:text-teal-300" : MUTED,
      )}
    >
      {children}
    </p>
  );
}

export function EmptyRow({ text }: { text: string }) {
  return <p className={cn(SOFT_ROW, "p-3 text-[15px]", MUTED)}>{text}</p>;
}

/** Home panel: 36 pt brand50 icon, headline + caption, content, footer. */
export function SchoolPanel({
  icon,
  title,
  subtitle,
  children,
  footer,
  coach,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  coach?: string;
}) {
  return (
    <section className={cn(HOME_CARD, "space-y-3 p-4")} {...(coach ? coachTarget(coach) : {})}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#f0fdfa] text-[#0f766e] dark:bg-teal-500/15 dark:text-teal-300 [&>svg]:h-4 [&>svg]:w-4">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className={cn("text-[17px] font-semibold leading-tight", INK)}>{title}</h2>
          <p className={cn("text-[12px]", MUTED)}>{subtitle}</p>
        </div>
      </div>
      {children}
      {footer}
    </section>
  );
}

/** Full-width teal button with an optional white count badge (primaryButton). */
export function PrimaryLink({ to, children, badge = 0, badgeTone = "amber" }: { to: string; children: ReactNode; badge?: number; badgeTone?: "amber" | "rose" }) {
  return (
    <Link to={to} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[6px] bg-[#0f766e] px-3 text-[15px] font-semibold text-white">
      {children}
      {badge > 0 ? (
        <span className={cn("rounded-[3px] bg-white px-1.5 py-0.5 text-[11px] font-bold tabular-nums", badgeTone === "rose" ? "text-[#be123c]" : "text-[#b45309]")}>{badge}</span>
      ) : null}
    </Link>
  );
}

export function OutlineLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={cn(
        "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[6px] border border-[#cbd5e1] bg-white px-3 text-[15px] font-semibold dark:border-[var(--border)] dark:bg-[var(--surface)] [&>svg]:h-4 [&>svg]:w-4",
        INK,
      )}
    >
      {children}
    </Link>
  );
}

export function Loading() {
  return (
    <div className="flex min-h-[240px] items-center justify-center" aria-label="Chargement en cours">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-teal-200 border-t-[#0f766e]" />
    </div>
  );
}

export function ErrorRetry({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className={cn(HOME_CARD, "flex flex-col items-center gap-3 p-5 text-center")}>
      <p className={cn("text-[15px]", INK)}>{text}</p>
      <button type="button" onClick={onRetry} className="min-h-11 rounded-[6px] bg-[#0f766e] px-5 text-[15px] font-semibold text-white">
        Réessayer
      </button>
    </div>
  );
}

export const plural = (n: number, w: string, pl = `${w}s`) => `${n} ${n > 1 ? pl : w}`;
export { INK, MUTED, SUBTLE, HOME_CARD };
