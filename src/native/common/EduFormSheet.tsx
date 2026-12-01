import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNativeBack } from "@/lib/nativeBack";
import { EDU, T, TEAL_GRADIENT } from "./theme";

/**
 * The app's modal form, like iOS `EduFormSheet` (and the web modals): a bottom sheet on the page
 * background with « Annuler » at the top, a teal banner with the title, square white field
 * cards, and one solid teal (or red) button at the bottom.
 */
export function EduFormSheet({
  open,
  title,
  subtitle,
  primary,
  primaryDisabled,
  busy,
  destructive,
  cancelTitle = "Annuler",
  onPrimary,
  onClose,
  size = "medium",
  hideCancel,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string | null;
  primary: string;
  primaryDisabled?: boolean;
  busy?: boolean;
  destructive?: boolean;
  cancelTitle?: string;
  onPrimary: () => void;
  onClose: () => void;
  /** medium: half height (presentationDetents .medium); large: almost full screen */
  size?: "medium" | "large";
  /** no « Annuler » and no closing (a required step) */
  hideCancel?: boolean;
  children?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open) {
      setShown(false);
      return;
    }
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, [open]);
  useNativeBack(() => {
    if (!busy && !hideCancel) onClose();
  }, open);
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[200] flex flex-col justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Fermer"
        className={cn("absolute inset-0 bg-black/40 transition-opacity duration-200", shown ? "opacity-100" : "opacity-0")}
        onClick={() => !busy && !hideCancel && onClose()}
      />
      <div
        className={cn(
          "relative flex w-full flex-col overflow-hidden rounded-t-[12px] bg-[#eef2f6] shadow-2xl transition-transform duration-300 ease-out dark:bg-[var(--bg)]",
          size === "large" ? "h-[92dvh]" : "max-h-[85dvh] min-h-[46dvh]",
          shown ? "translate-y-0" : "translate-y-full",
        )}
      >
        <div className="mx-auto mt-2 h-[5px] w-9 rounded-full bg-black/20 dark:bg-white/25" aria-hidden />
        <div className="flex h-11 shrink-0 items-center px-2">
          <button
            type="button"
            disabled={busy}
            hidden={hideCancel}
            onClick={onClose}
            className="min-h-[44px] px-3 text-[17px] text-[#0f766e] disabled:opacity-40 dark:text-teal-300"
          >
            {cancelTitle}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <EduSheetBanner title={title} subtitle={subtitle} />
          <div className="mt-5 space-y-5">{children}</div>
        </div>
        <div className="shrink-0 border-t border-black/10 bg-white/85 px-4 pb-[max(8px,env(safe-area-inset-bottom))] pt-[10px] backdrop-blur dark:border-white/10 dark:bg-[var(--surface)]/90">
          <button
            type="button"
            disabled={primaryDisabled || busy}
            onClick={onPrimary}
            className={cn(
              "flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[6px] text-[15px] font-semibold text-white",
              (primaryDisabled || busy) && "opacity-50",
            )}
            style={{ backgroundColor: destructive ? EDU.fasoRed : EDU.teal }}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            <span className="truncate">{primary}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The teal banner at the top of every modal (title, optional subtitle, Faso stripe). */
export function EduSheetBanner({ title, subtitle }: { title: string; subtitle?: string | null }) {
  return (
    <div className="overflow-hidden rounded-[6px]" style={{ backgroundImage: TEAL_GRADIENT }}>
      <div className="space-y-1 p-[18px]">
        <p className="text-[22px] font-bold leading-tight text-white">{title}</p>
        {subtitle ? <p className="text-[15px] font-medium text-white/85">{subtitle}</p> : null}
      </div>
      <FasoStripe height={4} />
    </div>
  );
}

/** Red · yellow · green line (the iOS `HStack { fasoRed; fasoYellow; fasoGreen }`). */
export function FasoStripe({ height = 4 }: { height?: number }) {
  return (
    <div className="flex" style={{ height }} aria-hidden>
      <span className="flex-1" style={{ backgroundColor: EDU.fasoRed }} />
      <span className="flex-1" style={{ backgroundColor: EDU.fasoYellow }} />
      <span className="flex-1" style={{ backgroundColor: EDU.fasoGreen }} />
    </div>
  );
}

