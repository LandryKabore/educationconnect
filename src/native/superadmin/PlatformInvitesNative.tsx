import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CircleHelp, Mail, Search, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { copyToClipboard } from "@/lib/clipboard";
import { useTabTour, coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection, eduConfirm } from "@/native/common/EduFormSheet";
import { Loading } from "@/native/ecole/ui";
import { BannerStat, FilterBar, HOME_CARD, INK, MUTED, Notices, PButton, PChip, PEmpty, PlatformBanner, SearchField, errText, fmt, invoke, normalized } from "./kit";
import { inviteName, pendingInvites, roleLabel, type PInvite } from "./data";

/** Android super admin « Invitations » = iOS PlatformInvitesView. */
const STEPS: CoachMarkStep[] = [
  { id: "ai.filter", icon: <Search />, title: "Rechercher", message: "Par nom, e-mail ou école ; en attente ou récemment acceptées." },
  { id: "ai.list", icon: <Mail />, title: "Les invitations", message: "Renvoyez une invitation (un nouveau lien est créé) ou annulez-la." },
  { id: "ai.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const COLS = "id, email, first_name, last_name, role, school_id, expires_at, accepted_at, ecoles(name)";
type Tab = "pending" | "accepted";
const schoolName = (i: PInvite) => i.ecoles?.name ?? (i.role === "super_admin" ? "Plateforme" : "—");

export default function PlatformInvitesNative() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState<{ message: string | null; emailSent: boolean } | null>(null);
  const q = useQuery({
    queryKey: ["admin-invites-ios"],
    queryFn: async () => {
      const [p, a] = await Promise.all([
        pendingInvites(COLS).order("created_at", { ascending: false }),
        supabase.from("invitations").select(COLS).not("accepted_at", "is", null).is("cancelled_at", null).order("accepted_at", { ascending: false }).limit(20),
      ]);
      if (p.error) throw p.error;
      if (a.error) throw a.error;
      return { pending: (p.data ?? []) as unknown as PInvite[], accepted: (a.data ?? []) as unknown as PInvite[] };
    },
  });
  const tour = useTabTour("admin-invitations", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const filtered = useMemo(() => {
    const n = normalized(search.trim());
    const f = (l: PInvite[]) => (n ? l.filter((i) => normalized(`${inviteName(i)} ${i.email} ${i.ecoles?.name ?? ""}`).includes(n)) : l);
    return { pending: f(q.data?.pending ?? []), accepted: f(q.data?.accepted ?? []) };
  }, [q.data, search]);
  const refresh = () => {
    void q.refetch();
    void qc.invalidateQueries({ queryKey: ["admin-dashboard-ios"] });
  };

  const cancel = async (i: PInvite) => {
    const ok = await eduConfirm({ title: "Annuler l’invitation ?", message: `${inviteName(i) || i.email}\n\nLe lien envoyé à ${i.email} ne fonctionnera plus.`, confirm: "Annuler l’invitation", destructive: true });
    if (!ok) return;
    setBusyId(i.id);
    try {
      await invoke("support-user-action", { action: "cancel_invite", inviteId: i.id });
      setNotice("Invitation annulée.");
      setError(null);
      refresh();
    } catch (e) {
      setError(errText(e, "Annulation impossible"));
    } finally {
      setBusyId(null);
    }
  };
  const resend = async (i: PInvite) => {
    setBusyId(i.id);
    const body: Record<string, unknown> = { email: i.email, firstName: i.first_name ?? "", lastName: i.last_name ?? "", role: i.role };
    if (i.school_id) body.schoolId = i.school_id;
    try {
      const res = await invoke<{ error?: string; emailMessage?: string; emailSent?: boolean }>("inviter-admin", body);
      setResent({ message: res.emailMessage ?? null, emailSent: res.emailSent === true });
      setNotice(res.emailSent ? "Invitation renvoyée par e-mail." : "Invitation recréée : copiez le message.");
      setError(null);
      refresh();
    } catch (e) {
      setError(errText(e, "Renvoi impossible"));
    } finally {
      setBusyId(null);
    }
  };

  if (!ready) return <Loading />;
  const list = tab === "pending" ? filtered.pending : filtered.accepted;
  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title="Invitations" subtitle="Invitations en attente et récemment acceptées." onHelp={tour.start} helpId="ai.help">
        <div className="flex gap-2">
          <BannerStat label="En attente" value={q.data?.pending.length ?? 0} />
          <BannerStat label="Acceptées" value={q.data?.accepted.length ?? 0} hint="les 20 dernières" />
        </div>
      </PlatformBanner>
      <div className="space-y-2" {...coachTarget("ai.filter")}>
        <SearchField placeholder="Rechercher par nom, e-mail ou école…" value={search} onChange={setSearch} />
        <FilterBar<Tab> value={tab} onChange={setTab} options={[{ key: "pending", label: "En attente", count: filtered.pending.length }, { key: "accepted", label: "Récemment acceptées", count: filtered.accepted.length }]} />
      </div>
      <Notices notice={notice} error={error ?? (q.error ? "Impossible de charger les invitations." : null)} />
      <div className="space-y-2.5" {...coachTarget("ai.list")}>
        {list.length === 0 ? (
          <PEmpty text={tab === "pending" ? "Aucune invitation en attente." : "Aucune invitation acceptée récemment."} />
        ) : (
          list.map((i) => {
            const pending = tab === "pending";
            return (
              <article key={i.id} className={cn(HOME_CARD, "space-y-2 p-3.5")}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[17px] font-semibold", INK)}>{inviteName(i) || i.email}</p>
                    <p className={cn("break-all text-[12px]", MUTED)}>{i.email}</p>
                  </div>
                  {pending ? <PChip tone="amber">En attente</PChip> : <PChip tone="emerald">Acceptée</PChip>}
                </div>
                <div className="flex items-center gap-1.5">
                  <PChip tone="sky">{roleLabel(i.role)}</PChip>
                  <p className={cn("line-clamp-2 text-[12px]", MUTED)}>{schoolName(i) + (pending ? ` · Expire le ${fmt(i.expires_at)}` : i.accepted_at ? ` · Acceptée le ${fmt(i.accepted_at)}` : "")}</p>
                </div>
                {i.school_id ? (
                  <Link to={`/admin/ecoles/${i.school_id}`} className="inline-flex min-h-[36px] items-center gap-1.5 text-[12px] font-semibold text-[#0f766e] dark:text-teal-300">
                    <Building2 className="h-3.5 w-3.5" /> Voir l’école
                  </Link>
                ) : null}
                {pending ? (
                  <div className="flex gap-2">
                    <PButton icon={<Mail />} busy={busyId === i.id} onClick={() => void resend(i)}>
                      {busyId === i.id ? "Envoi…" : "Renvoyer"}
                    </PButton>
                    <PButton outline danger icon={<XCircle />} onClick={() => void cancel(i)}>
                      Annuler
                    </PButton>
                  </div>
                ) : null}
              </article>
            );
          })
        )}
      </div>
      <EduFormSheet
        open={!!resent}
        title={resent?.emailSent ? "Invitation renvoyée" : "Invitation recréée"}
        subtitle={resent?.emailSent ? "L’e-mail est parti." : "E-mail non envoyé : copiez le message pour le partager."}
        primary="Copier le message"
        primaryDisabled={!resent?.message}
        onPrimary={async () => {
          await copyToClipboard(resent?.message ?? "");
          setResent(null);
          setNotice("Message copié.");
        }}
        onClose={() => setResent(null)}
      >
        <EduSheetSection title="Message d’invitation">
          <p className={cn("select-text whitespace-pre-wrap text-[12px]", INK)}>{resent?.message ?? "—"}</p>
        </EduSheetSection>
      </EduFormSheet>
      {tour.overlay}
    </div>
  );
}
