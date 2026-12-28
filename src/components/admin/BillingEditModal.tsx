import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Modal } from "@/components/Modal";
import { supabase } from "@/lib/supabase";
import { logAudit } from "@/lib/audit";
import type { School } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button, Input } from "@/components/ui";

export const PLANS = [
  { value: "essai", label: "Essai" },
  { value: "standard", label: "Standard" },
  { value: "premium", label: "Premium" },
] as const;

export const BILLING_STATUSES = [
  { value: "trial", label: "Essai" },
  { value: "active", label: "Actif" },
  { value: "past_due", label: "Impayé" },
  { value: "cancelled", label: "Annulé" },
] as const;

export const BILLING_STATUS_CLS: Record<string, string> = {
  active: "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100",
  trial: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
  past_due: "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200",
  cancelled: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

export const planLabel = (v: string | null | undefined) => PLANS.find((p) => p.value === v)?.label ?? v ?? "—";
export const billingLabel = (v: string | null | undefined) => BILLING_STATUSES.find((s) => s.value === v)?.label ?? v ?? "—";

const DAY = 86_400_000;
export function daysLeft(iso: string | null | undefined) {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / DAY);
}
export const toDateInputValue = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");
export function frDate(ymd: string) {
  return ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "aucune";
}
/** yyyy-mm-dd, from a base date (or today) plus n months */
function addMonths(base: string, n: number) {
  const d = base && new Date(`${base}T12:00:00`).getTime() > Date.now() ? new Date(`${base}T12:00:00`) : new Date();
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
}
/** 31 July of the current school year */
function endOfSchoolYear() {
  const now = new Date();
  const y = now.getMonth() >= 7 ? now.getFullYear() + 1 : now.getFullYear();
  return `${y}-07-31`;
}

type Billable = Pick<School, "id" | "name" | "plan" | "billing_status" | "subscription_ends_at">;

/** Change a school's plan, status and end date; shows the changes before saving and records them in the audit. */
export function BillingEditModal({ school, onClose }: { school: Billable; onClose: () => void }) {
  const qc = useQueryClient();
  const baseline = {
    plan: school.plan ?? "essai",
    billing_status: school.billing_status ?? "trial",
    subscription_ends_at: toDateInputValue(school.subscription_ends_at),
  };
  const [draft, setDraft] = useState(baseline);
  const [saving, setSaving] = useState(false);

  const changes = [
    draft.plan !== baseline.plan ? ["Plan", planLabel(baseline.plan), planLabel(draft.plan)] : null,
    draft.billing_status !== baseline.billing_status ? ["Statut", billingLabel(baseline.billing_status), billingLabel(draft.billing_status)] : null,
    draft.subscription_ends_at !== baseline.subscription_ends_at ? ["Fin", frDate(baseline.subscription_ends_at), frDate(draft.subscription_ends_at)] : null,
  ].filter(Boolean) as [string, string, string][];

  const seg = (active: boolean) =>
    cn("rounded px-3 py-1.5 text-sm font-medium transition", active ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300");

  const save = async () => {
    setSaving(true);
    const payload = {
      plan: draft.plan,
      billing_status: draft.billing_status,
      subscription_ends_at: draft.subscription_ends_at ? new Date(`${draft.subscription_ends_at}T23:59:59`).toISOString() : null,
    };
    const { error } = await supabase.from("ecoles").update(payload).eq("id", school.id);
    setSaving(false);
    if (error) {
      toast.error("Impossible d'enregistrer l'abonnement");
      return;
    }
    await logAudit("update_billing", "school", school.id, payload);
    toast.success(`Abonnement mis à jour — ${school.name}`);
    void qc.invalidateQueries({ queryKey: ["admin-billing-schools"] });
    void qc.invalidateQueries({ queryKey: ["ecoles"] });
    void qc.invalidateQueries({ queryKey: ["ecole", school.id] });
    void qc.invalidateQueries({ queryKey: ["ecole-activity", school.id] });
    onClose();
  };

  return (
    <Modal open title={`Abonnement — ${school.name}`} onClose={() => (saving ? undefined : onClose())} size="lg">
      <div className="space-y-5">
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-50">Plan</p>
          <div className="inline-flex rounded-md border border-slate-200 p-1 dark:border-[var(--border)]">
            {PLANS.map((p) => (
              <button key={p.value} type="button" className={seg(draft.plan === p.value)} onClick={() => setDraft({ ...draft, plan: p.value })}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-50">Statut</p>
          <div className="inline-flex flex-wrap rounded-md border border-slate-200 p-1 dark:border-[var(--border)]">
            {BILLING_STATUSES.map((p) => (
              <button key={p.value} type="button" className={seg(draft.billing_status === p.value)} onClick={() => setDraft({ ...draft, billing_status: p.value })}>
                {p.label}
              </button>
            ))}
          </div>
          {draft.billing_status === "cancelled" ? (
            <p className="mt-2 text-xs text-slate-500">« Annulé » marque l’abonnement comme résilié ; l’école reste active tant que vous ne la désactivez pas depuis sa page.</p>
          ) : null}
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-50">Fin de l’abonnement</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" className="w-44" value={draft.subscription_ends_at} onChange={(e) => setDraft({ ...draft, subscription_ends_at: e.target.value })} />
            {[
              ["+1 mois", () => addMonths(draft.subscription_ends_at, 1)],
              ["+3 mois", () => addMonths(draft.subscription_ends_at, 3)],
              ["+1 an", () => addMonths(draft.subscription_ends_at, 12)],
              ["Fin d’année scolaire (31 juil.)", endOfSchoolYear],
            ].map(([label, fn]) => (
              <button
                key={label as string}
                type="button"
                onClick={() => setDraft({ ...draft, subscription_ends_at: (fn as () => string)() })}
                className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-brand-500 hover:text-brand-800 dark:border-[var(--border)] dark:text-slate-200"
              >
                {label as string}
              </button>
            ))}
            {draft.subscription_ends_at ? (
              <button type="button" onClick={() => setDraft({ ...draft, subscription_ends_at: "" })} className="text-xs font-medium text-slate-500 hover:underline">
                Pas de date
              </button>
            ) : null}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">« +1 mois » part de la date de fin actuelle si elle n’est pas passée, sinon d’aujourd’hui.</p>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm dark:border-[var(--border)] dark:bg-slate-900/40">
          {changes.length === 0 ? (
            <p className="text-slate-500">Aucun changement.</p>
          ) : (
            <ul className="space-y-1">
              {changes.map(([k, from, to]) => (
                <li key={k}>
                  <span className="font-semibold">{k} :</span> <span className="text-slate-500 line-through">{from}</span> → <span className="font-semibold text-brand-800 dark:text-brand-100">{to}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Annuler
          </Button>
          <Button type="button" disabled={saving || changes.length === 0} onClick={() => void save()}>
            {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
