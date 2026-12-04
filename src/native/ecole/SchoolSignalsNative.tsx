import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleHelp, ListFilter, MessageSquareWarning } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn, personName } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { focusIds, pushHighlight, usePushFocus } from "@/native/common/push";
import { frDate, frTime } from "@/native/eleve/kit";
import { PickerLine } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner } from "./ui";

/** Android « Signalements » = iOS SchoolSignalsView (filtre, cartes avec statut + note interne). */
const STEPS: CoachMarkStep[] = [
  { id: "si.filter", icon: <ListFilter />, title: "À traiter", message: "Les signalements pas encore résolus, ou filtrez par statut." },
  { id: "si.list", icon: <MessageSquareWarning />, title: "Suivre", message: "Le message, la page et l’appareil de l’utilisateur. Changez le statut et ajoutez une note interne, puis « Enregistrer »." },
  { id: "si.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const STATUSES: [string, string][] = [["nouveau", "Nouveau"], ["vu", "Vu"], ["en_cours", "En cours"], ["resolu", "Résolu"]];
const TONE: Record<string, string> = {
  nouveau: "bg-[#ffe4e6] text-[#be123c] dark:bg-rose-500/15 dark:text-rose-300",
  vu: "bg-[#e0f2fe] text-[#075985] dark:bg-sky-500/15 dark:text-sky-300",
  en_cours: "bg-[#fffbeb] text-[#b45309] dark:bg-amber-500/15 dark:text-amber-300",
  resolu: "bg-[#ecfdf5] text-[#047857] dark:bg-emerald-500/15 dark:text-emerald-300",
};
const ROLE: Record<string, string> = { student: "Élève", parent: "Parent", teacher: "Enseignant", school_admin: "Administration", super_admin: "Super admin" };
type Report = {
  id: string; created_at: string; role: string | null; route: string | null; app_version: string | null; platform: string | null; online: boolean | null;
  viewport: string | null; user_agent: string | null; error_messages: string[] | null; message: string; status: string; admin_note: string | null;
  auteur: { first_name: string | null; last_name: string | null } | null; ecole: { name: string | null } | null;
};
const dateTime = (iso: string) => {
  const d = new Date(iso);
  return `${frDate(iso.slice(0, 10), "d MMM yyyy")} à ${frTime(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`)}`;
};

export default function SchoolSignalsNative() {
  const { role } = useAuth();
  const isSuper = role === "super_admin";
  const [filter, setFilter] = useState("ouverts");
  const q = useQuery({
    queryKey: ["signalements", "admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("signalements")
        .select("id, created_at, role, route, app_version, platform, online, viewport, user_agent, error_messages, message, status, admin_note, handled_at, auteur:profils!signalements_user_id_fkey(first_name, last_name), ecole:ecoles(name)")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as Report[];
    },
  });
  const rows = q.data ?? [];
  const shown = rows.filter((r) => (filter === "tous" ? true : filter === "ouverts" ? r.status !== "resolu" : r.status === filter));
  const newCount = rows.filter((r) => r.status === "nouveau").length;
  const ready = !q.isLoading;
  const tour = useTabTour("signalements", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const hi = usePushFocus(["signalement"], ready, (f) => {
    const ids = new Set(focusIds(f, "sig"));
    const hit = rows.find((r) => ids.has(r.id));
    if (!hit) return null;
    if (!shown.includes(hit)) setFilter("tous");
    return hit.id;
  });

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Signalements" subtitle={isSuper ? "Problèmes signalés par les utilisateurs de toutes les écoles." : "Problèmes signalés par les utilisateurs de votre école."} onHelp={tour.start} helpCoach="si.help" />
      <div className={cn(HOME_CARD, "px-4")} {...coachTarget("si.filter")}>
        <PickerLine
          label="Afficher"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "ouverts", label: "À traiter" + (newCount > 0 ? ` (${newCount} nouveau${newCount > 1 ? "x" : ""})` : "") },
            { value: "nouveau", label: "Nouveaux" },
            { value: "vu", label: "Vus" },
            { value: "en_cours", label: "En cours" },
            { value: "resolu", label: "Résolus" },
            { value: "tous", label: "Tous" },
          ]}
        />
      </div>
      {q.error ? <p className="text-[15px] text-[#d4372e]">Impossible de charger les signalements.</p> : null}
      {shown.length === 0 ? (
        <p className={cn("text-[15px]", MUTED)}>Aucun signalement dans cette liste.</p>
      ) : (
        <div className="space-y-3" {...coachTarget("si.list")}>
          {shown.map((r) => (
            <ReportCard key={r.id} row={r} showSchool={isSuper} highlighted={hi === r.id} />
          ))}
        </div>
      )}
      {tour.overlay}
    </div>
  );
}

function ReportCard({ row, showSchool, highlighted }: { row: Report; showSchool: boolean; highlighted: boolean }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState(row.status);
  const [note, setNote] = useState(row.admin_note ?? "");
  const [details, setDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = status !== row.status || note.trim() !== (row.admin_note ?? "");
  const save = async () => {
    setSaving(true);
    const { error: e } = await supabase.from("signalements").update({ status, admin_note: note.trim() || null }).eq("id", row.id);
    setSaving(false);
    if (e) return setError(e.message || "Mise à jour impossible");
    setError(null);
    void qc.invalidateQueries({ queryKey: ["signalements"] });
  };
  return (
    <article data-push={row.id} className={cn(HOME_CARD, "space-y-2.5 p-4", pushHighlight(highlighted))}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={cn("rounded-[4px] px-1.5 py-0.5 text-[11px] font-bold", TONE[row.status] ?? TONE.resolu)}>{STATUSES.find((s) => s[0] === row.status)?.[1] ?? row.status}</span>
        <span className={cn("text-[15px] font-semibold", INK)}>{personName(row.auteur?.first_name, row.auteur?.last_name)}</span>
      </div>
      <p className={cn("text-[12px]", MUTED)}>{[ROLE[row.role ?? ""] ?? "rôle inconnu", showSchool ? row.ecole?.name : null, dateTime(row.created_at)].filter(Boolean).join(" · ")}</p>
      <p className={cn("whitespace-pre-wrap text-[15px]", INK)}>{row.message}</p>
      <p className={cn("text-[11px]", MUTED)}>
        Page : {row.route ?? "?"} · Version : {row.app_version ?? "?"} · Appareil : {row.platform ?? "?"} · {row.online == null ? "Connexion inconnue" : row.online ? "En ligne" : "Hors ligne"}
      </p>
      {(row.error_messages ?? []).length || row.user_agent ? (
        <button type="button" onClick={() => setDetails(!details)} className="min-h-8 text-[12px] font-semibold text-[#0f766e] dark:text-teal-300">
          {details ? "Masquer les détails" : "Détails techniques"}
        </button>
      ) : null}
      {details ? (
        <div className={cn("space-y-1 rounded-[6px] bg-[#f8fafc] p-2.5 font-mono text-[11px] dark:bg-white/[0.04]", MUTED)}>
          {row.viewport ? <p>Écran : {row.viewport}</p> : null}
          {row.user_agent ? <p className="break-all">Navigateur : {row.user_agent}</p> : null}
          {(row.error_messages ?? []).map((m, i) => (
            <p key={i} className="break-all">
              • {m}
            </p>
          ))}
        </div>
      ) : null}
      <div className="border-t border-[#e2e8f0] pt-1 dark:border-[var(--border)]">
        <PickerLine label="Statut" value={status} onChange={setStatus} options={STATUSES.map(([value, label]) => ({ value, label }))} />
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="Note interne (visible seulement par les administrateurs)"
        className={cn("w-full resize-none rounded-[6px] bg-[#f1f5f9] p-2.5 text-[15px] outline-none placeholder:text-[#94a3b8] dark:bg-white/[0.08]", INK)}
      />
      {error ? <p className="text-[12px] text-[#d4372e]">{error}</p> : null}
      <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="min-h-11 w-full rounded-[6px] bg-[#0f766e] text-[15px] font-semibold text-white disabled:opacity-50">
        {saving ? "Enregistrement…" : "Enregistrer"}
      </button>
    </article>
  );
}
