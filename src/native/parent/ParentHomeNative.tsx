import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowLeftRight, Bell, BookMarked, BookOpen, Calendar, CalendarCheck, ChartColumn, ClipboardList,
  CircleHelp, FileText, GraduationCap, LayoutGrid, MessageSquare, SquarePen, TriangleAlert, Users, UserX,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { getTimeGreeting } from "@/lib/greeting";
import { useAttendancePeriods } from "@/hooks/useAttendancePeriods";
import { cn } from "@/lib/utils";
import { coachTarget, TourHelpButton, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { TEAL_GRADIENT } from "@/native/common/theme";
import { FasoBand, HOME_CARD, INK, MUTED, Panel, PanelEmpty, SUBTLE, TEALT, dayOffsetIso, fmtNumber, frDate, todayIso } from "@/native/eleve/kit";
import { ChildSwitcherBar, deName, useParentChildList, useSelectedChildId, type ParentChild } from "./child";
import { loadParentChildHome, ratePercent, scoreOn20, type ParentChildHome } from "./data";

/**
 * Android parent home = iOS ParentHomeView (design/ios-redesign): sticky child bar, teal banner
 * (greeting · school, name 👋, Enfants / Messages / Annonces, selected child card with Moyenne /
 * Présence / À faire), « À faire » (absences non justifiées 30 j, notes < 6/20 sur 14 j, messages
 * non lus) whose « Voir » opens the precise list, devoirs pour demain, moyennes + présence + 4 weeks
 * strip, devoirs de la semaine, dernières notes, messages, annonces, accès rapide. Tour « parentHome.v3 ».
 */
const C = {
  brand800: "#115e59", teal: "#0f766e", brand600: "#0d9488",
  sky: "#0284c7", rose: "#e11d48", amber: "#d97706", emerald: "#059669", soft: "#f8fafc",
};
const CHILD_COLORS = [
  { fill: "#ccfbf1", text: "#115e59" },
  { fill: "#e0f2fe", text: "#075985" },
  { fill: "#fef3c7", text: "#92400e" },
  { fill: "#ede9fe", text: "#5b21b6" },
  { fill: "#ffe4e6", text: "#9f1239" },
];
const initials = (name: string) => name.split(" ").filter(Boolean).slice(0, 2).map((p) => p.charAt(0)).join("").toUpperCase();
const shortPeriod = (l: string | null | undefined) => (!l ? "—" : l.length > 14 ? `${l.slice(0, 13)}…` : l);
const snippet = (t: string | null | undefined, max: number) => {
  const s = (t ?? "").replace(/\n/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const shortDate = (iso: string) => frDate(iso.slice(0, 10), "d MMM");
function relative(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "always", style: "short" });
  if (diff < 3600) return rtf.format(-Math.max(1, Math.round(diff / 60)), "minute");
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), "hour");
  if (diff < 86400 * 7) return rtf.format(-Math.round(diff / 86400), "day");
  return rtf.format(-Math.round(diff / (86400 * 7)), "week");
}
const averageColor = (v: number | null | undefined) => (v == null ? "#94a3b8" : v >= 14 ? C.emerald : v >= 10 ? C.sky : C.rose);
const rateColor = (r: number | null) => (r == null ? "#94a3b8" : r >= 95 ? C.emerald : r >= 85 ? C.amber : C.rose);
const statusColor = (s: string) => (s === "absent" ? C.rose : s === "late" ? "#facc15" : s === "excused" ? C.sky : "#34d399");
const statusLabel = (s: string) => (s === "absent" ? "absent" : s === "late" ? "en retard" : s === "excused" ? "absence justifiée" : "présent");

type Msg = { id: string; subject: string | null; body: string | null; created_at: string | null; read_at: string | null; is_announcement: boolean | null; sender: { first_name: string; last_name: string } | null };

export type TodoItem = { id: string; tone: "danger" | "warning" | "info"; text: string; detail: string | null; to: string };

