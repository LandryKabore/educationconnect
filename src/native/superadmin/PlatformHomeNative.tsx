import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Building2, CircleHelp, Mail, Plus, TriangleAlert } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getTimeGreeting } from "@/lib/greeting";
import { cn } from "@/lib/utils";
import { useTabTour, coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { SchoolBanner, Loading } from "@/native/ecole/ui";
import { ActiveChip, BannerStat, BannerWideButton, MUTED, PButton, PEmpty, PPanel, PRow, RED, fmt, joinDot, relative, typeLabel, parseIso } from "./kit";
import { fetchAdminSchoolIds, fetchSchools, inviteName, isActive, pendingInvites, type PInvite, type PSchool } from "./data";

/** Android super admin « Tableau de bord » = iOS PlatformHomeView. */
const STEPS: CoachMarkStep[] = [
  { id: "ad.stats", icon: <BarChart3 />, title: "La plateforme", message: "Les écoles, leurs administrateurs, les invitations en attente et les abonnements. Touchez un chiffre pour ouvrir la liste." },
  { id: "ad.todo", icon: <TriangleAlert />, title: "À traiter", message: "Abonnements impayés ou bientôt terminés, écoles sans administrateur, invitations qui expirent." },
  { id: "ad.recent", icon: <Building2 />, title: "Écoles récentes", message: "Les dernières écoles créées. Touchez une école pour ouvrir sa fiche." },
  { id: "ad.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const DAY = 86400000;
type Attention = { id: string; title: string; detail: string; danger: boolean; to: string };

export default function PlatformHomeNative() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ["admin-dashboard-ios"],
    queryFn: async () => {
      const [schools, adminSchoolIds, inv] = await Promise.all([
        fetchSchools("id, name, city, school_type, active, billing_status, subscription_ends_at, created_at"),
        fetchAdminSchoolIds(),
        pendingInvites("id, email, first_name, last_name, role, school_id, expires_at, created_at, ecoles(name)").order("created_at", { ascending: false }).limit(200),
      ]);
      if (inv.error) throw inv.error;
      return { schools, adminSchoolIds, invites: (inv.data ?? []) as unknown as PInvite[] };
    },
  });
  const tour = useTabTour("admin-dashboard", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);

  const d = useMemo(() => {
    const schools: PSchool[] = q.data?.schools ?? [];
    const invites = q.data?.invites ?? [];
    const adminIds = q.data?.adminSchoolIds ?? [];
    const active = schools.filter(isActive);
    const ids = new Set(adminIds.filter(Boolean));
    const withoutAdmin = active.filter((s) => !ids.has(s.id));
    const now = Date.now();
    const expiring = invites.filter((i) => (parseIso(i.expires_at)?.getTime() ?? Infinity) - now < 2 * DAY);
    const pastDue = active.filter((s) => s.billing_status === "past_due");
    const endingSoon = active.filter((s) => {
      const end = parseIso(s.subscription_ends_at);
      if (s.billing_status === "cancelled" || !end) return false;
      const left = end.getTime() - now;
      return left >= 0 && left < 30 * DAY;
    });
    const paying = schools.filter((s) => s.billing_status === "active").length;
    const trial = schools.filter((s) => (s.billing_status ?? "trial") === "trial").length;
    const recent = [...schools].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")).slice(0, 6);
    const attention: Attention[] = [
      ...pastDue.map((s) => ({ id: `due-${s.id}`, title: s.name, detail: "Abonnement impayé", danger: true, to: "/admin/abonnements" })),
      ...withoutAdmin.map((s) => ({ id: `admin-${s.id}`, title: s.name, detail: "Aucun administrateur actif", danger: false, to: `/admin/ecoles/${s.id}` })),
      ...endingSoon.map((s) => ({ id: `end-${s.id}`, title: s.name, detail: `Abonnement jusqu’au ${fmt(s.subscription_ends_at, "d MMMM yyyy")}`, danger: false, to: "/admin/abonnements" })),
      ...expiring.map((i) => ({ id: `inv-${i.id}`, title: inviteName(i) || i.email, detail: `Invitation qui expire ${relative(i.expires_at)}`, danger: false, to: "/admin/invitations" })),
    ];
    return { schools, invites, adminIds, active, withoutAdmin, expiring, pastDue, paying, trial, recent, attention };
  }, [q.data]);

  if (!ready) return <Loading />;
  const first = profile?.first_name?.trim() ?? "";
  const today = fmt(new Date().toISOString(), "EEEE d MMMM yyyy");
  const a = d.active.length, ina = d.schools.length - a, w = d.withoutAdmin.length, e = d.expiring.length, due = d.pastDue.length;
  return (
    <div className="space-y-4 pb-8">
      <SchoolBanner eyebrow={`${getTimeGreeting()}${first ? `, ${first}` : ""} · ${today}`} title="Tableau de bord" subtitle="Plateforme EduFaso" onHelp={tour.start} helpCoach="ad.help">
        <div className="grid grid-cols-2 gap-2" {...coachTarget("ad.stats")}>
          <BannerStat tall label="Écoles" value={d.schools.length} hint={`${a} active${a > 1 ? "s" : ""} · ${ina} inactive${ina > 1 ? "s" : ""}`} to="/admin/ecoles" />
          <BannerStat tall label="Admins d’école" value={d.adminIds.length} hint={w > 0 ? `${w} école${w > 1 ? "s" : ""} sans admin` : "Chaque école active en a un"} warn={w > 0} to="/admin/utilisateurs" />
          <BannerStat tall label="Invitations" value={d.invites.length} hint={e > 0 ? `${e} expire${e > 1 ? "nt" : ""} sous 48 h` : "Aucune n’expire sous 48 h"} warn={e > 0} to="/admin/invitations" />
          <BannerStat tall label="Abonnements" value={d.paying} hint={`${d.trial} en essai · ${due} impayé${due > 1 ? "s" : ""}`} warn={due > 0} to="/admin/abonnements" />
        </div>
        <BannerWideButton icon={<Plus />} onClick={() => navigate("/admin/ecoles?nouvelle=1")}>
          Nouvelle école
        </BannerWideButton>
      </SchoolBanner>
      {q.error ? <p className={cn("text-[15px]", RED)}>Impossible de charger le tableau de bord.</p> : null}

      <PPanel icon={<TriangleAlert />} title="À traiter" subtitle="Ce qui demande votre attention" count={d.attention.length} coach="ad.todo">
        {d.attention.length === 0 ? (
          <PEmpty ok text="Rien à traiter pour le moment." />
        ) : (
          <>
            <div className="space-y-2">
              {d.attention.slice(0, 6).map((x) => (
                <PRow key={x.id} to={x.to} title={x.title} subtitle={x.detail} leading={<TriangleAlert className={cn("h-3.5 w-3.5 shrink-0", x.danger ? "text-[#d4372e]" : "text-[#b45309] dark:text-amber-300")} fill="currentColor" stroke="white" />} />
              ))}
            </div>
            <PButton onClick={() => navigate("/admin/rapports")}>Voir les rapports</PButton>
          </>
        )}
      </PPanel>

      <PPanel icon={<Building2 />} title="Écoles récentes" subtitle="Les dernières créées" coach="ad.recent">
        {d.recent.length === 0 ? (
          <PEmpty text="Aucune école pour le moment." />
        ) : (
          <div className="space-y-2">
            {d.recent.map((s) => (
              <PRow key={s.id} to={`/admin/ecoles/${s.id}`} title={s.name} subtitle={joinDot([typeLabel(s.school_type), s.city, s.created_at ? `créée ${relative(s.created_at)}` : null])} trailing={<ActiveChip on={isActive(s)} />} />
            ))}
          </div>
        )}
        <PButton onClick={() => navigate("/admin/ecoles")}>Toutes les écoles</PButton>
      </PPanel>

      <PPanel icon={<Mail />} title="Invitations en attente" subtitle="Pas encore acceptées" count={d.invites.length}>
        {d.invites.length === 0 ? (
          <PEmpty text="Aucune invitation en cours." />
        ) : (
          <div className="space-y-2">
            {d.invites.slice(0, 6).map((i) => (
              <PRow
                key={i.id}
                to={i.school_id == null ? "/admin/super-admins" : "/admin/invitations"}
                title={inviteName(i) || i.email}
                subtitle={`${i.email} · ${i.role === "super_admin" ? "Super admin" : (i.ecoles?.name ?? "École")}`}
                trailing={<span className={cn("shrink-0 text-[11px]", MUTED)}>expire {relative(i.expires_at)}</span>}
              />
            ))}
          </div>
        )}
        <PButton onClick={() => navigate("/admin/invitations")}>Toutes les invitations</PButton>
      </PPanel>
      {tour.overlay}
    </div>
  );
}
