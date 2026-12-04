import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Building2, CircleHelp, TriangleAlert, UserX } from "lucide-react";
import { useTabTour, coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { Loading } from "@/native/ecole/ui";
import { ActiveChip, BannerStat, Notices, PEmpty, PPanel, PRow, PlatformBanner, joinDot, parseIso, typeLabel } from "./kit";
import { fetchAdminSchoolIds, fetchSchools, isActive } from "./data";
import { supabase } from "@/lib/supabase";

/** Android super admin « Rapports » = iOS PlatformReportsView. */
const STEPS: CoachMarkStep[] = [
  { id: "ar.stats", icon: <BarChart3 />, title: "Vue d’ensemble", message: "Les alertes de la plateforme en quatre chiffres." },
  { id: "ar.lists", icon: <TriangleAlert />, title: "À régler", message: "Les écoles actives sans administrateur et les écoles inactives. Touchez une école pour l’ouvrir." },
  { id: "ar.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

export default function PlatformReportsNative() {
  const q = useQuery({
    queryKey: ["admin-reports-ios"],
    queryFn: async () => {
      const [schools, admins, c] = await Promise.all([fetchSchools(), fetchAdminSchoolIds(), supabase.from("invitations").select("id", { count: "exact", head: true }).is("accepted_at", null).is("cancelled_at", null).gt("expires_at", new Date().toISOString())]);
      return { schools, adminIds: new Set(admins.filter(Boolean) as string[]), pending: c.count ?? 0 };
    },
  });
  const tour = useTabTour("admin-rapports", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  if (!ready) return <Loading />;
  const schools = q.data?.schools ?? [];
  const withoutAdmin = schools.filter((s) => isActive(s) && !q.data?.adminIds.has(s.id));
  const inactive = schools.filter((s) => !isActive(s));
  const limit = Date.now() - 30 * 86400000;
  const recent = schools.filter((s) => (parseIso(s.created_at)?.getTime() ?? 0) >= limit).length;
  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title="Rapports" subtitle="Vue d’ensemble et alertes de la plateforme." onHelp={tour.start} helpId="ar.help">
        <div className="grid grid-cols-2 gap-2" {...coachTarget("ar.stats")}>
          <BannerStat label="Sans admin actif" value={withoutAdmin.length} hint="écoles" />
          <BannerStat label="Inactives" value={inactive.length} hint="écoles" />
          <BannerStat label="Créées" value={recent} hint="30 derniers jours" />
          <BannerStat label="Invitations" value={q.data?.pending ?? 0} hint="en attente" to="/admin/invitations" />
        </div>
      </PlatformBanner>
      <Notices error={q.error ? "Impossible de charger les rapports." : null} />
      <div className="space-y-3.5" {...coachTarget("ar.lists")}>
        <PPanel icon={<UserX />} title="Écoles actives sans administrateur" count={withoutAdmin.length}>
          {withoutAdmin.length === 0 ? (
            <PEmpty text="Toutes les écoles actives ont un administrateur." />
          ) : (
            <div className="space-y-2">
              {withoutAdmin.map((s) => (
                <PRow key={s.id} to={`/admin/ecoles/${s.id}`} title={s.name} subtitle={joinDot([typeLabel(s.school_type), s.city])} />
              ))}
            </div>
          )}
        </PPanel>
        <PPanel icon={<Building2 />} title="Écoles inactives" count={inactive.length}>
          {inactive.length === 0 ? (
            <PEmpty text="Aucune école inactive." />
          ) : (
            <div className="space-y-2">
              {inactive.map((s) => (
                <PRow key={s.id} to={`/admin/ecoles/${s.id}`} title={s.name} subtitle={s.city} trailing={<ActiveChip on={false} />} />
              ))}
            </div>
          )}
        </PPanel>
      </div>
      {tour.overlay}
    </div>
  );
}