export function todoItems(child: ParentChild, home: ParentChildHome | undefined, unread: number | null): TodoItem[] {
  const out: TodoItem[] = [];
  if (home) {
    const a = home.recentAbsences;
    if (a.length > 0) {
      const detail = a.slice(0, 3).map((r) => [r.matieres?.name, shortDate(r.date)].filter(Boolean).join(" ")).join(" · ");
      out.push({ id: "absences", tone: "danger", text: `${a.length} absence${a.length > 1 ? "s" : ""} non justifiée${a.length > 1 ? "s" : ""}`, detail: detail || null, to: `/enfants/${child.id}/a-faire/absences` });
    }
    const low = home.lowGrades;
    if (low[0]) {
      const v = scoreOn20(low[0]);
      out.push({ id: "low-grades", tone: "warning", text: low.length > 1 ? `${low.length} notes à retravailler` : "1 note à retravailler", detail: `${low[0].matieres?.name ?? "Matière"} · ${v != null ? fmtNumber(v, 1) : "—"}/20`, to: `/enfants/${child.id}/a-faire/notes` });
    }
  }
  if (unread != null && unread > 0) out.push({ id: "unread", tone: "info", text: `${unread} message${unread > 1 ? "s non lus" : " non lu"}`, detail: null, to: "/messages" });
  return out;
}

function tourSteps(count: number, switcher: CoachMarkStep): CoachMarkStep[] {
  const help: CoachMarkStep = {
    id: "parent.help",
    icon: <CircleHelp />,
    title: "Revoir ce guide",
    message: "Touchez ce bouton à tout moment pour relancer la visite.",
    shortMessage: "Touchez ? pour relancer ce guide.",
    skipOnCompact: true,
  };
  if (count === 0) {
    return [
      {
        id: "parent.empty",
        icon: <UserX />,
        title: "Pas encore d’enfant lié",
        shortTitle: "Pas d’enfant lié",
        message: "Quand l’école rattache votre enfant à ce compte, son suivi (notes, présences, devoirs…) apparaîtra ici.",
        shortMessage: "Quand l’école rattache votre enfant, son suivi apparaîtra ici.",
      },
      help,
    ];
  }
  const ref = count === 1 ? "votre enfant" : "l’enfant choisi";
  const steps: CoachMarkStep[] = [
    {
      id: "parent.stats",
      icon: <Users />,
      title: "L’essentiel en un coup d’œil",
      shortTitle: "L’essentiel",
      message: `Moyenne de l’année, présence du Trimestre et nombre de choses à faire pour ${ref}. « Bulletin » ouvre le bulletin.`,
      shortMessage: `Moyenne, présence et à-faire pour ${ref}. « Bulletin » ouvre le détail.`,
    },
  ];
  if (count > 1) {
    steps.unshift(switcher);
  }
  steps.push(
    {
      id: "parent.watch",
      icon: <TriangleAlert />,
      title: "À faire",
      message: "Absences à justifier, notes à retravailler et messages non lus. Touchez « Voir » pour le détail.",
      shortMessage: "Absences, notes à revoir, messages. Touchez « Voir ».",
    },
    {
      id: "parent.results",
      icon: <ChartColumn />,
      title: "Moyennes et présence",
      message: "Moyenne de chaque Trimestre, présence du Trimestre et un carré par jour de classe sur 4 semaines.",
      shortMessage: "Moyennes par Trimestre et présence récente.",
      // Overlaps « L’essentiel » — drop on Galaxy J3-class to keep the tour short.
      skipOnCompact: true,
    },
    {
      id: "parent.week",
      icon: <Calendar />,
      title: "Devoirs de la semaine",
      message: `Exercices et devoirs des 7 prochains jours pour ${ref}.`,
      shortMessage: `Devoirs des 7 prochains jours pour ${ref}.`,
    },
    {
      id: "parent.quick",
      icon: <LayoutGrid />,
      title: "Accès rapide",
      message: `Notes, bulletin, présences, emploi du temps, examens, exercices et compositions de ${ref}.`,
      shortMessage: `Raccourcis notes, bulletin, emploi du temps… pour ${ref}.`,
    },
    help,
  );
  return steps;
}

/** The selected child's home data (shared with the « À faire » detail pages). */
export function useParentChildHome(childId: string | undefined) {
  const periods = useAttendancePeriods();
  const trimester = periods.find((p) => p.key === "trimester") ?? null;
  return {
    trimester,
    ...useQuery({
      queryKey: ["native-parent", "home", childId, trimester?.from ?? null, trimester?.to ?? null],
      enabled: !!childId,
      queryFn: () => loadParentChildHome(childId!, trimester),
    }),
  };
}

