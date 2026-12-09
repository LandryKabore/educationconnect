import { PushNotifications } from "@capacitor/push-notifications";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { supabase } from "@/lib/supabase";
import type { AppRole } from "@/lib/types";
import { PushGuard } from "./pushGuard";

/**
 * Push notifications of the Android app (iOS PushManager.swift), with @capacitor/push-notifications
 * (Firebase Cloud Messaging):
 *  - does not ask for OS permission at sign-in (consent deferred);
 *  - may register this phone only when permission is already granted
 *    (rpc ef_register_push_token, platform « android »);
 *  - unregisters it before signing out (rpc ef_unregister_push_token);
 *  - a tapped notification opens the exact screen (and item, see usePushFocus);
 *  - a notification sent to another account / portal says so instead of opening.
 *
 * Payload (FCM data, all strings): screen, kind, refs (JSON array or comma list), for (user id), child.
 */

export type PushStatus = "unsupported" | "prompt" | "granted" | "denied";

/** What a tapped notification points at. Refs look like « note:<id> », « eval:<id> », « msg:<id> »… */
export type PushFocus = { kind: string; refs: string[]; at: number };

/** The ids of the refs of these types (a reminder's id is its last part). */
export function focusIds(f: PushFocus, ...types: string[]): string[] {
  return f.refs.flatMap((ref) => {
    const parts = ref.split(":");
    if (parts.length < 2 || !types.includes(parts[0]!)) return [];
    return [parts[0] === "rappel" ? parts[parts.length - 1]! : parts[1]!];
  });
}

/** Not taken within a minute and a half: a later visit of the screen is not about it. */
export const isFresh = (f: PushFocus) => Date.now() - f.at < 90_000;

/** Pending tap, read by the shell (PushBridge) once the portal is ready. */
export type PendingOpen = {
  screen: string | null;
  kind: string | null;
  refs: string[];
  forUser: string | null;
  child: string | null;
};

// ---------------------------------------------------------------- tiny store
type State = { status: PushStatus; token: string | null; pending: PendingOpen | null; focus: PushFocus | null };
let state: State = { status: Capacitor.isNativePlatform() ? "prompt" : "unsupported", token: null, pending: null, focus: null };
const listeners = new Set<() => void>();
function patch(p: Partial<State>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function usePushState() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
export function takePendingOpen(): PendingOpen | null {
  const p = state.pending;
  if (p) patch({ pending: null });
  return p;
}
export function setPushFocus(f: PushFocus | null) {
  patch({ focus: f });
}

const isAndroid = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
// Never return the plugin from a promise: resolving a promise reads `.then` on the Capacitor proxy,
// which rejects with « PushNotifications.then() is not implemented ».
const loadPlugin = () => PushNotifications;

let firebaseConfiguredCache: boolean | null = null;
export async function isFirebasePushConfigured(): Promise<boolean> {
  if (!isAndroid()) return false;
  if (firebaseConfiguredCache !== null) return firebaseConfiguredCache;
  try {
    const res = await PushGuard.isFirebaseConfigured();
    firebaseConfiguredCache = Boolean(res?.configured);
  } catch {
    firebaseConfiguredCache = false;
  }
  return firebaseConfiguredCache;
}

function parseRefs(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== "string" || !raw) return [];
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v)) return v.map(String);
  } catch {
    /* comma list */
  }
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

function onTap(data: Record<string, unknown> | undefined) {
  const d = data ?? {};
  const str = (k: string) => (typeof d[k] === "string" && d[k] ? (d[k] as string) : null);
  patch({
    pending: { screen: str("screen"), kind: str("kind"), refs: parseRefs(d.refs), forUser: str("for"), child: str("child") },
  });
}

/** Opens a notification's target as if it had been tapped (in-app banner « Ouvrir »). */
export function simulateTap(data: Record<string, unknown>) {
  onTap(data);
}

let listenersReady: Promise<void> | null = null;
let handles: PluginListenerHandle[] = [];
/** Foreground notification: the shell shows it in the app (Android does not show it itself). */
let foregroundHandler: ((title: string, body: string, data: Record<string, unknown>) => void) | null = null;
export function onForegroundPush(fn: typeof foregroundHandler) {
  foregroundHandler = fn;
}