/** A white square field card inside an EduFormSheet, with an optional small caption above. */
export function EduSheetSection({ title, children, className, footer }: { title?: string; children: ReactNode; className?: string; footer?: ReactNode }) {
  return (
    <section className={className}>
      {title ? <p className={cn("mb-1.5 px-1 text-[13px] uppercase", T.muted)}>{title}</p> : null}
      <div className="divide-y divide-[#e2e8f0] bg-white px-4 dark:divide-[var(--border)] dark:bg-[var(--surface)] [&>*]:py-[10px]">
        {children}
      </div>
      {footer ? <p className={cn("mt-1.5 px-1 text-[13px]", T.muted)}>{footer}</p> : null}
    </section>
  );
}

// ---------------------------------------------------------------- imperative notice / confirm

type Pending =
  | { kind: "notice"; title: string; message: string; copy?: string; resolve: () => void }
  | {
      kind: "confirm";
      title: string;
      message?: string;
      confirm: string;
      destructive: boolean;
      resolve: (ok: boolean) => void;
    }
  | {
      kind: "password";
      title: string;
      message: string;
      confirm: string;
      resolve: (password: string | null) => void;
    };

let current: Pending | null = null;
const listeners = new Set<() => void>();
function set(p: Pending | null) {
  current = p;
  listeners.forEach((l) => l());
}

/** A message in the app's modal style (replaces `alert`). With `copy`, the button copies it. */
export function eduNotice(title: string, message: string, copy?: string): Promise<void> {
  return new Promise((resolve) => set({ kind: "notice", title, message, copy, resolve }));
}

/** A confirmation in the app's modal style (replaces `window.confirm`). Resolves true on confirm. */
export function eduConfirm(opts: {
  title: string;
  message?: string;
  confirm: string;
  destructive?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) =>
    set({ kind: "confirm", title: opts.title, message: opts.message, confirm: opts.confirm, destructive: opts.destructive ?? true, resolve }),
  );
}

/** Like the web ConfirmPasswordDialog: resolves the typed admin password, or null when cancelled. */
export function eduPasswordConfirm(opts: { title: string; message: string; confirm: string }): Promise<string | null> {
  return new Promise((resolve) => set({ kind: "password", ...opts, resolve }));
}

/** Mount once (AppShell / App): shows the sheets opened by eduNotice / eduConfirm / eduPasswordConfirm. */
export function EduSheetHost() {
  const p = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
  const [typed, setTyped] = useState("");
  useEffect(() => setTyped(""), [p]);
  if (!p) return null;

  if (p.kind === "notice") {
    const close = () => {
      set(null);
      p.resolve();
    };
    return (
      <EduFormSheet
        open
        title={p.title}
        primary={p.copy ? "Copier" : "OK"}
        cancelTitle="Fermer"
        onClose={close}
        onPrimary={() => {
          if (p.copy) void navigator.clipboard?.writeText(p.copy).catch(() => {});
          close();
        }}
      >
        <EduSheetSection>
          <p className={cn("select-text whitespace-pre-line text-[15px]", T.ink)}>{p.message}</p>
        </EduSheetSection>
      </EduFormSheet>
    );
  }
  if (p.kind === "confirm") {
    const done = (ok: boolean) => {
      set(null);
      p.resolve(ok);
    };
    return (
      <EduFormSheet open title={p.title} primary={p.confirm} destructive={p.destructive} onClose={() => done(false)} onPrimary={() => done(true)}>
        {p.message ? (
          <EduSheetSection>
            <p className={cn("whitespace-pre-line text-[15px]", T.ink)}>{p.message}</p>
          </EduSheetSection>
        ) : null}
      </EduFormSheet>
    );
  }
  const done = (v: string | null) => {
    set(null);
    p.resolve(v);
  };
  return (
    <EduFormSheet
      open
      title={p.title}
      primary={p.confirm}
      destructive
      primaryDisabled={!typed}
      onClose={() => done(null)}
      onPrimary={() => typed && done(typed)}
    >
      <EduSheetSection>
        <p className={cn("text-[15px]", T.muted)}>{p.message}</p>
      </EduSheetSection>
      <EduSheetSection title="Mot de passe administrateur">
        <input
          type="password"
          autoComplete="current-password"
          autoFocus
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && typed) done(typed);
          }}
          placeholder="Mot de passe"
          className={cn("min-h-[26px] w-full bg-transparent text-[17px] outline-none", T.ink)}
        />
      </EduSheetSection>
    </EduFormSheet>
  );
}
