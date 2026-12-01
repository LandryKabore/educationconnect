import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { PageBanner } from "@/components/PageBanner";
import { ClassSpace } from "@/components/espace/ClassSpace";
import { fetchSpaceContext } from "@/lib/espaceClasse";
import { useSearchParams } from "react-router-dom";
import { isNativeApp } from "@/lib/platform";
import { focusIds, usePushFocus } from "@/native/common/push";
import { ScreenSkeleton } from "@/components/Skeleton";

const REASONS: Record<string, string> = {
  primaire: "L’espace classe est disponible à partir de la 6ème.",
  module: "Ton école n’a pas activé l’espace classe.",
  inscription: "Tu n’es inscrit(e) dans aucune classe pour le moment.",
  auth: "Connecte-toi pour retrouver ta classe.",
};

/** « Espace classe »: the students of the class help each other (secondaire). */
export default function EspaceClasse() {
  const { user } = useAuth();
  const { data: ctx, isLoading } = useQuery({
    queryKey: ["espace-classe", "context", user?.id],
    enabled: !!user?.id,
    queryFn: fetchSpaceContext,
  });

  const native = isNativeApp();
  const [, setParams] = useSearchParams();
  // Android: a tapped « classe » notification opens the thread or the group (iOS ClassSpaceView)
  usePushFocus(["classe"], native && !!ctx?.enabled, (f) => {
    const post = focusIds(f, "space-post")[0];
    const group = focusIds(f, "space-group", "space-invite")[0];
    if (post) setParams({ sujet: post }, { replace: false });
    else if (group) setParams({ onglet: "groupes", groupe: group }, { replace: false });
    return null;
  });

  if (native) {
    if (isLoading || !ctx) return <ScreenSkeleton />;
    if (!ctx.enabled) {
      return (
        <div className="flex flex-col items-center px-6 pt-20 text-center">
          <Users className="h-11 w-11 text-[#0f766e]" strokeWidth={1.6} />
          <p className="mt-4 text-[17px] font-semibold text-slate-900 dark:text-slate-50">Espace classe</p>
          <p className="mt-1.5 text-[15px] text-slate-500">{REASONS[ctx.reason] ?? REASONS.module}</p>
        </div>
      );
    }
    return (
      <div className="space-y-3 pb-8">
        <div className="space-y-2.5">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#115e59] to-[#0f766e] p-4 text-white">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-white/75">Espace classe</p>
            <p className="mt-1 text-[22px] font-bold leading-tight">{ctx.className || "Ma classe"}</p>
            <p className="mt-1 text-[15px] text-white/90">Pose tes questions, partage tes fiches et révise en groupe.</p>
          </div>
          <p className="flex items-start gap-2 rounded-2xl bg-[#f0fdfa] p-2.5 text-[12px] text-[#115e59] dark:bg-[var(--surface-2)] dark:text-teal-200">
            <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-[#0f766e]" />
            Visible par ta classe et l’administration de l’école. Sois bienveillant(e) ; un message déplacé peut être signalé.
          </p>
        </div>
        <ClassSpace classId={ctx.classId} userId={user!.id} subjects={ctx.subjects} compositions={ctx.compositions} />
      </div>
    );
  }

  if (isLoading || !ctx) return <p className="text-slate-500">Chargement…</p>;
  if (!ctx.enabled) {
    return (
      <div>
        <PageBanner title="Espace classe" />
        <div className="rounded-md border border-slate-200 bg-white p-8 text-center dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <Users className="mx-auto h-8 w-8 text-brand-600" />
          <p className="mt-3 font-semibold text-slate-900 dark:text-slate-50">{REASONS[ctx.reason] ?? REASONS.module}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageBanner
        title={`Espace classe · ${ctx.className}`}
        subtitle="Pose tes questions, partage tes fiches et révise en groupe avec ta classe."
        stats={[{ label: "Élèves", value: String(ctx.classmates) }]}
      />
      <p className="flex items-start gap-2 rounded-md bg-brand-50 px-3 py-2 text-sm text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        Cet espace est visible par ta classe et par l’administration de l’école. Sois bienveillant(e) ; un message déplacé peut être signalé.
      </p>
      <ClassSpace classId={ctx.classId} userId={user!.id} subjects={ctx.subjects} compositions={ctx.compositions} />
    </div>
  );
}
