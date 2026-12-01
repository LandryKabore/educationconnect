import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  BookOpen,
  CalendarDays,
  ChartColumn,
  ChevronRight,

  ClipboardList,
  FileBarChart,
  FileText,
  Flag,
  ListChecks,
  Mail,
  Megaphone,
  MessageSquareWarning,
  MessagesSquare,
  PenSquare,
  Sparkles,
  Sunrise,
  UserX,
  Award,
  BadgeCheck,
  CalendarClock,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { CARD, EDU, T } from "./theme";
import { refreshPushStatus, requestAndRegisterPush, usePushState } from "./push";

type Kind = { id: string; icon: ReactNode; title: string; detail: string; defaultOn: boolean };
const i = (C: typeof Bell) => <C className="h-4 w-4" />;

const NEW_VERSION: Kind = { id: "nouveautes", icon: i(Sparkles), title: "Nouveautés", detail: "Quand une nouvelle version d’EduFaso sort", defaultOn: true };

/** Same lists as iOS PushPrefsCard (stored in ef_push_prefs). */
export const PUSH_KINDS: Record<"student" | "parent" | "teacher" | "school_admin", Kind[]> = {
  school_admin: [
    { id: "aconfirmer", icon: i(BadgeCheck), title: "Évaluations à confirmer", detail: "Quand un enseignant propose une évaluation", defaultOn: true },
    { id: "bilan", icon: i(FileBarChart), title: "Bilan du jour", detail: "À 17h30 : absences, retards et appels non faits", defaultOn: true },
    { id: "periode", icon: i(CalendarClock), title: "Fin de Trimestre", detail: "3 jours avant : évaluations encore sans notes", defaultOn: true },
    { id: "signalement", icon: i(MessageSquareWarning), title: "Signalements", detail: "Un problème signalé dans l’application", defaultOn: true },
    { id: "moderation", icon: i(Flag), title: "Espace classe", detail: "Un message d’élève signalé", defaultOn: true },
    { id: "message", icon: i(Mail), title: "Messages", detail: "Messages des parents, élèves et enseignants", defaultOn: true },
    { id: "annonce", icon: i(Megaphone), title: "Annonces", detail: "Annonces reçues", defaultOn: true },
    NEW_VERSION,
  ],
  teacher: [
    { id: "appel", icon: i(ListChecks), title: "Appel non fait", detail: "10 minutes après la fin d’un cours sans appel", defaultOn: true },
    { id: "saisie", icon: i(PenSquare), title: "Notes à saisir", detail: "3 jours après une évaluation sans notes", defaultOn: true },
    { id: "confirmation", icon: i(BadgeCheck), title: "Évaluations confirmées", detail: "Quand l’administration confirme une évaluation", defaultOn: true },
    { id: "edt", icon: i(CalendarDays), title: "Emploi du temps", detail: "Vos cours ajoutés, déplacés ou retirés", defaultOn: true },
    { id: "composition", icon: i(FileText), title: "Compositions", detail: "Dates des compositions de vos classes", defaultOn: true },
    { id: "message", icon: i(Mail), title: "Messages", detail: "Messages des parents, élèves et de l’administration", defaultOn: true },
    { id: "annonce", icon: i(Megaphone), title: "Annonces", detail: "Annonces de l’école", defaultOn: true },
    { id: "matin", icon: i(Sunrise), title: "Résumé du matin", detail: "À 6h15 : vos cours du jour", defaultOn: false },
    NEW_VERSION,
  ],
  parent: [
    { id: "absence", icon: i(UserX), title: "Absences et retards", detail: "Dès que l’appel est fait", defaultOn: true },
    { id: "note", icon: i(ChartColumn), title: "Notes", detail: "Chaque nouvelle note de vos enfants", defaultOn: true },
    { id: "exercice", icon: i(BookOpen), title: "Exercices", detail: "Nouveaux exercices et devoirs", defaultOn: true },
    { id: "rappel", icon: i(BellRing), title: "Rappels de la veille", detail: "À 18h, ce qui est à rendre demain", defaultOn: true },
    { id: "evaluation", icon: i(ClipboardList), title: "Évaluations", detail: "Évaluations confirmées par l’école", defaultOn: true },
    { id: "composition", icon: i(FileText), title: "Compositions", detail: "Dates des compositions", defaultOn: true },
    { id: "edt", icon: i(CalendarDays), title: "Emploi du temps", detail: "Cours ajoutés, déplacés ou retirés", defaultOn: true },
    { id: "bulletin", icon: i(Award), title: "Bulletins", detail: "Quand un bulletin est disponible", defaultOn: true },
    { id: "message", icon: i(Mail), title: "Messages", detail: "Messages reçus", defaultOn: true },
    { id: "annonce", icon: i(Megaphone), title: "Annonces", detail: "Annonces de l’école", defaultOn: true },
    NEW_VERSION,
  ],
  student: [
    { id: "note", icon: i(ChartColumn), title: "Notes", detail: "Chaque nouvelle note", defaultOn: true },
    { id: "exercice", icon: i(BookOpen), title: "Exercices", detail: "Nouveaux exercices et devoirs", defaultOn: true },
    { id: "rappel", icon: i(BellRing), title: "Rappels de la veille", detail: "À 18h, ce qui est à rendre demain", defaultOn: true },
    { id: "evaluation", icon: i(ClipboardList), title: "Évaluations", detail: "Évaluations confirmées par l’école", defaultOn: true },
    { id: "composition", icon: i(FileText), title: "Compositions", detail: "Dates des compositions", defaultOn: true },
    { id: "edt", icon: i(CalendarDays), title: "Emploi du temps", detail: "Cours ajoutés, déplacés ou retirés", defaultOn: true },
    { id: "bulletin", icon: i(Award), title: "Bulletins", detail: "Quand ton bulletin est disponible", defaultOn: true },
    { id: "message", icon: i(Mail), title: "Messages", detail: "Messages reçus", defaultOn: true },
    { id: "classe", icon: i(MessagesSquare), title: "Espace classe", detail: "Réponses à tes questions et messages de tes groupes", defaultOn: true },
    { id: "annonce", icon: i(Megaphone), title: "Annonces", detail: "Annonces de l’école", defaultOn: true },
    { id: "matin", icon: i(Sunrise), title: "Résumé du matin", detail: "À 6h15 : tes cours du jour", defaultOn: false },
    NEW_VERSION,
  ],
};

