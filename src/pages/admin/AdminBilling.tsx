import { SectionTabs } from "@/components/admin/SectionTabs";
import { useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import { SearchField } from "@/components/SearchField";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import {
  BillingEditModal,
  BILLING_STATUS_CLS,
  billingLabel,
  daysLeft,
  frDate,
  planLabel,
  toDateInputValue,
} from "@/components/admin/BillingEditModal";
import type { School } from "@/lib/types";
import { Button, EmptyState } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";


type Tab = "all" | "active" | "trial" | "past_due" | "cancelled" | "ending";
const TABS: [Tab, string][] = [
  ["all", "Toutes"],
  ["ending", "Fin sous 30 jours"],
  ["past_due", "Impayées"],
  ["active", "Abonnées"],
  ["trial", "En essai"],
  ["cancelled", "Annulées"],
];
const STATUS_CLS = BILLING_STATUS_CLS;
const isTestSchool = (x: School) => /^test\b/i.test(x.name.trim());

export default function AdminBilling() {
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [hideTests, setHideTestsState] = useState(() => localStorage.getItem("edufaso.admin.hideTests") !== "0");
  const setHideTests = (v: boolean) => {
    localStorage.setItem("edufaso.admin.hideTests", v ? "1" : "0");
    setHideTestsState(v);
  };
  const [editing, setEditing] = useState<School | null>(null);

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

  const openEdit = (x: School) => setEditing(x);

  const seg = (active: boolean) =>
    cn("rounded px-3 py-1.5 text-sm font-medium transition", active ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300");

  return (
    <div>
      <PageBanner eyebrow="Écoles"
        title="Abonnements"
        subtitle="Plan, statut et date de fin de chaque école"
        stats={[
          { label: "Abonnées", value: String(count("active")) },
          { label: "En essai", value: String(count("trial")) },
          { label: "Impayées", value: String(count("past_due")) },
          { label: "Fin sous 30 jours", value: String(count("ending")) },
        ]}
      />
      <SectionTabs group="ecoles" />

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

      {editing ? <BillingEditModal school={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}
