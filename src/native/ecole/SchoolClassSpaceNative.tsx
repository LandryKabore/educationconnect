import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, CircleCheck, EyeOff, Flag, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { ClassSpace } from "@/components/espace/ClassSpace";
import { fetchSpaceReports, fetchSpaceSchoolClasses, moderate, type SpaceComposition, type SpaceReport } from "@/lib/espaceClasse";
import { relativeFr } from "@/lib/portalHomeFormat";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { focusIds, pushHighlight, usePushFocus } from "@/native/common/push";
import { HOME_CARD, INK, Loading, MUTED, SUBTLE, SectionLabel } from "./ui";

/**
 * Android « Espace classe » of the school = iOS SchoolClassSpaceView: open reports (« À traiter » / « Tous »)
 * with Masquer / Garder (Rétablir) / Voir, then each secondary class, read in full in moderator mode.
 */
export default function SchoolClassSpaceNative() {
  const [params, setParams] = useSearchParams();
  const classId = params.get("classe");
  if (classId) return <ModeratedClass classId={classId} onBack={() => setParams({}, { replace: false })} />;
  return <Overview />;
}

function Overview() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const [openOnly, setOpenOnly] = useState(true);
  const classesQ = useQuery({
    queryKey: ["espace-classe", "ecole", "classes", schoolId],
    enabled: !!schoolId,
    queryFn: () => fetchSpaceSchoolClasses(schoolId!),
  });
  const reportsQ = useQuery({
    queryKey: ["espace-classe", "ecole", "reports", schoolId, openOnly],
    enabled: !!schoolId,
    queryFn: () => fetchSpaceReports(schoolId!, openOnly),
  });
  const reports = reportsQ.data ?? [];
  const classes = classesQ.data ?? [];
  const loading = classesQ.isLoading || reportsQ.isLoading;
  const hi = usePushFocus(["moderation"], !loading, (f) => {
    const ids = new Set(f.refs.map((r) => r.split(":").pop()!).concat(focusIds(f, "space", "post", "reply")));
    const hit = reports.find((r) => ids.has(r.targetId) || (r.postId != null && ids.has(r.postId)));
    return hit ? hit.targetId : null;
  });

  const act = async (r: SpaceReport, hide: boolean) => {
    try {
      await moderate(r.targetType, r.targetId, hide);
      toast.success(hide ? "Message masqué" : "Message gardé");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action impossible");
    }
    void qc.invalidateQueries({ queryKey: ["espace-classe", "ecole"] });
  };

  return (
    <div className="space-y-4 pb-8">
      <p className={cn("text-[15px]", MUTED)}>Les élèves du secondaire s’entraident par classe. Vous seuls lisez tout et modérez.</p>
      <div className="flex items-center justify-between gap-3">
        <SectionLabel tone="teal">
          <Flag /> Signalements
        </SectionLabel>
        <div className="flex w-[180px] rounded-[8px] bg-[#e2e8f0]/70 p-0.5 dark:bg-white/[0.08]" role="tablist">
          {[
            { v: true, l: "À traiter" },
            { v: false, l: "Tous" },
          ].map((o) => (
            <button
              key={o.l}
              type="button"
              role="tab"
              aria-selected={openOnly === o.v}
              onClick={() => setOpenOnly(o.v)}
              className={cn(
                "min-h-9 flex-1 rounded-[6px] text-[13px] font-semibold",
                openOnly === o.v ? "bg-white text-[#0f172a] shadow-sm dark:bg-[var(--surface)] dark:text-slate-100" : MUTED,
              )}
            >
              {o.l}
            </button>
          ))}
        </div>
      </div>
      {loading ? (
        <Loading />
      ) : reports.length === 0 ? (
        <p className={cn("flex items-center gap-2 p-3.5 text-[15px]", MUTED)}>
          <CircleCheck className="h-4 w-4" /> Aucun signalement{openOnly ? " à traiter" : ""}.
        </p>
      ) : (
        reports.map((r) => (
          <article key={r.targetId} data-push={r.targetId} className={cn(HOME_CARD, "space-y-2 p-4", pushHighlight(hi === r.targetId))}>
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              <b className="text-[#d4372e]">
                {r.count} signalement{r.count > 1 ? "s" : ""}
              </b>
              <span className={cn("font-semibold", MUTED)}>{r.className}</span>
              {r.hidden ? (
                <span className="inline-flex items-center gap-1 text-orange-500">
                  <EyeOff className="h-3 w-3" /> Masqué
                </span>
              ) : null}
              {r.handled ? <span className="text-[#4b8f4a]">Traité</span> : null}
              <span className={cn("ml-auto text-[11px]", SUBTLE)}>{relativeFr(r.firstAt)}</span>
            </div>
            <p className={cn("text-[15px]", INK)}>{r.text ?? "(supprimé)"}</p>
            <p className={cn("text-[12px]", MUTED)}>
              Écrit par {r.authorName ?? "—"}
              {r.reasons.length ? ` · Motifs : ${r.reasons.join(" ; ")}` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {!r.handled || r.hidden !== true ? (
                <button type="button" onClick={() => void act(r, true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] bg-[#d4372e] px-3 text-[12px] font-semibold text-white">
                  <EyeOff className="h-3.5 w-3.5" /> Masquer
                </button>
              ) : null}
              {!r.handled || r.hidden === true ? (
                <button type="button" onClick={() => void act(r, false)} className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] bg-[#0f766e] px-3 text-[12px] font-semibold text-white">
                  <ShieldCheck className="h-3.5 w-3.5" /> {r.hidden ? "Rétablir" : "Garder"}
                </button>
              ) : null}
              {r.postId ? (
                <Link
                  to={`/espace-classe-ecole?classe=${r.classId}&sujet=${r.postId}`}
                  className="inline-flex min-h-11 items-center px-2 text-[12px] font-semibold text-[#0f766e] dark:text-teal-300"
                >
                  Voir
                </Link>
              ) : null}
            </div>
          </article>
        ))
      )}

      <SectionLabel tone="teal">
        <Users /> Classes du secondaire
      </SectionLabel>
      {classes.map((c) => (
        <Link key={c.classId} to={`/espace-classe-ecole?classe=${c.classId}`} className={cn(HOME_CARD, "flex min-h-11 items-center gap-3 p-4")}>
          <span className="min-w-0 flex-1">
            <span className={cn("block text-[17px] font-semibold", INK)}>{c.name}</span>
            <span className={cn("block text-[12px]", MUTED)}>
              {c.posts} messages · {c.groups} groupe{c.groups > 1 ? "s" : ""} · {c.postsWeek} cette semaine
            </span>
          </span>
          {c.openReports > 0 ? (
            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#d4372e]">
              <Flag className="h-3 w-3" /> {c.openReports}
            </span>
          ) : null}
          <ChevronRight className={cn("h-4 w-4", SUBTLE)} />
        </Link>
      ))}
      {!loading && classes.length === 0 ? <p className={cn("text-[15px]", MUTED)}>Aucune classe du secondaire cette année.</p> : null}
    </div>
  );
}

/** One class read by the school (iOS ClassSpaceView(moderatorClassId:)): everything, with hide / keep. */
function ModeratedClass({ classId, onBack }: { classId: string; onBack: () => void }) {
  const { user, schoolId } = useAuth();
  const { data: classes = [] } = useQuery({
    queryKey: ["espace-classe", "ecole", "classes", schoolId],
    enabled: !!schoolId,
    queryFn: () => fetchSpaceSchoolClasses(schoolId!),
  });
  const { data: subjects = [] } = useQuery({
    queryKey: ["espace-classe", "ecole", "subjects", classId],
    queryFn: async () => {
      const { data } = await supabase.from("programme_classe").select("subject_id, matieres(id, name)").eq("class_section_id", classId);
      type Row = { subject_id: string; matieres: { id: string; name: string } | null };
      return ((data ?? []) as unknown as Row[])
        .map((r) => ({ id: r.matieres?.id ?? r.subject_id, name: r.matieres?.name ?? "Matière" }))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    },
  });
  // Compositions à venir de la classe (comme ef_space_context côté élève) — l’onglet Révisions n’est plus vide.
  const { data: compositions = [] } = useQuery({
    queryKey: ["espace-classe", "ecole", "compositions", classId],
    queryFn: async (): Promise<SpaceComposition[]> => {
      const today = new Date().toISOString().slice(0, 10);
      const { data } = await supabase.from("composition_sessions").select("id, title, period_label, starts_on, ends_on").eq("class_section_id", classId).gte("ends_on", today).order("starts_on");
      type S = { id: string; title: string | null; period_label: string | null; starts_on: string; ends_on: string | null };
      const list = (data ?? []) as S[];
      if (!list.length) return [];
      const { data: papers } = await supabase.from("evaluations").select("session_id, subject_id, eval_date, start_time, end_time, matieres(name)").in("session_id", list.map((x) => x.id)).eq("type", "composition").order("eval_date");
      type P = { session_id: string; subject_id: string | null; eval_date: string | null; start_time: string | null; end_time: string | null; matieres: { name: string } | null };
      return list.map((x) => ({
        id: x.id,
        title: x.title,
        periodLabel: x.period_label,
        startsOn: x.starts_on,
        endsOn: x.ends_on,
        papers: ((papers ?? []) as unknown as P[]).filter((p) => p.session_id === x.id).map((p) => ({ subjectId: p.subject_id, subjectName: p.matieres?.name ?? null, date: p.eval_date, start: p.start_time, end: p.end_time })),
      }));
    },
  });
  const name = classes.find((c) => c.classId === classId)?.name ?? "Classe";
  return (
    <div className="space-y-3 pb-8">
      <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-[#0f766e] dark:text-teal-300">
        <ChevronLeft className="h-4 w-4" /> Espace classe
      </button>
      <h1 className={cn("text-[22px] font-bold", INK)}>{name}</h1>
      {user ? <ClassSpace classId={classId} userId={user.id} subjects={subjects} compositions={compositions} moderator /> : null}
    </div>
  );
}
