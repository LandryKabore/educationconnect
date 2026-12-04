import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CircleHelp, CreditCard, Pencil } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useTabTour, coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { DateRow, SelectRow } from "@/native/ecole/kit";
import { Loading } from "@/native/ecole/ui";
import { ActiveChip, BannerStat, Caption, FilterBar, HOME_CARD, INK, Notices, PButton, PChip, PEmpty, PlatformBanner, RED, SwitchRow, audit, fmt, type PTone } from "./kit";
import { fetchSchools, isActive, type PSchool } from "./data";

/** Android super admin « Abonnements » = iOS PlatformBillingView (web AdminBilling, saved to the audit log). */
const STEPS: CoachMarkStep[] = [
  { id: "ab.stats", icon: <CreditCard />, title: "Facturation", message: "Combien d’écoles paient, sont en essai, en retard de paiement ou ont annulé." },
  { id: "ab.list", icon: <Building2 />, title: "Par école", message: "Le plan, le statut et la fin d’abonnement. « Modifier » pour les changer." },
  { id: "ab.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
export const PLANS = [{ value: "essai", label: "Essai" }, { value: "standard", label: "Standard" }, { value: "premium", label: "Premium" }];
export const STATUSES = [{ value: "trial", label: "Essai" }, { value: "active", label: "Actif" }, { value: "past_due", label: "Impayé" }, { value: "cancelled", label: "Annulé" }];
const TONE: Record<string, PTone> = { active: "emerald", trial: "sky", past_due: "amber", cancelled: "rose" };
export const StatusChip = ({ s }: { s?: string | null }) => <PChip tone={TONE[s ?? ""] ?? "slate"}>{STATUSES.find((x) => x.value === s)?.label ?? s ?? "—"}</PChip>;
type Edit = { school: PSchool; plan: string; status: string; hasEnd: boolean; end: string };
const day = (iso?: string | null) => (iso ? fmt(iso, "yyyy-MM-dd") : null);

export default function PlatformBillingNative() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("toutes");
  const [edit, setEdit] = useState<Edit | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["admin-billing-ios"], queryFn: () => fetchSchools("id, name, active, plan, billing_status, subscription_ends_at") });
  const tour = useTabTour("admin-abonnements", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  if (!ready) return <Loading />;
  const schools = q.data ?? [];
  const status = (s: PSchool) => s.billing_status ?? "trial";
  const count = (k: string) => schools.filter((s) => status(s) === k).length;
  const visible = filter === "toutes" ? schools : schools.filter((s) => status(s) === filter);
  const dirty = (e: Edit) => e.plan !== (e.school.plan ?? "essai") || e.status !== status(e.school) || day(e.school.subscription_ends_at) !== (e.hasEnd ? e.end : null);

  const save = async (e: Edit) => {
    setSaving(true);
    const end = e.hasEnd ? new Date(`${e.end}T23:59:59`).toISOString() : null;
    const { error } = await supabase.from("ecoles").update({ plan: e.plan, billing_status: e.status, subscription_ends_at: end }).eq("id", e.school.id);
    if (error) {
      setSaving(false);
      return setFormError("Impossible d'enregistrer l'abonnement");
    }
    await audit("update_billing", "school", e.school.id, { plan: e.plan, billing_status: e.status, subscription_ends_at: end });
    setSaving(false);
    setEdit(null);
    setNotice(`Abonnement mis à jour : ${e.school.name}.`);
    void q.refetch();
    void qc.invalidateQueries({ queryKey: ["admin-dashboard-ios"] });
  };

  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title="Abonnements" subtitle="Plans et statuts de facturation par école." onHelp={tour.start} helpId="ab.help">
        <div className="grid grid-cols-2 gap-2" {...coachTarget("ab.stats")}>
          <BannerStat label="Actifs" value={count("active")} />
          <BannerStat label="En essai" value={count("trial")} />
          <BannerStat label="Impayés" value={count("past_due")} />
          <BannerStat label="Annulés" value={count("cancelled")} />
        </div>
      </PlatformBanner>
      <FilterBar value={filter} onChange={setFilter} options={[{ key: "toutes", label: "Toutes", count: schools.length }, ...STATUSES.map((s) => ({ key: s.value, label: s.label, count: count(s.value) }))]} />
      <Notices notice={notice} error={q.error ? "Impossible de charger les abonnements." : null} />
      <div className="space-y-2.5" {...coachTarget("ab.list")}>
        {visible.length === 0 ? (
          <PEmpty text={schools.length === 0 ? "Aucune école enregistrée." : "Aucune école dans ce statut."} />
        ) : (
          visible.map((s) => (
            <article key={s.id} className={cn(HOME_CARD, "space-y-2.5 p-3.5")}>
              <div className="flex items-start gap-2">
                <Link to={`/admin/ecoles/${s.id}`} className={cn("min-w-0 flex-1 text-[17px] font-semibold", INK)}>
                  {s.name}
                </Link>
                <ActiveChip on={isActive(s)} />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Caption className="text-[10px]">Plan</Caption>
                  <p className={cn("truncate text-[15px] font-semibold", INK)}>{PLANS.find((p) => p.value === (s.plan ?? "essai"))?.label ?? s.plan ?? "—"}</p>
                </div>
                <div className="space-y-[3px]">
                  <Caption className="text-[10px]">Statut</Caption>
                  <StatusChip s={status(s)} />
                </div>
                <div>
                  <Caption className="text-[10px]">Fin</Caption>
                  <p className={cn("truncate text-[15px] font-semibold", INK)}>{s.subscription_ends_at ? fmt(s.subscription_ends_at) : "—"}</p>
                </div>
              </div>
              <PButton
                outline
                icon={<Pencil />}
                onClick={() => {
                  setFormError(null);
                  setEdit({ school: s, plan: s.plan ?? "essai", status: status(s), hasEnd: !!s.subscription_ends_at, end: day(s.subscription_ends_at) ?? fmt(new Date().toISOString(), "yyyy-MM-dd") });
                }}
              >
                Modifier
              </PButton>
            </article>
          ))
        )}
      </div>
      <EduFormSheet open={!!edit} title="Abonnement" subtitle={edit?.school.name} primary={saving ? "Enregistrement…" : "Enregistrer"} primaryDisabled={!edit || !dirty(edit)} busy={saving} onPrimary={() => edit && void save(edit)} onClose={() => setEdit(null)}>
        {edit ? (
          <div className="space-y-5">
            <EduSheetSection title="Abonnement">
              <SelectRow label="Plan" value={edit.plan} onChange={(v) => setEdit({ ...edit, plan: v })} options={PLANS} />
              <SelectRow label="Statut" value={edit.status} onChange={(v) => setEdit({ ...edit, status: v })} options={STATUSES} />
            </EduSheetSection>
            <EduSheetSection title="Fin d’abonnement">
              <SwitchRow label="Date de fin" checked={edit.hasEnd} onChange={(v) => setEdit({ ...edit, hasEnd: v })} />
              {edit.hasEnd ? <DateRow label="Jusqu’au" value={edit.end} onChange={(v) => setEdit({ ...edit, end: v })} /> : null}
            </EduSheetSection>
            {formError ? <p className={cn("px-1 text-[13px] font-semibold", RED)}>{formError}</p> : null}
          </div>
        ) : null}
      </EduFormSheet>
      {tour.overlay}
    </div>
  );
}
