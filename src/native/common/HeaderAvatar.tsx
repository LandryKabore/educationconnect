import { cn } from "@/lib/utils";

type Props = {
  /** Display name used for initials (e.g. « Jean Dupont » or « Administration »). */
  name: string;
  avatarUrl?: string | null;
  /**
   * School administration: slate initials instead of the photo
   * (same rule as the side-menu identity card).
   */
  admin?: boolean;
  className?: string;
};

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

/**
 * Top-right native toolbar avatar (iOS parity): photo when available,
 * otherwise initials in a 6 px rounded square.
 */
export function HeaderAvatar({ name, avatarUrl, admin = false, className }: Props) {
  const initials = initialsOf(name);
  const showPhoto = Boolean(avatarUrl) && !admin;

  if (showPhoto) {
    return (
      <img
        src={avatarUrl!}
        alt=""
        className={cn(
          "h-7 w-7 rounded-[6px] border border-black/[0.08] object-cover dark:border-white/15",
          className,
        )}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded-[6px] text-[11px] font-bold",
        admin
          ? "bg-[#e2e8f0] text-[#334155] dark:bg-slate-700 dark:text-slate-200"
          : "bg-[#ccfbf1] text-[#115e59] dark:bg-teal-500/15 dark:text-teal-300",
        className,
      )}
    >
      {initials || "?"}
    </span>
  );
}
