import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, CircleHelp, ListChecks, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useTabTour, coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { Loading } from "@/native/ecole/ui";
import { BannerStat, HOME_CARD, INK, MUTED, Notices, PEmpty, PlatformBanner, SearchField, fmt, nameOf, normalized, relative } from "./kit";

/** Android super admin « Journal d’audit » = iOS PlatformAuditView (200 latest actions). */
const STEPS: CoachMarkStep[] = [
  { id: "aa.search", icon: <Search />, title: "Filtrer", message: "Par action, entité ou auteur." },
  { id: "aa.list", icon: <ListChecks />, title: "Historique", message: "Les 200 dernières actions des super administrateurs. Touchez une ligne pour voir les détails." },
  { id: "aa.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
export const ACTION_LABELS: Record<string, string> = {
  module_active: "Module activé",
  module_desactive: "Module désactivé",
  permission_modifiee: "Permission modifiée",
  update_billing: "Abonnement modifié",
  update_settings: "Paramètres modifiés",
};
type Log = { id: string; created_at: string; actor_id: string | null; action: string; entity_type: string | null; entity_id: string | null; details: unknown };

export default function PlatformAuditNative() {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const q = useQuery({
    queryKey: ["admin-audit-ios"],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_logs").select("id, created_at, actor_id, action, entity_type, entity_id, details").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      const logs = (data ?? []) as Log[];
      const ids = [...new Set(logs.map((l) => l.actor_id).filter(Boolean) as string[])];
      const actors: Record<string, string> = {};
      if (ids.length) {
        const { data: people } = await supabase.from("profils").select("id, first_name, last_name").in("id", ids);
        for (const p of (people ?? []) as { id: string; first_name: string | null; last_name: string | null }[]) actors[p.id] = nameOf(p);
      }
      return { logs, actors };
    },
  });
  const tour = useTabTour("admin-audit", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const filtered = useMemo(() => {
    const logs = q.data?.logs ?? [];
    const actors = q.data?.actors ?? {};
    const n = normalized(search.trim());
    if (!n) return logs;
    return logs.filter((l) => normalized([l.action, ACTION_LABELS[l.action] ?? "", l.entity_type ?? "", l.entity_id ?? "", actors[l.actor_id ?? ""] ?? ""].join(" ")).includes(n));
  }, [q.data, search]);
  const logs = q.data?.logs ?? [];
  const actors = q.data?.actors ?? {};
  if (!ready) return <Loading />;
  const detailsText = (d: unknown) => (d && typeof d === "object" && Object.keys(d as object).length ? JSON.stringify(d) : "—");
  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title="Journal d’audit" subtitle="Historique des actions super administrateur." onHelp={tour.start} helpId="aa.help">
        <div className="flex gap-2">
          <BannerStat label="Entrées" value={logs.length} hint="les 200 dernières" />
          <BannerStat label="Dernière" value={logs[0] ? relative(logs[0].created_at) : "—"} />
        </div>
      </PlatformBanner>
      <div {...coachTarget("aa.search")}>
        <SearchField placeholder="Filtrer par action, entité ou acteur…" value={search} onChange={setSearch} />
      </div>
      <Notices error={q.error ? "Impossible de charger le journal." : null} />
      <div className="space-y-2" {...coachTarget("aa.list")}>
        {filtered.length === 0 ? (
          <PEmpty text="Aucune entrée dans le journal." />
        ) : (
          filtered.map((l) => {
            const isOpen = open.has(l.id);
            const entity = [l.entity_type, l.entity_id].filter(Boolean).join(" · ");
            return (
              <button
                key={l.id}
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen((s) => { const n = new Set(s); if (isOpen) n.delete(l.id); else n.add(l.id); return n; })}
                className={cn(HOME_CARD, "block w-full space-y-1.5 p-3 text-left")}
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[15px] font-semibold", INK)}>{ACTION_LABELS[l.action] ?? l.action}</p>
                    <p className={cn("text-[12px]", MUTED)}>{`${actors[l.actor_id ?? ""] || "—"} · ${fmt(l.created_at, "d MMM yyyy, HH:mm")}`}</p>
                  </div>
                  {isOpen ? <ChevronUp className={cn("h-4 w-4", MUTED)} /> : <ChevronDown className={cn("h-4 w-4", MUTED)} />}
                </div>
                {entity ? <p className={cn("font-mono text-[11px]", MUTED, !isOpen && "truncate")}>{entity}</p> : null}
                {isOpen ? <pre className={cn("select-text whitespace-pre-wrap break-all rounded-[6px] bg-[#f1f5f9] p-2 font-mono text-[11px] dark:bg-white/[0.06]", INK)}>{detailsText(l.details)}</pre> : null}
              </button>
            );
          })
        )}
      </div>
      {tour.overlay}
    </div>
  );
}
