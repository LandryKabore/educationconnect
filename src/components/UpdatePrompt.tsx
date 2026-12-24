import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw, Sparkles } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui";
import { APP_VERSION, BUILD_ID } from "@/lib/appInfo";
import {
  compareVersions,
  currentReleasePlatform,
  defaultDownloadUrl,
  fetchLatestReleases,
  type LatestRelease,
} from "@/lib/releases";

const SEEN_KEY = "edufaso.release.seen";
const SNOOZE_KEY = "edufaso.release.snoozed";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: shown again next time */
  }
}

function Notes({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
      {text
        .split("\n")
        .map((l) => l.replace(/^\s*[•\-*]\s*/, "").trim())
        .filter(Boolean)
        .map((l) => (
          <li key={l} className="flex gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" />
            <span>{l}</span>
          </li>
        ))}
    </ul>
  );
}

const RELOAD_TARGET_KEY = "edufaso.reload.target";
const HARD_RELOAD_KEY = "edufaso.reload.hard";

function session(key: string, value?: string | null) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
  return null;
}

/**
 * Last resort when a reload still opened the old version: the service worker kept serving
 * its cached copy. Drop it and its caches, then reload once from the network.
 */
async function hardReloadToNewVersion(target: string) {
  if (session(HARD_RELOAD_KEY) === target) {
    window.location.reload(); // already cleared for this version: a plain reload
    return;
  }
  session(HARD_RELOAD_KEY, target);
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    /* reload anyway */
  }
  window.location.reload();
}

/** Fetches the new service worker (so the reload gets the new files), then reloads. */
async function reloadToNewVersion(target?: string) {
  if (target) session(RELOAD_TARGET_KEY, target);
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.update();
      const incoming = reg.installing ?? reg.waiting;
      if (incoming) {
        incoming.postMessage({ type: "SKIP_WAITING" });
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          setTimeout(done, 8000);
          incoming.addEventListener("statechange", () => {
            if (incoming.state === "activated" || incoming.state === "redundant") done();
          });
        });
      }
    }
  } catch {
    /* reload anyway */
  }
  window.location.reload();
}

/** True while the person is typing or a dialog is open: reloading then would lose their work. */
function busy() {
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return true;
  return !!document.querySelector('[role="dialog"], [aria-modal="true"]');
}

/**
 * Web: a new deployment is applied by itself at a safe moment, with no button to press:
 * when the tab is in the background, on the next page change, or after 30 s without
 * typing or an open dialog.
 */
