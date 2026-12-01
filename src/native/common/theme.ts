/**
 * EduTheme of the iOS app (EduFaso IOS/…/Theme/EduTheme.swift), for the Android screens.
 * Same tokens as the web redesign: flat page, white surfaces, thin slate borders, radius 6.
 */
export const EDU = {
  teal: "#0f766e",
  tealDark: "#115e59",
  brand600: "#0d9488",
  brand50: "#f0fdfa",
  navy: "#153064",
  navyDark: "#0f2450",
  fasoRed: "#d4372e",
  fasoYellow: "#efac42",
  fasoGreen: "#4b8f4a",
  sand: "#f5f7fa",
  ink: "#0f172a",
  muted: "#64748b",
  subtle: "#94a3b8",
  fieldBorder: "#94a3b8",
  page: "#eef2f6",
  border: "#e2e8f0",
  borderStrong: "#cbd5e1",
  radius: 6,
} as const;

/** LinearGradient(brand800 → teal → brand600), top-leading → bottom-trailing. */
export const TEAL_GRADIENT = `linear-gradient(135deg, ${EDU.tealDark} 0%, ${EDU.teal} 50%, ${EDU.brand600} 100%)`;

/** Text classes (light / dark). */
export const T = {
  ink: "text-[#0f172a] dark:text-slate-100",
  muted: "text-[#64748b] dark:text-slate-300",
  subtle: "text-[#94a3b8] dark:text-slate-400",
  teal: "text-[#0f766e] dark:text-teal-300",
} as const;

/** White square card with a thin border (EduSurface / squareCard). */
export const CARD =
  "rounded-[6px] border border-[#e2e8f0] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:border-[var(--border)] dark:bg-[var(--surface)]";

/** « vous » for adults, « tu » for students (iOS `t(vous, tu)`). */
export function tuVous(formal: boolean) {
  return (vous: string, tu: string) => (formal ? vous : tu);
}

/** Students get « tu », everybody else « vous ». */
export function isFormalRole(role: string | null | undefined) {
  return role !== "student";
}