function Ring({ fraction, label, color }: { fraction: number | null; label: string; color: string }) {
  const r = 21;
  const len = 2 * Math.PI * r;
  const f = Math.min(Math.max(fraction ?? 0, 0), 1);
  return (
    <span className="relative inline-flex h-[50px] w-[50px] shrink-0 items-center justify-center">
      <svg viewBox="0 0 50 50" className="absolute inset-0 -rotate-90">
        <circle cx="25" cy="25" r={r} fill="none" stroke={C.soft} strokeWidth="5" className="dark:stroke-white/10" />
        <circle cx="25" cy="25" r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${len * f} ${len}`} />
      </svg>
      <span className={cn("relative text-[12px] font-bold tabular-nums", INK)}>{label}</span>
    </span>
  );
}

const CardLabel = ({ children }: { children: string }) => (
  <p className={cn("text-[11px] font-semibold uppercase tracking-[0.6px]", MUTED)}>{children}</p>
);
const CardButton = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className={cn("mt-auto inline-flex min-h-11 w-full items-center justify-center rounded-[6px] border border-[#0f766e]/30 text-[13px] font-semibold", TEALT)}>
    {children}
  </Link>
);

function BannerStat({ label, value, hint, to }: { label: string; value: string; hint: string; to?: string }) {
  const body = (
    <>
      <p className="truncate text-[10px] font-semibold uppercase tracking-[0.6px] text-white/70">{label}</p>
      <p className="mt-1 text-[22px] font-bold tabular-nums leading-tight text-white">{value}</p>
      <p className="mt-0.5 line-clamp-2 text-[11px] text-white/85">{hint}</p>
    </>
  );
  const cls = "block min-h-[84px] min-w-0 flex-1 rounded-[6px] border border-white/15 bg-white/10 p-[10px] text-left";
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function ParentHomeNative() {
  const { user, profile, schools } = useAuth();
  const { data: children = [], isLoading: childrenLoading, isError: childrenError, refetch: refetchChildren } = useParentChildList();
  const [storedId, setSelected] = useSelectedChildId();
  const selected = children.find((c) => c.id === storedId) ?? children[0];
  useEffect(() => {
    if (selected && selected.id !== storedId) setSelected(selected.id);
  }, [selected, storedId, setSelected]);

  const { data: inbox = [] } = useQuery({
    queryKey: ["native-parent", "inbox", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, subject, body, created_at, read_at, is_announcement, sender:profils!messages_sender_id_fkey(first_name, last_name)")
        .eq("recipient_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as unknown as Msg[];
    },
  });
  const unreadMessages = inbox.filter((m) => !m.read_at && !m.is_announcement).length;
  const unreadAnnouncements = inbox.filter((m) => !m.read_at && m.is_announcement).length;
  const latestMessages = inbox.filter((m) => !m.is_announcement).slice(0, 3);
  const latestAnnouncements = inbox.filter((m) => m.is_announcement).slice(0, 2);

  const { data: home, isError: homeError, refetch: refetchHome, trimester } = useParentChildHome(selected?.id);
  const ready = !childrenLoading;

  // tour (the « Changer d’enfant » step waits until the parent really uses the bar)
  const [switches, setSwitches] = useState(0);
  const base = useRef<number | null>(null);
  const switcher = useRef<CoachMarkStep>({
    id: "child.switcher",
    icon: <ArrowLeftRight />,
    title: "Changer d’enfant",
    message: "Vous avez plusieurs enfants. Essayez maintenant : touchez le prénom d’un autre enfant dans la barre en haut.",
    shortMessage: "Touchez le prénom d’un autre enfant en haut.",
    requiresAction: true,
  });
  switcher.current.doneMessage = selected
    ? `Voilà ! Toute la page affiche maintenant le suivi ${deName(selected.firstName)}. Le bouton plein, en haut, montre toujours l’enfant affiché.`
    : "Voilà ! Toute la page affiche maintenant le suivi de cet enfant. Le bouton plein, en haut, montre toujours l’enfant affiché.";
  const tour = useTabTour("parentHome.v3", () => tourSteps(children.length, switcher.current), { actionDone: base.current != null && switches > base.current });
  if (!tour.showing) base.current = null;
  else if (base.current == null) base.current = switches;
  useEffect(() => {
    if (ready && (children.length === 0 || home)) tour.autoStartOnce();
  }, [ready, children.length, home, tour]);

  const parentName = `${profile?.first_name ?? ""} ${profile?.last_name ?? ""}`.trim();
  const schoolName = schools?.[0]?.name ?? null;
  const first = selected?.firstName ?? "";
  const color = selected ? CHILD_COLORS[Math.max(0, children.indexOf(selected)) % CHILD_COLORS.length]! : CHILD_COLORS[0]!;
  const todos = useMemo(() => (selected ? todoItems(selected, home, unreadMessages) : []), [selected, home, unreadMessages]);
  const todoCount = selected ? todoItems(selected, home, null).length : 0;
  const avg = home?.annual?.annualAverage ?? null;
  const rate = ratePercent(home?.attendance ?? null);
  const today = todayIso();
  const tomorrow = dayOffsetIso(1);
  const base_ = selected ? `/enfants/${selected.id}` : "/enfants";

  if (!ready) {
    return (
      <div className="space-y-4 pt-2" aria-label="Chargement en cours">
        <div className="h-[260px] animate-pulse rounded-[8px] bg-[#0f766e]/25" />
        {[0, 1, 2].map((i) => <div key={i} className={cn(HOME_CARD, "h-[120px] animate-pulse")} />)}
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      {children.length > 1 && selected ? (
        <div style={{ ["--parent-child-bar" as string]: "96px" }}>
          <ChildSwitcherBar
            kids={children}
            selectedId={selected.id}
            onSelect={(id) => {
              if (id === selected.id) return;
              setSwitches((n) => n + 1);
              setSelected(id);
            }}
          />
        </div>
      ) : null}

      {/* banner */}
      <section className="relative overflow-hidden rounded-[8px] text-white" style={{ background: TEAL_GRADIENT, boxShadow: "0 8px 14px rgba(17,94,89,0.25)" }}>
        <span className="pointer-events-none absolute right-[-90px] top-[-110px] h-[260px] w-[260px] rounded-full bg-white/[0.06]" aria-hidden />
        <span className="pointer-events-none absolute bottom-[-120px] left-[-20px] h-[220px] w-[220px] rounded-full bg-white/[0.04]" aria-hidden />
        <div className="relative space-y-5 p-5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <p className="line-clamp-2 text-[12px] font-semibold uppercase tracking-[1.4px] text-white/70">
                {[getTimeGreeting(), schoolName].filter(Boolean).join(" · ")}
              </p>
              <h1 className="line-clamp-2 text-[28px] font-bold leading-tight tracking-[-0.4px]">{parentName ? `${parentName} 👋` : "…"}</h1>
              <p className="text-[15px] font-medium text-white/85">Le suivi scolaire de vos enfants, au même endroit.</p>
            </div>
            <TourHelpButton onDark onClick={tour.start} {...coachTarget("parent.help")} />
          </div>
          <div className="flex gap-2.5">
            <BannerStat label={children.length > 1 ? "Enfants" : "Enfant"} value={String(children.length)} hint={children.length === 0 ? "aucun lié" : children.map((c) => c.firstName).join(", ")} />
            <BannerStat label="Messages" value={String(unreadMessages)} hint={unreadMessages === 0 ? "tout est lu" : unreadMessages > 1 ? "non lus" : "non lu"} to="/messages" />
            <BannerStat label="Annonces" value={String(unreadAnnouncements)} hint={unreadAnnouncements === 0 ? "rien de nouveau" : unreadAnnouncements > 1 ? "nouvelles" : "nouvelle"} to="/annonces" />
          </div>
          {selected ? (
            <div className="space-y-3.5 rounded-[6px] bg-white p-[18px] dark:bg-[var(--surface)]" {...coachTarget("parent.stats")}>
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] text-[15px] font-bold" style={{ background: color.fill, color: color.text }}>
                  {initials(selected.fullName)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-[17px] font-bold", INK)}>{selected.fullName}</p>
                  <p className={cn("truncate text-[15px]", MUTED)}>{home?.className ?? selected.className ?? "Sans classe"}</p>
                </div>
                <Link to={`${base_}/bulletin`} className="inline-flex min-h-11 items-center rounded-[6px] px-2.5 text-[11px] font-bold" style={{ color: "#075985", background: "#e0f2fe" }}>
                  BULLETIN
                </Link>
              </div>
              <div className="h-px bg-[#e2e8f0]/70 dark:bg-white/10" />
              <div className={cn("flex items-center", !home && "animate-pulse")}>
                {[
                  { l: "Moyenne", v: avg != null ? fmtNumber(avg, 2) : "—", c: (avg ?? 20) < 10 ? C.rose : undefined },
                  { l: "Présence", v: rate != null ? `${rate} %` : "—", c: undefined },
                  { l: "À faire", v: home ? String(todoCount) : "—", c: todoCount > 0 ? C.rose : C.emerald },
                ].map((s, i) => (
                  <div key={s.l} className={cn("flex-1 space-y-0.5 text-center", i > 0 && "border-l border-[#e2e8f0]/70 dark:border-white/10")}>
                    <p className={cn("text-[10px] font-semibold uppercase tracking-[0.6px]", MUTED)}>{s.l}</p>
                    <p className={cn("text-[20px] font-bold tabular-nums", !s.c && INK)} style={s.c ? { color: s.c } : undefined}>{s.v}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 rounded-[6px] bg-white/10 p-4">
              <p className="text-[11px] font-semibold tracking-[1px] text-white/70">MES ENFANTS</p>
              <p className="text-[17px] font-semibold">Aucun enfant lié pour le moment</p>
            </div>
          )}
        </div>
        <FasoBand />
      </section>

      {childrenError || homeError || home?.failed ? (
        <div className={cn(HOME_CARD, "flex items-start gap-3 p-4")}>
          <AlertTriangle className="h-5 w-5 shrink-0 text-orange-500" />
          <div className="space-y-1">
            <p className={cn("text-[15px] font-semibold", INK)}>Certaines données n’ont pas pu être chargées.</p>
            <button type="button" className={cn("min-h-11 text-[15px] font-semibold", TEALT)} onClick={() => { void refetchChildren(); void refetchHome(); }}>
              Réessayer
            </button>
          </div>
        </div>
      ) : null}

      {!selected ? (
        <div className={cn(HOME_CARD, "flex items-start gap-3 p-4")} {...coachTarget("parent.empty")}>
          <Users className="h-6 w-6 shrink-0 text-[#0f766e]" />
          <div className="space-y-1">
            <p className={cn("text-[17px] font-semibold", INK)}>Aucun enfant lié à votre compte</p>
            <p className={cn("text-[15px]", MUTED)}>Demandez à l’école de lier votre compte à vos enfants. Vous retrouverez ici leurs notes, présences et devoirs.</p>
          </div>
        </div>
      ) : (
        <>
          {/* À faire */}
          {todos.length > 0 ? (
            <section
              className={cn("space-y-2.5 rounded-[8px] border p-3.5", todos.some((t) => t.tone === "danger") ? "border-[#fecdd3] bg-[#fff1f2] dark:border-rose-500/30 dark:bg-rose-500/10" : "border-[#fde68a] bg-[#fffbeb] dark:border-amber-500/30 dark:bg-amber-500/10")}
              {...coachTarget("parent.watch")}
            >
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0f172a]/80 dark:text-slate-200"><TriangleAlert className="h-3.5 w-3.5" /> À FAIRE</p>
              <div>
                {todos.map((t, i) => (
                  <div key={t.id} className={cn("flex items-center gap-3 py-2", i > 0 && "border-t border-black/5 dark:border-white/10")}>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold" style={{ color: t.tone === "danger" ? "#9f1239" : t.tone === "warning" ? "#78350f" : undefined }}>
                        <span className={t.tone === "info" ? INK : "dark:brightness-[1.8]"}>{t.text}</span>
                      </p>
                      {t.detail ? <p className={cn("text-[12px]", MUTED)}>{t.detail}</p> : null}
                    </div>
                    <Link to={t.to} className={cn("inline-flex min-h-11 items-center rounded-[6px] bg-white px-3.5 text-[15px] font-semibold dark:bg-[var(--surface)]", INK)}>
                      {t.id === "unread" ? "Lire" : "Voir"}
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Devoirs pour demain (cahier de textes) */}
          {home ? (
            <Panel icon={<BookMarked />} title={`Devoirs ${deName(first)} pour demain`} subtitle="Cahier de textes" actionTitle="Voir le cahier de textes" to={`${base_}/cahier`}>
              {home.cahierHomework.length === 0 ? (
                <PanelEmpty text="Rien à faire pour demain." />
              ) : (
                <div className="space-y-3">
                  {[
                    { t: "Pour demain", items: home.cahierHomework.filter((e) => e.homework_due?.slice(0, 10) === tomorrow), tone: C.amber },
                    { t: "Plus tard", items: home.cahierHomework.filter((e) => (e.homework_due?.slice(0, 10) ?? "") > tomorrow).slice(0, 3), tone: "#64748b" },
                  ].filter((g) => g.items.length > 0).map((g) => (
                    <div key={g.t} className="space-y-1.5">
                      <p className="flex items-center gap-1.5">
                        <span className={cn("text-[12px] font-semibold", INK)}>{g.t}</span>
                        <span className="rounded-[3px] px-1.5 text-[11px] font-bold text-white" style={{ background: g.tone }}>{g.items.length}</span>
                      </p>
                      {g.items.map((e) => (
                        <div key={e.id} className="space-y-0.5 rounded-[6px] bg-[#f8fafc] p-2.5 dark:bg-white/[0.04]">
                          <p className={cn("text-[15px] font-semibold", INK)}>{e.matieres?.name ?? "Matière"}</p>
                          <p className={cn("line-clamp-3 text-[13px]", MUTED)}>{e.homework}</p>
                          {e.homework_due && e.homework_due.slice(0, 10) !== tomorrow ? (
                            <p className="text-[12px] font-semibold" style={{ color: C.amber }}>Pour le {frDate(e.homework_due.slice(0, 10), "EEEE d MMMM")}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          ) : null}

          {/* Moyennes + présence + assiduité */}
          <div className="space-y-3" {...coachTarget("parent.results")}>
            <div className="grid grid-cols-2 gap-3">
              <div className={cn(HOME_CARD, "flex flex-col gap-2.5 p-3.5")}>
                <CardLabel>{`Moyennes ${deName(first)} · année`}</CardLabel>
                {!home ? (
                  <div className="h-[60px] animate-pulse rounded bg-[#f8fafc] dark:bg-white/5" />
                ) : (
                  <>
                    <div className="flex items-center gap-2.5">
                      <Ring fraction={avg != null ? avg / 20 : null} label={avg != null ? fmtNumber(avg, 1) : "—"} color={averageColor(avg)} />
                      <div className="min-w-0">
                        <p className={cn("text-[12px] font-semibold", INK)}>Annuelle</p>
                        <p className={cn("text-[12px] tabular-nums", MUTED)}>{avg != null ? `${fmtNumber(avg, 2)} /20` : "— /20"}</p>
                      </div>
                    </div>
                    {(home.annual?.trimesters ?? []).length === 0 ? (
                      <p className={cn("text-[12px]", MUTED)}>Aucune note publiée.</p>
                    ) : (
                      <div className="flex gap-1">
                        {(home.annual?.trimesters ?? []).slice(0, 3).map((t) => (
                          <div key={t.periodLabel} className="min-w-0 flex-1 rounded-[4px] bg-[#f8fafc] px-1 py-1 text-center dark:bg-white/[0.04]">
                            <p className={cn("truncate text-[9px]", MUTED)}>{shortPeriod(t.periodLabel)}</p>
                            <p className={cn("text-[12px] font-semibold tabular-nums", INK)}>{t.generalAverage != null ? fmtNumber(t.generalAverage, 2) : "—"}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
                <CardButton to={`${base_}/notes`}>Voir les notes</CardButton>
              </div>
              <div className={cn(HOME_CARD, "flex flex-col gap-2.5 p-3.5")}>
                <CardLabel>{`Présence ${deName(first)}${trimester ? ` · ${shortPeriod(trimester.label)}` : ""}`}</CardLabel>
                {!home ? (
                  <div className="h-[60px] animate-pulse rounded bg-[#f8fafc] dark:bg-white/5" />
                ) : (
                  <>
                    <div className="flex items-center gap-2.5">
                      <Ring fraction={rate != null ? rate / 100 : null} label={rate != null ? `${rate} %` : "—"} color={rateColor(rate)} />
                      {home.attendance && home.attendance.total > 0 ? (
                        <div className="min-w-0">
                          <p className={cn("text-[12px] font-semibold", INK)}>{`${home.attendance.absent + home.attendance.excused} absence${home.attendance.absent + home.attendance.excused > 1 ? "s" : ""}`}</p>
                          <p className={cn("text-[12px]", MUTED)}>{`${home.attendance.late} retard${home.attendance.late > 1 ? "s" : ""}`}</p>
                        </div>
                      ) : null}
                    </div>
                    {!home.attendance || home.attendance.total === 0 ? <p className={cn("text-[12px]", MUTED)}>Aucun cours enregistré.</p> : null}
                  </>
                )}
                <CardButton to={`${base_}/presences`}>Voir les présences</CardButton>
              </div>
            </div>
            <div className={cn(HOME_CARD, "space-y-2.5 p-3.5")}>
              <CardLabel>{`Assiduité ${deName(first)} · 4 dernières semaines`}</CardLabel>
              {!home ? (
                <div className="h-[22px] rounded bg-[#f8fafc] dark:bg-white/5" />
              ) : home.strip.length === 0 ? (
                <p className={cn("text-[12px]", MUTED)}>Aucun cours enregistré ces 4 dernières semaines.</p>
              ) : (
                <div className="grid w-fit gap-1" style={{ gridTemplateColumns: "repeat(14, 16px)" }}>
                  {home.strip.map((d) => (
                    <span key={d.date} className="h-4 w-4 rounded-[4px]" style={{ background: statusColor(d.status) }} title={`${shortDate(d.date)} : ${statusLabel(d.status)}`} aria-label={`${shortDate(d.date)} : ${statusLabel(d.status)}`} />
                  ))}
                </div>
              )}
              <p className={cn("text-[11px]", MUTED)}>Vert présent · rouge absent · jaune retard · bleu justifié (un carré par jour de classe)</p>
              <CardButton to={`${base_}/presences`}>Voir le détail</CardButton>
            </div>
          </div>

          {/* Devoirs de la semaine */}
          <Panel icon={<ClipboardList />} title={`Devoirs ${deName(first)} cette semaine`} subtitle="Exercices et devoirs des 7 prochains jours" actionTitle="Tous les exercices" to={`${base_}/exercices`} coach="parent.week">
            {!home ? (
              <div className="h-[60px] animate-pulse rounded bg-[#f8fafc] dark:bg-white/5" />
            ) : !home.classId ? (
              <PanelEmpty text="Cet enfant n’est pas encore inscrit dans une classe." />
            ) : home.weekHomework.length === 0 ? (
              <PanelEmpty text="Rien à rendre cette semaine." />
            ) : (
              <div className="space-y-2">
                {home.weekHomework.map((r) => {
                  const d = (r.eval_date ?? "").slice(0, 10);
                  const isExam = r.type === "examen";
                  return (
                    <Link key={r.id} to={`${base_}/${isExam ? "devoirs" : "exercices"}`} className="flex min-h-11 items-center gap-3 rounded-[6px] bg-[#f8fafc] p-2.5 dark:bg-white/[0.04]">
                      <div className="min-w-0 flex-1">
                        <p className={cn("truncate text-[15px] font-semibold", INK)}>{[r.matieres?.name, r.title].filter((x) => x && x.trim()).join(" · ")}</p>
                        <p className={cn("text-[12px]", MUTED)}>{(isExam ? "Devoir" : "Exercice") + (r.start_time ? ` · ${r.start_time.slice(0, 5).replace(":", "h")}` : "")}</p>
                      </div>
                      <span className="shrink-0 rounded-[4px] px-2 py-1 text-[11px] font-bold text-white" style={{ background: d === today ? C.rose : C.amber }}>
                        {d === today ? "Aujourd’hui" : frDate(d, "EEE d MMM")}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* Dernières notes */}
          <Panel icon={<BookOpen />} title={`Dernières notes ${deName(first)}`} subtitle="Publiées par ses enseignants" actionTitle="Toutes les notes" to={`${base_}/notes`}>
            {!home ? (
              <div className="h-[60px] animate-pulse rounded bg-[#f8fafc] dark:bg-white/5" />
            ) : home.recentGrades.filter((g) => !g.is_absent).length === 0 ? (
              <PanelEmpty text="Aucune note publiée pour le moment." />
            ) : (
              <div className="space-y-2">
                {home.recentGrades.filter((g) => !g.is_absent).slice(0, 4).map((g) => {
                  const v = scoreOn20(g);
                  return (
                    <div key={g.id} className="flex items-center gap-3 rounded-[6px] bg-[#f8fafc] p-2.5 dark:bg-white/[0.04]">
                      <div className="min-w-0 flex-1">
                        <p className={cn("truncate text-[15px] font-semibold", INK)}>{g.matieres?.name ?? "Matière"}</p>
                        <p className={cn("text-[12px]", MUTED)}>{[g.period_label, g.created_at ? shortDate(g.created_at) : null].filter(Boolean).join(" · ")}</p>
                      </div>
                      <p className="shrink-0">
                        <span className="text-[20px] font-bold tabular-nums" style={{ color: v == null ? "#64748b" : v >= 10 ? undefined : C.rose }}>
                          <span className={v != null && v >= 10 ? INK : undefined}>{v != null ? fmtNumber(v, 1) : "—"}</span>
                        </span>
                        <span className={cn("ml-0.5 text-[12px]", MUTED)}>/ 20</span>
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel icon={<MessageSquare />} title="Messages" subtitle="École et enseignants" actionTitle="Voir tous les messages" to="/messages">
            {latestMessages.length === 0 ? (
              <PanelEmpty text="Aucun message pour le moment." />
            ) : (
              <div className="space-y-2">
                {latestMessages.map((m) => (
                  <Link key={m.id} to="/messages" className={cn("block space-y-0.5 rounded-[6px] border p-2.5", m.read_at ? "border-transparent bg-[#f8fafc] dark:bg-white/[0.04]" : "border-[#0f766e]/20 bg-[#f0fdfa] dark:bg-teal-500/10")}>
                    <p className="flex items-baseline gap-1.5">
                      <span className={cn("truncate text-[15px] font-semibold", INK)}>{m.sender ? `${m.sender.first_name} ${m.sender.last_name}`.trim() : "Expéditeur"}</span>
                      {!m.read_at ? <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#0f766e]" /> : null}
                      <span className={cn("ml-auto shrink-0 text-[11px]", SUBTLE)}>{relative(m.created_at)}</span>
                    </p>
                    <p className={cn("truncate text-[13px] font-semibold", INK)}>{m.subject?.trim() ? m.subject : "Sans objet"}</p>
                    <p className={cn("truncate text-[12px]", MUTED)}>{snippet(m.body, 64)}</p>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          <Panel icon={<Bell />} title="Annonces de l’école" subtitle="Infos officielles de l’administration" actionTitle="Voir les annonces" to="/annonces">
            {latestAnnouncements.length === 0 ? (
              <PanelEmpty text="Aucune annonce pour le moment." />
            ) : (
              <div className="space-y-2">
                {latestAnnouncements.map((m) => (
                  <Link key={m.id} to="/annonces" className="block space-y-1 rounded-[6px] bg-[#f8fafc] p-2.5 dark:bg-white/[0.04]">
                    <p className="flex items-baseline gap-2">
                      <span className={cn("truncate text-[15px] font-semibold", INK)}>{m.subject?.trim() ? m.subject : "Annonce"}</span>
                      <span className={cn("ml-auto shrink-0 text-[11px]", SUBTLE)}>{m.created_at ? frDate(m.created_at.slice(0, 10), "d/MM/yyyy") : ""}</span>
                    </p>
                    <p className={cn("line-clamp-2 text-[13px]", MUTED)}>{snippet(m.body, 110)}</p>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          {/* Accès rapide */}
          <section className={cn(HOME_CARD, "space-y-2.5 p-4")} {...coachTarget("parent.quick")}>
            <CardLabel>{`Accès rapide · ${first}`}</CardLabel>
            <div className="grid grid-cols-2 gap-2">
              {[
                { t: "Notes", i: <BookOpen />, to: "notes" },
                { t: "Bulletin", i: <FileText />, to: "bulletin" },
                { t: "Présences", i: <CalendarCheck />, to: "presences" },
                { t: "Emploi du temps", i: <Calendar />, to: "emploi-du-temps" },
                { t: "Examens", i: <ClipboardList />, to: "devoirs" },
                { t: "Exercices", i: <SquarePen />, to: "exercices" },
                { t: "Compositions", i: <GraduationCap />, to: "compositions" },
              ].map((q) => (
                <Link key={q.t} to={`${base_}/${q.to}`} className="flex min-h-11 items-center gap-2 rounded-[6px] border border-[#e2e8f0] px-3 text-[15px] font-semibold dark:border-[var(--border)]">
                  <span className={cn("[&>svg]:h-4 [&>svg]:w-4", TEALT)}>{q.i}</span>
                  <span className={INK}>{q.t}</span>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
      {tour.overlay}
    </div>
  );
}
