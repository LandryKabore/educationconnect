import { useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import { Modal } from "@/components/Modal";
import { SearchField } from "@/components/SearchField";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { logAudit } from "@/lib/audit";
import type { School } from "@/lib/types";
import { Button, EmptyState, Input } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";


const PLANS = [
  { value: "essai", label: "Essai" },
  { value: "standard", label: "Standard" },
  { value: "premium", label: "Premium" },
] as const;

const BILLING_STATUSES = [
  { value: "trial", label: "Essai" },
  { value: "active", label: "Actif" },
  { value: "past_due", label: "Impayé" },
  { value: "cancelled", label: "Annulé" },
] as const;

type BillingDraft = {
  plan: string;
  billing_status: string;
  subscription_ends_at: string;
};

function toDateInputValue(iso: string | null) {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function billingLabel(status: string | null) {
  return BILLING_STATUSES.find((s) => s.value === status)?.label ?? status ?? "—";
}

type Tab = "all" | "active" | "trial" | "past_due" | "cancelled" | "ending";
const TABS: [Tab, string][] = [
  ["all", "Toutes"],
  ["ending", "Fin sous 30 jours"],
  ["past_due", "Impayées"],
  ["active", "Abonnées"],
  ["trial", "En essai"],
  ["cancelled", "Annulées"],
];
const STATUS_CLS: Record<string, string> = {
  active: "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100",
  trial: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
  past_due: "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200",
  cancelled: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};
const planLabel = (v: string | null) => PLANS.find((p) => p.value === v)?.label ?? v ?? "—";
const isTestSchool = (x: School) => /^test\b/i.test(x.name.trim());
const DAY = 86_400_000;

function daysLeft(iso: string | null) {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / DAY);
}
function frDate(ymd: string) {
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

export default function AdminBilling() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [hideTests, setHideTestsState] = useState(() => localStorage.getItem("edufaso.admin.hideTests") !== "0");
  const setHideTests = (v: boolean) => {
    localStorage.setItem("edufaso.admin.hideTests", v ? "1" : "0");
    setHideTestsState(v);
  };
  const [editing, setEditing] = useState<School | null>(null);
  const [draft, setDraft] = useState<BillingDraft>({ plan: "essai", billing_status: "trial", subscription_ends_at: "" });
  const [saving, setSaving] = useState(false);

  const { data: allSchools = [], isLoading } = useQuery({
    queryKey: ["admin-billing-schools"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ecoles")
        .select("id, name, active, plan, billing_status, subscription_ends_at, city")
        .order("name");
      if (error) throw error;
      return data as School[];
    },
  });

  const testCount = allSchools.filter(isTestSchool).length;
  const schools = useMemo(() => (hideTests ? allSchools.filter((x) => !isTestSchool(x)) : allSchools), [allSchools, hideTests]);
  const inTab = (x: School, t: Tab) => {
    const st = x.billing_status ?? "trial";
    if (t === "all") return true;
    if (t === "ending") {
      const d = daysLeft(x.subscription_ends_at);
      return st !== "cancelled" && d !== null && d <= 30;
    }
    return st === t;
  };
  const count = (t: Tab) => schools.filter((x) => inTab(x, t)).length;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schools.filter((x) => inTab(x, tab) && (!q || `${x.name} ${x.city ?? ""}`.toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schools, tab, search]);

  const openEdit = (x: School) => {
    setEditing(x);
    setDraft({ plan: x.plan ?? "essai", billing_status: x.billing_status ?? "trial", subscription_ends_at: toDateInputValue(x.subscription_ends_at) });
  };
  const baseline = editing
    ? { plan: editing.plan ?? "essai", billing_status: editing.billing_status ?? "trial", subscription_ends_at: toDateInputValue(editing.subscription_ends_at) }
    : draft;
  const changes = editing
    ? [
        draft.plan !== baseline.plan ? ["Plan", planLabel(baseline.plan), planLabel(draft.plan)] : null,
        draft.billing_status !== baseline.billing_status ? ["Statut", billingLabel(baseline.billing_status), billingLabel(draft.billing_status)] : null,
        draft.subscription_ends_at !== baseline.subscription_ends_at ? ["Fin", frDate(baseline.subscription_ends_at), frDate(draft.subscription_ends_at)] : null,
      ].filter(Boolean) as [string, string, string][]
    : [];

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    const payload = {
      plan: draft.plan,
      billing_status: draft.billing_status,
      subscription_ends_at: draft.subscription_ends_at ? new Date(`${draft.subscription_ends_at}T23:59:59`).toISOString() : null,
    };
    const { error } = await supabase.from("ecoles").update(payload).eq("id", editing.id);
    setSaving(false);
    if (error) {
      toast.error("Impossible d'enregistrer l'abonnement");
      return;
    }
    await logAudit("update_billing", "school", editing.id, payload);
    toast.success(`Abonnement mis à jour — ${editing.name}`);
    setEditing(null);
    void qc.invalidateQueries({ queryKey: ["admin-billing-schools"] });
    void qc.invalidateQueries({ queryKey: ["ecoles"] });
  };

  const seg = (active: boolean) =>
    cn("rounded px-3 py-1.5 text-sm font-medium transition", active ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300");

  return (
    <div>
      <PageBanner
        title="Abonnements"
        subtitle="Plan, statut et date de fin de chaque école"
        stats={[
          { label: "Abonnées", value: String(count("active")) },
          { label: "En essai", value: String(count("trial")) },
          { label: "Impayées", value: String(count("past_due")) },
          { label: "Fin sous 30 jours", value: String(count("ending")) },
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {TABS.map(([key, label]) => {
            const alert = (key === "ending" || key === "past_due") && count(key) > 0;
            return (
              <button key={key} type="button" onClick={() => setTab(key)} className={seg(tab === key)}>
                {label}
                <span className={cn("ml-1.5 text-xs", tab === key ? "text-white/80" : alert ? "rounded bg-amber-500 px-1.5 py-0.5 font-bold text-white" : "text-slate-400")}>
                  {count(key)}
                </span>
              </button>
            );
          })}
        </div>
        <SearchField id="billing-search" value={search} onChange={setSearch} placeholder="École ou ville…" className="min-w-56 flex-1 lg:max-w-sm" />
        {testCount > 0 ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={hideTests} onChange={(e) => setHideTests(e.target.checked)} className="h-4 w-4" />
            Masquer les écoles de test ({testCount})
          </label>
        ) : null}
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : shown.length === 0 ? (
        <EmptyState message="Aucune école dans cette liste." />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {shown.map((x) => {
            const st = x.billing_status ?? "trial";
            const d = daysLeft(x.subscription_ends_at);
            return (
              <li key={x.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", !x.active && "bg-rose-50/40 dark:bg-rose-950/20")}>
                <span className="min-w-0 flex-1 basis-56">
                  <Link to={`/admin/ecoles/${x.id}`} className="block truncate text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50">
                    {x.name}
                  </Link>
                  <span className="block text-xs text-slate-500">
                    {x.city ?? ""}
                    {!x.active ? <span className="font-semibold text-rose-700">{x.city ? " · " : ""}École inactive</span> : null}
                  </span>
                </span>
                <span className="w-24 shrink-0 text-sm text-slate-700 dark:text-slate-200">{planLabel(x.plan)}</span>
                <span className="w-24 shrink-0">
                  <span className={cn("rounded px-2 py-0.5 text-xs font-semibold", STATUS_CLS[st] ?? STATUS_CLS.trial)}>{billingLabel(st)}</span>
                </span>
                <span className="w-44 shrink-0 text-sm">
                  {x.subscription_ends_at ? (
                    <>
                      <span className="block text-slate-700 dark:text-slate-200">{frDate(toDateInputValue(x.subscription_ends_at))}</span>
                      <span className={cn("block text-xs", d !== null && d < 0 ? "font-semibold text-rose-700" : d !== null && d <= 30 ? "font-semibold text-amber-700" : "text-slate-500")}>
                        {d === null ? "" : d < 0 ? `terminé depuis ${-d} j` : d === 0 ? "se termine aujourd’hui" : `dans ${d} j`}
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">Pas de date de fin</span>
                  )}
                </span>
                <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => openEdit(x)}>
                  <Pencil className="h-4 w-4" />
                  Modifier
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {editing ? (
        <Modal open title={`Abonnement — ${editing.name}`} onClose={() => (saving ? undefined : setEditing(null))} size="lg">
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
                <p className="mt-2 text-xs text-slate-500">« Annulé » marque l’abonnement comme résilié ; l’école reste active tant que vous ne la désactivez pas depuis sa fiche.</p>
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
              <Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(null)}>
                Annuler
              </Button>
              <Button type="button" disabled={saving || changes.length === 0} onClick={() => void save()}>
                {saving ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