const DISABLED_HINT: Record<string, string> = {
  parent: "Activez-les dans Paramètres pour être prévenu des notes et absences.",
  teacher: "Activez-les dans Paramètres pour être prévenu des appels et des messages.",
  school_admin: "Activez-les dans Paramètres pour être prévenu des évaluations à confirmer et des messages.",
  student: "Active-les dans Paramètres pour recevoir tes notes et exercices.",
};

/** iOS-style switch, 44 px touch target. */
export function EduSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-[58px] shrink-0 items-center justify-end"
    >
      <span
        className="relative h-[31px] w-[51px] rounded-full transition-colors duration-200"
        style={{ backgroundColor: checked ? EDU.teal : "rgba(120,120,128,0.32)" }}
      >
        <span
          className={cn(
            "absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-[#ffffff] shadow-[0_3px_8px_rgba(0,0,0,0.15)] transition-transform duration-200",
            checked ? "translate-x-[22px]" : "translate-x-[2px]",
          )}
        />
      </span>
    </button>
  );
}

/** Profil « Notifications »: what this person receives (ef_push_prefs). Android app only. */
export function PushPrefsCard() {
  const { user, role } = useAuth();
  const { status } = usePushState();
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const kinds = role && role in PUSH_KINDS ? PUSH_KINDS[role as keyof typeof PUSH_KINDS] : null;

  useEffect(() => {
    void refreshPushStatus();
    if (!user?.id) return;
    void supabase
      .from("ef_push_prefs")
      .select("kind, enabled")
      .eq("user_id", user.id)
      .then(({ data }) => {
        setPrefs(Object.fromEntries(((data ?? []) as { kind: string; enabled: boolean }[]).map((r) => [r.kind, r.enabled])));
      });
  }, [user?.id]);

  if (!kinds || status === "unsupported") return null;

  const save = async (kind: string, on: boolean) => {
    setPrefs((p) => ({ ...p, [kind]: on }));
    if (!user?.id) return;
    await supabase.from("ef_push_prefs").upsert({ user_id: user.id, kind, enabled: on }, { onConflict: "user_id,kind" });
  };

  return (
    <section className={cn(CARD, "p-4")} data-coach="prof.push">
      <p className={cn("pb-1.5 text-[17px] font-semibold", T.ink)}>Notifications</p>
      {status === "denied" ? (
        <button
          type="button"
          onClick={() => void requestAndRegisterPush()}
          className="mb-1.5 flex w-full items-center gap-[10px] rounded-[6px] p-[10px] text-left"
          style={{ backgroundColor: `${EDU.fasoRed}12` }}
        >
          <BellOff className="h-5 w-5 shrink-0" style={{ color: EDU.fasoRed }} />
          <span className="min-w-0 flex-1">
            <span className={cn("block text-[15px] font-semibold", T.ink)}>Notifications désactivées</span>
            <span className={cn("block text-[12px]", T.muted)}>{DISABLED_HINT[role ?? "student"]}</span>
          </span>
          <ChevronRight className={cn("h-4 w-4", T.subtle)} strokeWidth={3} />
        </button>
      ) : null}
      <div className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
        {kinds.map((k) => (
          <div key={k.id} className="flex items-center gap-3 py-1.5">
            <span className="w-[18px] shrink-0" style={{ color: EDU.teal }} aria-hidden>
              {k.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block text-[15px] font-semibold", T.ink)}>{k.title}</span>
              <span className={cn("block text-[12px]", T.muted)}>{k.detail}</span>
            </span>
            <EduSwitch checked={prefs[k.id] ?? k.defaultOn} onChange={(v) => void save(k.id, v)} label={k.title} />
          </div>
        ))}
      </div>
    </section>
  );
}