function useAutoReload(active: boolean, target?: string) {
  const location = useLocation();
  const firstPath = useRef(location.pathname);
  const started = useRef(false);

  const go = () => {
    if (started.current) return;
    started.current = true;
    // a reload to this version already happened and the old one came back: clear the cache
    if (target && session(RELOAD_TARGET_KEY) === target) void hardReloadToNewVersion(target);
    else void reloadToNewVersion(target);
  };

  // just reloaded to this version and still on the old one: fix it right away
  useEffect(() => {
    if (active && target && session(RELOAD_TARGET_KEY) === target && session(HARD_RELOAD_KEY) !== target) go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, target]);

  // tab hidden or returning to it
  useEffect(() => {
    if (!active) return;
    if (document.visibilityState === "hidden") go();
    const onVis = () => {
      if (document.visibilityState === "hidden") go();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // the person moves to another page
  useEffect(() => {
    if (!active) {
      firstPath.current = location.pathname;
      return;
    }
    if (location.pathname !== firstPath.current) go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, location.pathname]);

  // idle: nothing being typed, no dialog open, for 30 s
  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    const touch = () => (last = Date.now());
    const events = ["keydown", "pointerdown", "input"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - last >= 30_000 && !busy()) go();
    }, 5_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}

/**
 * New version of the app:
 *  - web: applied by itself (useAutoReload); a slim note says it is coming;
 *  - Android / Windows / Mac apps: « Mise à jour disponible » with the download link
 *    (required, without « Plus tard », below the minimum version);
 *  - just updated: « Nouveautés » once.
 */
export function UpdatePrompt() {
  const platform = currentReleasePlatform();
  const { data } = useQuery({
    queryKey: ["app-releases"],
    queryFn: fetchLatestReleases,
    staleTime: 10 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  const latest: LatestRelease | undefined = data?.[platform];
  const current = APP_VERSION;
  const dev = current === "dev";

  // web: the deployed site's build id; a different one means a new deployment
  const { data: deployed } = useQuery({
    queryKey: ["deployed-build"],
    enabled: platform === "web" && BUILD_ID !== "dev",
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return null;
      return (await res.json()) as { version: string; build: string };
    },
    refetchInterval: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const redeployed = platform === "web" && !!deployed?.build && deployed.build !== BUILD_ID;

  const newer = (!!latest && !dev && compareVersions(latest.version, current) > 0) || redeployed;
  const required = !!latest?.minVersion && !dev && compareVersions(current, latest.minVersion) < 0;
  const snoozed = read(SNOOZE_KEY) === `${latest?.version}|${new Date().toDateString()}`;
  const [closed, setClosed] = useState(false);

  useAutoReload(platform === "web" && redeployed, deployed?.build);

  // on the version we reloaded to: forget the attempt
  useEffect(() => {
    if (platform !== "web" || !deployed?.build || redeployed) return;
    session(RELOAD_TARGET_KEY, null);
    session(HARD_RELOAD_KEY, null);
  }, [platform, deployed?.build, redeployed]);

  // « Nouveautés »: this version's notes, once
  const [whatsNew, setWhatsNew] = useState<LatestRelease | null>(null);
  useEffect(() => {
    if (!latest || dev || newer) return;
    if (compareVersions(latest.version, current) !== 0) return;
    if (read(SEEN_KEY) === current) return;
    setWhatsNew(latest);
  }, [latest, current, dev, newer]);

  if (platform === "web") {
    return (
      <>
        {redeployed ? (
          <div className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-2 bg-brand-700 px-4 py-1.5 text-xs text-white">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              Nouvelle version d’EduFaso{deployed?.version ? ` (${deployed.version})` : ""} : elle s’installe toute seule dans un instant.
            </span>
            <button
              type="button"
              onClick={() =>
                deployed?.build && session(RELOAD_TARGET_KEY) === deployed.build
                  ? void hardReloadToNewVersion(deployed.build)
                  : void reloadToNewVersion(deployed?.build)
              }
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold underline-offset-2 hover:underline"
            >
              <RefreshCw className="h-3 w-3" /> Maintenant
            </button>
          </div>
        ) : null}
        <WhatsNew release={whatsNew} onClose={() => (write(SEEN_KEY, current), setWhatsNew(null))} />
      </>
    );
  }

  const url = latest?.downloadUrl ?? defaultDownloadUrl(platform);
  // Windows / Mac apps check GitHub Releases themselves (electron/updater.cjs)
  const selfUpdating = platform === "windows" || platform === "mac";
  const showUpdate = !selfUpdating && newer && (required || (!snoozed && !closed));
  return (
    <>
      <Modal
        open={showUpdate}
        title={required ? "Mise à jour obligatoire" : "Mise à jour disponible"}
        onClose={() => {
          if (required) return;
          write(SNOOZE_KEY, `${latest?.version}|${new Date().toDateString()}`);
          setClosed(true);
        }}
      >
        {latest ? (
          <div className="space-y-4">
            <div>
              <p className="text-sm text-slate-500">
                Version {latest.version} · vous avez la {current}
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-50">{latest.title}</p>
            </div>
            <Notes text={latest.notes} />
            {required ? (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Cette version n’est plus prise en charge : installez la nouvelle pour continuer.</p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              {!required ? (
                <Button
                  variant="outline"
                  className="rounded-md"
                  onClick={() => {
                    write(SNOOZE_KEY, `${latest.version}|${new Date().toDateString()}`);
                    setClosed(true);
                  }}
                >
                  Plus tard
                </Button>
              ) : null}
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">
                  <Download className="h-4 w-4" /> Télécharger la mise à jour
                </a>
              ) : (
                <p className="text-sm text-slate-500">Demandez la nouvelle version à votre école.</p>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
      <WhatsNew release={whatsNew} onClose={() => (write(SEEN_KEY, current), setWhatsNew(null))} />
    </>
  );
}

function WhatsNew({ release, onClose }: { release: LatestRelease | null; onClose: () => void }) {
  return (
    <Modal open={!!release} title={`Nouveautés · version ${release?.version ?? ""}`} onClose={onClose}>
      {release ? (
        <div className="space-y-4">
          <p className="text-lg font-bold text-slate-900 dark:text-slate-50">{release.title}</p>
          <Notes text={release.notes} />
          <div className="flex justify-end">
            <Button className="rounded-md" onClick={onClose}>
              C’est parti
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
