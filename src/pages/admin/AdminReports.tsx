import { SectionTabs } from "@/components/admin/SectionTabs";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fr } from "date-fns/locale";
import { ChevronRight, Download } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { School } from "@/lib/types";
import { schoolTypeLabel } from "@/lib/schoolForm";
import { fetchAdminUsersFacets } from "@/lib/scaleApi";
import { downloadBlob } from "@/lib/studentCsv";
import { formatDateSafe } from "@/lib/dateFr";
import { cn } from "@/lib/utils";
import { Button, EmptyState } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";
import { SearchField } from "@/components/SearchField";

type Filter = "all" | "noadmin" | "nostudents" | "inactive" | "trial" | "pastdue";

const FILTERS: [Filter, string][] = [
  ["all", "Toutes"],
  ["noadmin", "Sans admin"],
  ["nostudents", "Sans élèves"],
  ["trial", "En essai"],
  ["pastdue", "Impayées"],
  ["inactive", "Inactives"],
];

const BILLING: Record<string, { label: string; cls: string }> = {
  active: { label: "Abonnée", cls: "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100" },
  trial: { label: "Essai", cls: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200" },
  past_due: { label: "Impayé", cls: "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200" },
  cancelled: { label: "Résiliée", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
};

/** Schools created for tests: their name starts with « TEST ». */
const isTestSchool = (x: School) => /^test\b/i.test(x.name.trim());

type Row = School & { admins: number; students: number; teachers: number };

export default function AdminReports() {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [hideTests, setHideTestsState] = useState(() => localStorage.getItem("edufaso.admin.hideTests") !== "0");
  const setHideTests = (v: boolean) => {
    localStorage.setItem("edufaso.admin.hideTests", v ? "1" : "0");
    setHideTestsState(v);
  };

  const { data: schools = [], isLoading } = useQuery({
    queryKey: ["ecoles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ecoles").select("*").order("name");
      if (error) throw error;
      return data as School[];
    },
  });

  const { data: adminRoles = [] } = useQuery({
    queryKey: ["admin-reports-school-admins"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roles_utilisateurs")
        .select("school_id")
        .eq("role", "school_admin")
        .eq("active", true);
      if (error) throw error;
      return (data ?? []) as { school_id: string | null }[];
    },
  });

  // per-school counts, from the same summary the Utilisateurs page uses
  const { data: studentFacets } = useQuery({
    queryKey: ["admin-users", "facets", "student", ""],
    queryFn: () => fetchAdminUsersFacets("student"),
  });
  const { data: teacherFacets } = useQuery({
    queryKey: ["admin-users", "facets", "teacher", ""],
    queryFn: () => fetchAdminUsersFacets("teacher"),
  });

  const rows: Row[] = useMemo(() => {
    const admins = new Map<string, number>();
    for (const r of adminRoles) if (r.school_id) admins.set(r.school_id, (admins.get(r.school_id) ?? 0) + 1);
    const students = new Map((studentFacets?.schools ?? []).map((x) => [x.id, x.count]));
    const teachers = new Map((teacherFacets?.schools ?? []).map((x) => [x.id, x.count]));
    return schools
      .filter((x) => !hideTests || !isTestSchool(x))
      .map((x) => ({ ...x, admins: admins.get(x.id) ?? 0, students: students.get(x.id) ?? 0, teachers: teachers.get(x.id) ?? 0 }));
  }, [schools, adminRoles, studentFacets, teacherFacets, hideTests]);

  const testCount = useMemo(() => schools.filter(isTestSchool).length, [schools]);

  const matches = (x: Row, f: Filter) => {
    switch (f) {
      case "noadmin":
        return x.active && x.admins === 0;
      case "nostudents":
        return x.active && x.students === 0;
      case "inactive":
        return !x.active;
      case "trial":
        return (x.billing_status ?? "trial") === "trial";
      case "pastdue":
        return x.billing_status === "past_due";
      default:
        return true;
    }
  };

  const counts = useMemo(() => {
    const c = {} as Record<Filter, number>;
    for (const [f] of FILTERS) c[f] = rows.filter((x) => matches(x, f)).length;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((x) => matches(x, filter) && (!q || `${x.name} ${x.city ?? ""} ${x.code ?? ""}`.toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, search]);

  const totals = useMemo(
    () => ({
      students: rows.reduce((n, x) => n + x.students, 0),
      teachers: rows.reduce((n, x) => n + x.teachers, 0),
      recent: rows.filter((x) => Date.now() - new Date(x.created_at).getTime() < 30 * 86_400_000).length,
    }),
    [rows],
  );

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ["École", "Code", "Type", "Ville", "Région", "Admins", "Élèves", "Enseignants", "Abonnement", "Statut", "Créée le"];
    const lines = shown.map((x) =>
      [
        x.name,
        x.code ?? "",
        schoolTypeLabel(x.school_type),
        x.city ?? "",
        x.region ?? "",
        x.admins,
        x.students,
        x.teachers,
        (BILLING[x.billing_status ?? "trial"] ?? BILLING.trial).label,
        x.active ? "Active" : "Inactive",
        formatDateSafe(x.created_at, "dd/MM/yyyy", { locale: fr }),
      ]
        .map(esc)
        .join(";"),
    );
    downloadBlob(
      `rapport-ecoles-${new Date().toISOString().slice(0, 10)}.csv`,
      new Blob(["\ufeff" + [head.map(esc).join(";"), ...lines].join("\n")], { type: "text/csv;charset=utf-8" }),
    );
  };

  return (
    <div>
      <PageBanner eyebrow="Écoles"
        title="Rapports"
        subtitle="Chaque école en un coup d’œil : administrateur, élèves, enseignants, abonnement"
        stats={[
          { label: "Écoles", value: String(rows.length), hint: `${totals.recent} nouvelle${totals.recent > 1 ? "s" : ""} en 30 jours` },
          { label: "Élèves", value: totals.students.toLocaleString("fr-FR") },
          { label: "Enseignants", value: totals.teachers.toLocaleString("fr-FR") },
          { label: "Sans admin", value: String(counts.noadmin ?? 0), hint: "écoles actives" },
        ]}
        actions={
          <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={shown.length === 0}>
            <Download className="h-4 w-4" />
            Exporter (CSV)
          </Button>
        }
      />
      <SectionTabs group="ecoles" />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {FILTERS.map(([key, label]) => {
            const alert = key !== "all" && key !== "trial" && (counts[key] ?? 0) > 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded px-3 py-1.5 text-sm font-medium transition",
                  filter === key ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300",
                )}
              >
                {label}
                <span
                  className={cn(
                    "ml-1.5 text-xs",
                    filter === key ? "text-white/80" : alert ? "rounded bg-amber-500 px-1.5 py-0.5 font-bold text-white" : "text-slate-400",
                  )}
                >
                  {counts[key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
        <SearchField id="reports-search" value={search} onChange={setSearch} placeholder="École, ville ou code…" className="min-w-56 flex-1 lg:max-w-sm" />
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
        <EmptyState message={search.trim() ? `Aucune école ne correspond à « ${search.trim()} ».` : "Aucune école dans cette catégorie."} />
      ) : (
        <div className="overflow-x-auto rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-600 dark:border-[var(--border)] dark:bg-slate-900/40 dark:text-slate-300">
                <th className="px-4 py-2.5 font-semibold">École</th>
                <th className="px-3 py-2.5 font-semibold">Administrateur</th>
                <th className="px-3 py-2.5 text-right font-semibold">Élèves</th>
                <th className="px-3 py-2.5 text-right font-semibold">Enseignants</th>
                <th className="px-3 py-2.5 font-semibold">Abonnement</th>
                <th className="px-3 py-2.5 font-semibold">Créée</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[var(--border)]">
              {shown.map((x) => {
                const bill = BILLING[x.billing_status ?? "trial"] ?? BILLING.trial;
                return (
                  <tr key={x.id} className={cn("hover:bg-slate-50 dark:hover:bg-slate-900/40", !x.active && "bg-rose-50/40 dark:bg-rose-950/20")}>
                    <td className="px-4 py-2.5">
                      <Link to={`/admin/ecoles/${x.id}`} className="font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50">
                        {x.name}
                      </Link>
                      <span className="block text-xs text-slate-500">
                        {[schoolTypeLabel(x.school_type), x.city].filter((v) => v && v !== "—").join(" · ")}
                        {!x.active ? <span className="ml-1.5 font-semibold text-rose-700">· Inactive</span> : null}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      {x.admins > 0 ? (
                        <span className="text-slate-700 dark:text-slate-200">
                          {x.admins} admin{x.admins > 1 ? "s" : ""}
                        </span>
                      ) : (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">Sans admin</span>
                      )}
                    </td>
                    <td className={cn("px-3 py-2.5 text-right tabular-nums", x.students === 0 ? "text-slate-400" : "text-slate-800 dark:text-slate-100")}>
                      {x.students.toLocaleString("fr-FR")}
                    </td>
                    <td className={cn("px-3 py-2.5 text-right tabular-nums", x.teachers === 0 ? "text-slate-400" : "text-slate-800 dark:text-slate-100")}>
                      {x.teachers.toLocaleString("fr-FR")}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={cn("rounded px-2 py-0.5 text-xs font-semibold", bill.cls)}>{bill.label}</span>
                      {x.subscription_ends_at ? (
                        <span className="block text-xs text-slate-500">jusqu’au {formatDateSafe(x.subscription_ends_at, "d MMM yyyy", { locale: fr })}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-500">{formatDateSafe(x.created_at, "d MMM yyyy", { locale: fr })}</td>
                    <td className="pr-3">
                      <Link to={`/admin/ecoles/${x.id}`} aria-label={`Ouvrir ${x.name}`}>
                        <ChevronRight className="h-4 w-4 text-slate-300" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