/** Registers the plugin listeners once (at app start, so a tap that launched the app is caught). */
export function initPushListeners(): Promise<void> {
  if (!isAndroid()) return Promise.resolve();
  listenersReady ??= (async () => {
    try {
      const P = loadPlugin();
      handles.push(
        await P.addListener("registration", (t) => {
          patch({ token: t.value });
          void uploadToken(t.value);
        }),
        await P.addListener("registrationError", (e) => console.warn("[push] registration failed", e)),
        await P.addListener("pushNotificationActionPerformed", (a) => onTap(a.notification.data as Record<string, unknown>)),
        await P.addListener("pushNotificationReceived", (n) =>
          foregroundHandler?.(n.title ?? "EduFaso", n.body ?? "", (n.data ?? {}) as Record<string, unknown>),
        ),
      );
      // one channel, high importance: heads-up like the iOS banner
      await P.createChannel({ id: "edufaso", name: "EduFaso", description: "Notes, messages, annonces…", importance: 4, visibility: 1 }).catch(() => {});
    } catch (e) {
      // Web / QA stub / missing native bridge: plugin may report "not implemented".
      console.warn("[push] init listeners skipped", e);
      patch({ status: "unsupported" });
    }
  })();
  return listenersReady;
}

async function uploadToken(token: string) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  // p_platform: needs migration 20261201100000_push_android.sql (FCM tokens)
  const { error } = await supabase.rpc("ef_register_push_token", { p_token: token, p_environment: "production", p_platform: "android" });
  if (error) console.warn("[push] ef_register_push_token", error.message);
}

export async function refreshPushStatus(): Promise<PushStatus> {
  if (!isAndroid()) return "unsupported";
  const P = loadPlugin();
  try {
    const r = await P.checkPermissions();
    const status: PushStatus = r.receive === "granted" ? "granted" : r.receive === "denied" ? "denied" : "prompt";
    patch({ status });
    return status;
  } catch {
    return state.status;
  }
}

/**
 * Registers FCM only when the OS permission is already granted.
 * Never calls requestPermissions — no system or in-app consent prompt.
 */
export async function requestAndRegisterPush() {
  if (!isAndroid()) return;
  await initPushListeners();
  const P = loadPlugin();
  const status = await refreshPushStatus();
  if (status !== "granted") return;
  const configured = await isFirebasePushConfigured();
  if (!configured) {
    console.warn("[push] Firebase non configuré (google-services.json absent) — enregistrement FCM ignoré.");
    return;
  }
  await P.register().catch((e) => console.warn("[push] register", e));
}

/** Before signing out: this phone stops receiving the account's notifications. */
export async function unregisterPush() {
  const token = state.token;
  if (!isAndroid() || !token) return;
  await supabase.rpc("ef_unregister_push_token", { p_token: token }).then(
    () => undefined,
    () => undefined,
  );
}

// ---------------------------------------------------------------- where a notification goes

/** Screen of each kind, used when the payload's screen is missing or unknown (iOS screenOfKind). */
const SCREEN_OF_KIND: Record<string, string> = {
  note: "grades", exercice: "exercises", rappel: "exercises",
  evaluation: "exams", composition: "compositions",
  edt: "timetable", matin: "timetable", bulletin: "bulletin",
  message: "messages", annonce: "announcements", absence: "attendance",
  confirmation: "teacherEvaluations", saisie: "teacherEvaluations", appel: "teacherAttendance",
  aconfirmer: "schoolHomework", bilan: "schoolAttendance", periode: "bulletins", signalement: "signalements",
  classe: "classSpace", moderation: "schoolClassSpace", nouveautes: "dashboard",
};

/** The portal a notification belongs to, when its kind tells (null: any). */
export function portalOfPush(kind: string | null, child: string | null, refs: string[]): AppRole | null {
  if (child) return "parent";
  switch (kind) {
    case "appel": case "saisie": case "confirmation": return "teacher";
    case "aconfirmer": case "bilan": case "periode": case "signalement": case "moderation": return "school_admin";
    case "classe": return "student";
    case "absence": return "parent";
    case "note": case "exercice": case "rappel": case "evaluation": case "bulletin": return "student";
    case "edt": case "composition": case "matin":
      if (refs.some((r) => r.startsWith("edt-t") || r.startsWith("compo-t"))) return "teacher";
      return refs.length === 0 ? null : "student";
    default: return null;
  }
}

const PORTAL_NAME: Record<AppRole, string> = {
  student: "Élève",
  parent: "Parent",
  teacher: "Enseignant",
  school_admin: "Administration",
  super_admin: "Super administrateur",
};

/** « Cette notification est destinée au portail Parent, mais vous êtes connecté au portail Élève… » */
export function otherAccountMessage(portal: AppRole | null, current: AppRole | null) {
  const target = portal ? `au portail ${PORTAL_NAME[portal]}` : "à un autre compte";
  const now = current ? `, mais vous êtes connecté au portail ${PORTAL_NAME[current]}` : "";
  return `Cette notification est destinée ${target}${now}. Pour l’ouvrir, déconnectez-vous puis connectez-vous avec le bon compte.`;
}

