import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { isNativeApp } from "@/lib/platform";
import { APP_VERSION } from "@/lib/appInfo";
import { compareVersions, defaultDownloadUrl, fetchLatestReleases, type LatestRelease } from "@/lib/releases";
import { EduFormSheet } from "./EduFormSheet";
import { EDU, T } from "./theme";

/**
 * New app version (table app_releases, platform « android »), like iOS ReleaseCheck:
 *  « Mise à jour disponible » (« Plus tard » snoozes it for the day),
 *  « Mise à jour obligatoire » below the minimum version (cannot be closed),
 *  « Nouveautés » once after updating.
 * Checked at launch and when the app comes back to the front (at most every 10 minutes).
 */
const SEEN_KEY = "edufaso.release.seen";
const SNOOZE_KEY = "edufaso.release.snoozed";

const today = () => new Date().toISOString().slice(0, 10);
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
};

/** The installed app's version (versionName of the APK), else package.json's. */
async function installedVersion(): Promise<string> {
  try {
    const { App } = await import("@capacitor/app");
    return (await App.getInfo()).version || APP_VERSION;
  } catch {
    return APP_VERSION;
  }
}

export type ReleaseMode = "update" | "required" | "whatsNew";

export function useReleaseCheck() {
  const [release, setRelease] = useState<LatestRelease | null>(null);
  const [mode, setMode] = useState<ReleaseMode | null>(null);
  const [current, setCurrent] = useState(APP_VERSION);

  const check = useCallback(async () => {
    const last = Number(sessionStorage.getItem("edufaso.release.lastCheck") ?? 0);
    if (Date.now() - last < 600_000 && mode !== "update") return;
    sessionStorage.setItem("edufaso.release.lastCheck", String(Date.now()));
    const cur = await installedVersion();
    setCurrent(cur);
    const all = await fetchLatestReleases().catch(() => null);
    const r = all?.android;
    if (!r) return;
    const cmp = compareVersions(r.version, cur);
    if (cmp > 0) {
      const required = !!r.minVersion && compareVersions(cur, r.minVersion) < 0;
      const snoozed = read(SNOOZE_KEY) === `${r.version}|${today()}`;
      if (required || !snoozed) {
        setRelease(r);
        setMode(required ? "required" : "update");
      }
    } else if (cmp === 0 && read(SEEN_KEY) !== cur) {
      setRelease(r);
      setMode("whatsNew");
    }
  }, [mode]);

  const later = () => {
    if (!release || mode !== "update") return;
    write(SNOOZE_KEY, `${release.version}|${today()}`);
    setMode(null);
  };
  const seen = () => {
    write(SEEN_KEY, current);
    setMode(null);
  };
  return { release, mode, current, check, later, seen };
}

/** Mount once at the root of the Android app (also on the login screen). */
export function NativeReleaseCheck() {
  const native = isNativeApp();
  const { release, mode, current, check, later, seen } = useReleaseCheck();

  useEffect(() => {
    if (!native) return;
    void check();
    let remove: (() => void) | undefined;
    void import("@capacitor/app").then(async ({ App }) => {
      const h = await App.addListener("appStateChange", (s) => {
        if (s.isActive) void check();
      });
      remove = () => void h.remove();
    });
    return () => remove?.();
  }, [native, check]);

  if (!native || !release || !mode) return null;
  return <ReleaseSheet release={release} mode={mode} current={current} onLater={later} onDone={seen} />;
}

/** « Mise à jour disponible » / « Nouveautés » card (iOS ReleaseSheet). */
export function ReleaseSheet({
  release,
  mode,
  current,
  onLater,
  onDone,
}: {
  release: LatestRelease;
  mode: ReleaseMode;
  current: string;
  onLater: () => void;
  onDone: () => void;
}) {
  const url = release.downloadUrl ?? defaultDownloadUrl("android");
  const lines = release.notes
    .split("\n")
    .map((l) => l.replace(/^[\s•\-*]+/, "").trim())
    .filter(Boolean);
  const openUrl = () => {
    if (url) window.open(url, "_system");
  };
  const caption =
    mode === "whatsNew" ? `Nouveautés · version ${release.version}` : mode === "required" ? "Mise à jour obligatoire" : "Mise à jour disponible";

  return (
    <EduFormSheet
      open
      title={release.title}
      subtitle={caption}
      primary={mode === "whatsNew" ? "C’est parti" : url ? "Mettre à jour" : "OK"}
      cancelTitle={mode === "update" ? "Plus tard" : "Fermer"}
      hideCancel={mode === "required"}
      onClose={mode === "required" ? () => {} : mode === "update" ? onLater : onDone}
      onPrimary={mode === "whatsNew" ? onDone : url ? openUrl : mode === "update" ? onLater : () => {}}
      size="large"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[6px] text-white" style={{ backgroundColor: EDU.teal }}>
          {mode === "whatsNew" ? <Sparkles className="h-6 w-6" /> : <ArrowDownToLine className="h-6 w-6" />}
        </span>
        <div className="min-w-0">
          <p className="text-[12px] font-bold" style={{ color: EDU.teal }}>
            {mode === "whatsNew" ? "Merci d’avoir mis à jour" : `Version ${release.version}`}
          </p>
          <p className={cn("text-[13px]", T.muted)}>
            {mode === "whatsNew" ? `Vous utilisez la version ${current}.` : `Vous avez la ${current}`}
          </p>
        </div>
      </div>
      <ul className="space-y-2">
        {lines.map((l) => (
          <li key={l} className={cn("flex gap-2 text-[15px]", T.ink)}>
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: EDU.teal }} />
            <span>{l}</span>
          </li>
        ))}
      </ul>
      {mode === "required" ? (
        <p className="rounded-[6px] bg-[#fffbeb] p-[10px] text-[12px] text-[#92400e]">
          Cette version n’est plus prise en charge : installez la nouvelle pour continuer.
        </p>
      ) : null}
      {mode !== "whatsNew" && !url ? (
        <p className={cn("text-[15px]", T.muted)}>Demandez la nouvelle version à votre école.</p>
      ) : null}
    </EduFormSheet>
  );
}
