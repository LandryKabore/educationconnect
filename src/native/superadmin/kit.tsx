import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { ChevronRight, CircleCheck, Search, XCircle, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { logAudit } from "@/lib/audit";
import { cn } from "@/lib/utils";
import { SCHOOL_TYPES } from "@/lib/schoolForm";
import { coachTarget } from "@/native/common/CoachMarks";
import { HOME_CARD, INK, MUTED, SchoolBanner } from "@/native/ecole/ui";

/**
 * Android super admin = iOS Views/Platform (PlatformKit.swift): the teal banner, white panels with a
 * brand50 icon, grey rows, status chips, the filter chips, the search field, dates and the audit log.
 */
export { HOME_CARD, INK, MUTED };

export const PTONES = {
  teal: "text-[#0f766e] bg-[#f0fdfa] dark:text-teal-300 dark:bg-teal-500/15",
  emerald: "text-[#059669] bg-[#ecfdf5] dark:text-emerald-300 dark:bg-emerald-500/15",
  rose: "text-[#be123c] bg-[#ffe4e6] dark:text-rose-300 dark:bg-rose-500/15",
  amber: "text-[#b45309] bg-[#fffbeb] dark:text-amber-300 dark:bg-amber-500/15",
  sky: "text-[#075985] bg-[#e0f2fe] dark:text-sky-300 dark:bg-sky-500/15",
  slate: "text-[#64748b] bg-[#f1f5f9] dark:text-slate-300 dark:bg-white/[0.06]",
} as const;
export type PTone = keyof typeof PTONES;
export const ROW_BG = "rounded-[6px] bg-[#f1f5f9]/70 dark:bg-white/[0.05]";
export const RED = "text-[#d4372e] dark:text-red-400";

// ------------------------------------------------------------------ dates and helpers

export function parseIso(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** RelativeDateTimeFormatter fr_FR .full: « dans 2 jours », « il y a 3 heures ». */
export function relative(iso?: string | null): string {
  const d = parseIso(iso);
  if (!d) return "";
  const s = (d.getTime() - Date.now()) / 1000;
  const a = Math.abs(s);
  const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "always" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [u, n] of units) if (a >= n) return rtf.format(Math.round(s / n), u);
  return rtf.format(Math.round(s), "second");
}

export function fmt(iso?: string | null, pattern = "d MMM yyyy"): string {
  const d = parseIso(iso);
  return d ? format(d, pattern, { locale: fr }) : "—";
}

export const typeLabel = (t?: string | null) => SCHOOL_TYPES.find((x) => x.value === t)?.label ?? null;
export const normalized = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const joinDot = (parts: (string | null | undefined)[]) => parts.filter((p): p is string => !!p && p.length > 0).join(" · ");
export const nameOf = (p?: { first_name?: string | null; last_name?: string | null } | null) => `${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim();
export const plural = (n: number, w: string, pl = `${w}s`) => (n > 1 ? pl : w);

/** Like the web logAudit (Platform.audit). */
export const audit = (action: string, entityType?: string, entityId?: string, details?: Record<string, unknown>) => logAudit(action, entityType, entityId, details).catch(() => undefined);

/** platform_settings.invite_site_url, without the trailing slash (Platform.inviteSite). */
export async function inviteSite() {
  const { data } = await supabase.from("platform_settings").select("invite_site_url").limit(1).maybeSingle();
  return ((data as { invite_site_url?: string | null } | null)?.invite_site_url || "https://edufaso.lovable.app").replace(/\/+$/, "");
}

export function errText(e: unknown, fallback: string) {
  return e instanceof Error && e.message ? e.message : fallback;
}

/** supabase.functions.invoke + { error } in the body, like the iOS calls. */
export async function invoke<T extends { error?: string }>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) throw error;
  const res = (data ?? {}) as T;
  if (res.error) throw new Error(res.error);
  return res;
}

// ------------------------------------------------------------------ pieces

/** PlatformBanner: 24 pt title, subtitle, « ? », extra content, Faso band. */
export function PlatformBanner({ title, subtitle, onHelp, helpId, children }: { title: string; subtitle: string; onHelp: () => void; helpId: string; children?: ReactNode }) {
  return (
    <SchoolBanner title={title} subtitle={subtitle} onHelp={onHelp} helpCoach={helpId} titleSize={24}>
      {children}
    </SchoolBanner>
  );
}

/** PlatformBannerStat (optionally a link or a button). */
export function BannerStat({ label, value, hint, to, onClick, warn, tall }: { label: string; value: ReactNode; hint?: string | null; to?: string; onClick?: () => void; warn?: boolean; tall?: boolean }) {
  const body = (
    <>
      <p className="truncate text-[10px] font-semibold uppercase tracking-[0.6px] text-white/70">{label}</p>
      <p className={cn("mt-1 truncate font-bold tabular-nums leading-tight text-white", tall ? "text-[22px]" : "text-[20px]")}>{value}</p>
      {hint ? (
        <p className="mt-1 flex items-start gap-1 text-[11px] leading-snug text-white/85">
          {warn ? <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#efac42]" /> : null}
          <span className={tall ? "line-clamp-2" : "truncate"}>{hint}</span>
        </p>
      ) : null}
    </>
  );
  const cls = cn("block min-w-0 flex-1 rounded-[6px] border border-white/15 bg-white/10 text-left", tall ? "min-h-[92px] p-3" : "p-2.5");
  if (to) return <Link to={to} className={cls}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

/** Full-width white button inside the banner (« Nouvelle école », « Inviter… »). */
export function BannerWideButton({ icon, children, onClick, coach }: { icon: ReactNode; children: ReactNode; onClick: () => void; coach?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[6px] text-[15px] font-semibold [&>svg]:h-4 [&>svg]:w-4"
      style={{ background: "#ffffff", color: "#0f766e" }}
      {...(coach ? coachTarget(coach) : {})}
    >
      {icon}
      {children}
    </button>
  );
}

export function PPanel({ icon, title, subtitle, count, children, coach }: { icon: ReactNode; title: string; subtitle?: string | null; count?: number; children: ReactNode; coach?: string }) {
  return (
    <section className={cn(HOME_CARD, "space-y-3 p-4")} {...(coach ? coachTarget(coach) : {})}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#f0fdfa] text-[#0f766e] dark:bg-teal-500/15 dark:text-teal-300 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className={cn("text-[17px] font-semibold leading-tight", INK)}>{title}</h2>
          {subtitle ? <p className={cn("text-[12px]", MUTED)}>{subtitle}</p> : null}
        </div>
        {count !== undefined ? <span className="rounded-[6px] bg-[#f0fdfa] px-2 py-[3px] text-[12px] font-bold tabular-nums text-[#0f766e] dark:bg-teal-500/15 dark:text-teal-300">{count}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** PlatformRow: grey tile with title, subtitle, trailing and chevron. Link when `to`. */
export function PRow({ title, subtitle, leading, trailing, chevron = true, to, onClick }: { title: string; subtitle?: string | null; leading?: ReactNode; trailing?: ReactNode; chevron?: boolean; to?: string; onClick?: () => void }) {
  const body = (
    <>
      {leading}
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-[15px] font-semibold", INK)}>{title}</p>
        {subtitle ? <p className={cn("line-clamp-2 text-[12px]", MUTED)}>{subtitle}</p> : null}
      </div>
      {trailing}
      {chevron ? <ChevronRight className={cn("h-4 w-4 shrink-0", MUTED)} /> : null}
    </>
  );
  const cls = cn(ROW_BG, "flex min-h-[44px] w-full items-center gap-2.5 p-2.5 text-left");
  if (to) return <Link to={to} className={cls}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

export function PChip({ tone = "teal", children }: { tone?: PTone; children: ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-[6px] px-[7px] py-[3px] text-[12px] font-bold", PTONES[tone])}>{children}</span>;
}
export const ActiveChip = ({ on }: { on: boolean }) => <PChip tone={on ? "emerald" : "rose"}>{on ? "Active" : "Inactive"}</PChip>;

export function PEmpty({ text, ok }: { text: string; ok?: boolean }) {
  return (
    <p className={cn(ROW_BG, "flex items-center gap-2 p-3 text-[15px]", MUTED)}>
      {ok ? <CircleCheck className="h-4 w-4 shrink-0 text-[#059669]" /> : null}
      {text}
    </p>
  );
}

/** PlatformButton: solid teal, outlined or red. */
export function PButton({ children, icon, outline, danger, busy, disabled, onClick, className }: { children: ReactNode; icon?: ReactNode; outline?: boolean; danger?: boolean; busy?: boolean; disabled?: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      className={cn(
        "flex min-h-[44px] w-full flex-1 items-center justify-center gap-1.5 rounded-[6px] px-3 text-[15px] font-semibold disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4",
        outline
          ? danger
            ? "border border-[#d4372e]/40 bg-white text-[#d4372e] dark:bg-[var(--surface)] dark:text-red-400"
            : cn("border border-[#cbd5e1] bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]", INK)
          : danger
            ? "bg-[#d4372e] text-white"
            : "bg-[#0f766e] text-white",
        className,
      )}
    >
      {busy ? <Loader2 className="animate-spin" /> : icon}
      <span className="truncate">{children}</span>
    </button>
  );
}

export function FilterBar<K extends string>({ options, value, onChange }: { options: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.key)}
            className={cn(
              "flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-[6px] px-3 text-[12px] font-semibold",
              on ? "bg-[#0f766e] text-white" : cn("border border-[#e2e8f0] bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]", INK),
            )}
          >
            {o.label}
            {o.count !== undefined ? <span className={cn("tabular-nums", on ? "text-white/75" : MUTED)}>{o.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex min-h-[44px] items-center gap-2 rounded-[6px] border border-[#e2e8f0] bg-white px-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
      <Search className={cn("h-4 w-4 shrink-0", MUTED)} />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoCapitalize="none" autoCorrect="off" className={cn("min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#94a3b8]", INK)} aria-label={placeholder} />
      {value ? (
        <button type="button" onClick={() => onChange("")} aria-label="Effacer" className="flex h-8 w-8 items-center justify-center">
          <XCircle className={cn("h-4 w-4", MUTED)} />
        </button>
      ) : null}
    </label>
  );
}

/** Green « ✓ notice » and red error lines of the iOS screens. */
export function Notices({ notice, error }: { notice?: string | null; error?: string | null }) {
  return (
    <>
      {notice ? (
        <p className="flex items-center gap-2 text-[15px] text-[#059669] dark:text-emerald-300">
          <CircleCheck className="h-4 w-4 shrink-0" />
          {notice}
        </p>
      ) : null}
      {error ? <p className={cn("text-[15px]", RED)}>{error}</p> : null}
    </>
  );
}

/** Uppercase small caption (« INVITATIONS EN ATTENTE », « PÉDAGOGIE »). */
export const Caption = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn("text-[11px] font-semibold uppercase tracking-[0.6px]", MUTED, className)}>{children}</p>
);

/** Text input of the sheets with a label (« Prénom », « E-mail »…). */
export const sheetField = cn("min-h-[26px] w-full bg-transparent text-[17px] outline-none placeholder:text-[#94a3b8]", INK);

/** iOS Toggle (teal), white knob in dark mode too. */
export function PSwitch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("relative flex h-11 w-[51px] shrink-0 items-center disabled:opacity-50")}
    >
      <span className={cn("absolute inset-x-0 h-[31px] rounded-full transition-colors", checked ? "bg-[#0f766e]" : "bg-[#e2e8f0] dark:bg-white/15")} />
      <span className={cn("absolute h-[27px] w-[27px] rounded-full shadow transition-transform", checked ? "translate-x-[22px]" : "translate-x-[2px]")} style={{ background: "#ffffff" }} />
    </button>
  );
}

export function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={cn("flex min-h-11 items-center justify-between text-[17px]", INK)}>
      {label}
      <PSwitch label={label} checked={checked} onChange={onChange} />
    </div>
  );
}