/** Web route of an iOS AppScreen for this role (parents: the child's own page). */
export function routeOfScreen(screen: string, role: AppRole, child: string | null): string | null {
  const childPage = (page: string) => (child ? `/enfants/${child}/${page}` : "/enfants");
  if (role === "parent") {
    const map: Record<string, string> = {
      grades: "notes", notes: "notes", childNotes: "notes",
      exercises: "exercices", childExercises: "exercices",
      exams: "devoirs", childExams: "devoirs",
      compositions: "compositions", childCompositions: "compositions",
      timetable: "emploi-du-temps", childTimetable: "emploi-du-temps",
      bulletin: "bulletin", childBulletin: "bulletin",
      attendance: "presences", childAttendance: "presences",
      cahier: "cahier", childCahier: "cahier",
    };
    if (map[screen]) return childPage(map[screen]!);
  }
  const home = role === "school_admin" ? "/ecole" : role === "super_admin" ? "/admin" : "/tableau-de-bord";
  const map: Record<string, string> = {
    dashboard: home,
    profile: "/profil",
    messages: "/messages",
    announcements: "/annonces",
    grades: "/mes-notes",
    notes: "/mes-notes",
    exercises: "/mes-exercices",
    exams: "/mes-examens",
    compositions: "/mes-compositions",
    timetable: "/mon-emploi-du-temps",
    bulletin: "/mon-bulletin",
    attendance: "/mes-presences",
    cahier: "/mon-cahier",
    myTeachers: "/mes-profs",
    classSpace: "/espace-classe",
    teacherTodo: "/a-faire",
    teacherEvaluations: "/devoirs",
    teacherAttendance: "/presences",
    teacherExercises: "/exercices-maison",
    schoolHomework: "/devoirs-ecole",
    schoolAttendance: "/presences-ecole",
    schoolCompositions: "/compositions-ecole",
    bulletins: "/bulletins",
    signalements: "/signalements",
    schoolClassSpace: "/espace-classe-ecole",
  };
  return map[screen] ?? null;
}

/** Resolves a tapped notification: the route to open, or the « autre compte » notice. */
export function resolvePendingOpen(
  p: PendingOpen,
  me: { userId: string | null; role: AppRole | null },
): { route: string; focus: PushFocus | null; child: string | null } | { otherAccount: string } | null {
  const portal = portalOfPush(p.kind, p.child, p.refs);
  const wrongUser = !!p.forUser && p.forUser !== me.userId;
  const wrongPortal = !!portal && portal !== me.role;
  if (wrongUser || wrongPortal) return { otherAccount: otherAccountMessage(portal, me.role) };
  if (!me.role) return null;
  // an évaluation is shown with its exact date on Examens
  const screen = p.kind === "evaluation" ? "exams" : p.screen === "notes" ? "grades" : (p.screen ?? (p.kind ? SCREEN_OF_KIND[p.kind] : null));
  const route = screen ? (routeOfScreen(screen, me.role, p.child) ?? (p.kind ? routeOfScreen(SCREEN_OF_KIND[p.kind] ?? "", me.role, p.child) : null)) : null;
  if (!route) return null;
  return { route, child: p.child, focus: p.kind ? { kind: p.kind, refs: p.refs, at: Date.now() } : null };
}

// ---------------------------------------------------------------- focus on the item

/**
 * Scrolls to the item a tapped notification points at and highlights it for a moment
 * (iOS `.pushFocus` + `.pushHighlight`). `reveal` puts the screen on the right tab / period and
 * returns the `data-push` id to scroll to (null: nothing to point at). Returns the highlighted id.
 *
 *   const hi = usePushFocus(["note"], !isLoading, (f) => { const id = focusIds(f, "note")[0]; return id ?? null; });
 *   <div data-push={n.id} className={pushHighlight(hi === n.id)}>
 */
export function usePushFocus(kinds: string[], ready: boolean, reveal: (f: PushFocus) => string | null): string | null {
  const { focus } = usePushState();
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  const kindsKey = kinds.join(",");
  useEffect(() => {
    if (!ready || !focus || !isFresh(focus) || !kindsKey.split(",").includes(focus.kind)) return;
    setPushFocus(null);
    const id = revealRef.current(focus);
    if (!id) return;
    const t1 = window.setTimeout(() => {
      document.querySelector(`[data-push="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      setHighlighted(id);
    }, 450);
    const t2 = window.setTimeout(() => setHighlighted(null), 450 + 2800);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [ready, focus, kindsKey]);
  return highlighted;
}

/** Teal wash and outline on the item a notification opened. */
export function pushHighlight(on: boolean) {
  return on
    ? "relative outline outline-2 outline-[#0f766e]/90 bg-[#0f766e]/10 transition-[outline-color,background-color] duration-700"
    : "transition-[outline-color,background-color] duration-700";
}
