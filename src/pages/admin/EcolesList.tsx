import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronRight, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { School } from "@/lib/types";
import {
  emptySchoolForm,
  formToSchoolPayload,
  isSchoolFormComplete,
  schoolTypeLabel,
  type SchoolFormFields,
} from "@/lib/schoolForm";
import { SchoolFieldsForm } from "@/components/SchoolFieldsForm";
import { Modal } from "@/components/Modal";
import { SearchField } from "@/components/SearchField";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";
import { PageBanner } from "@/components/PageBanner";
import { SectionTabs } from "@/components/admin/SectionTabs";
import { fetchAdminUsersFacets } from "@/lib/scaleApi";
import { isTestSchool } from "@/hooks/useAdminTodo";
import { BILLING_STATUS_CLS, billingLabel, daysLeft, planLabel } from "@/components/admin/BillingEditModal";
import {
  MODULES,
  isMissingTableError,
  resolveModuleStates,
  type SchoolModuleRow,
} from "@/lib/modules";

type Filter = "toutes" | "actives" | "inactives" | "sans_admin" | "impayes";

type SchoolRow = School & { adminCount: number; modulesOn: number | null };

const AVAILABLE_MODULES = MODULES.filter((m) => m.available).length;

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export default function EcolesList() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [showForm, setShowForm] = useState(() => params.has("nouvelle"));
  const [hideTests, setHideTestsState] = useState(() => localStorage.getItem("edufaso.admin.hideTests") !== "0");
  const setHideTests = (v: boolean) => {
    localStorage.setItem("edufaso.admin.hideTests", v ? "1" : "0");
    setHideTestsState(v);
  };

  // « Nouvelle école » from another page opens the form here; drop the flag so a reload does not reopen it
  useEffect(() => {
    if (params.has("nouvelle")) {
      const next = new URLSearchParams(params);
      next.delete("nouvelle");
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [form, setForm] = useState<SchoolFormFields>(emptySchoolForm);
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("toutes");

  const { data: allSchools = [], isLoading } = useQuery({
    queryKey: ["ecoles", "liste-admin"],
    queryFn: async () => {
      const [
        { data, error },
        { data: adminRoles, error: rolesErr },
        { data: moduleRows, error: modulesErr },
      ] = await Promise.all([
        supabase.from("ecoles").select("*").order("name"),
        supabase
          .from("roles_utilisateurs")
          .select("school_id")
          .eq("role", "school_admin")
          .eq("active", true),
        supabase
          .from("ecole_modules")
          .select("school_id, module_key, enabled, settings"),
      ]);
      if (error) throw error;
      if (rolesErr) throw rolesErr;
      const modulesKnown = !modulesErr || !isMissingTableError(modulesErr);
      const modulesBySchool = new Map<string, SchoolModuleRow[]>();
      for (const row of (moduleRows ?? []) as SchoolModuleRow[]) {
        const list = modulesBySchool.get(row.school_id) ?? [];
        list.push(row);
        modulesBySchool.set(row.school_id, list);
      }

      const adminCounts = new Map<string, number>();
      for (const row of adminRoles ?? []) {
        if (!row.school_id) continue;
        adminCounts.set(
          row.school_id,
          (adminCounts.get(row.school_id) ?? 0) + 1,
        );
      }

      return (data as School[]).map((school): SchoolRow => {
        const states = resolveModuleStates(modulesBySchool.get(school.id));
        return {
          ...school,
          adminCount: adminCounts.get(school.id) ?? 0,
          modulesOn:
            modulesKnown && !modulesErr
              ? MODULES.filter((m) => m.available && states[m.key]).length
              : null,
        };
      });
    },
  });

  const { data: studentFacets } = useQuery({
    queryKey: ["admin-users", "facets", "student", ""],
    queryFn: () => fetchAdminUsersFacets("student"),
  });
  const students = useMemo(() => new Map((studentFacets?.schools ?? []).map((x) => [x.id, x.count])), [studentFacets]);

  const testCount = useMemo(() => allSchools.filter(isTestSchool).length, [allSchools]);
  const schools = useMemo(() => (hideTests ? allSchools.filter((x) => !isTestSchool(x)) : allSchools), [allSchools, hideTests]);

  const counts = useMemo(
    () => ({
      toutes: schools.length,
      actives: schools.filter((s) => s.active).length,
      inactives: schools.filter((s) => !s.active).length,
      sans_admin: schools.filter((s) => s.active && s.adminCount === 0).length,
      impayes: schools.filter((s) => s.billing_status === "past_due").length,
    }),
    [schools],
  );

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    return schools.filter((s) => {
      if (filter === "actives" && !s.active) return false;
      if (filter === "inactives" && s.active) return false;
      if (filter === "sans_admin" && (!s.active || s.adminCount > 0)) return false;
      if (filter === "impayes" && s.billing_status !== "past_due") return false;
      if (!q) return true;
      return normalize([s.name, s.code, s.city, s.region].filter(Boolean).join(" ")).includes(q);
    });
  }, [schools, query, filter]);

  const setField = (key: keyof SchoolFormFields, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const closeForm = () => {
    setShowForm(false);
    setForm(emptySchoolForm);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSchoolFormComplete(form)) {
      toast.error("Tous les champs sont obligatoires");
      return;
    }
    setSubmitting(true);
    const { data, error } = await supabase.from("ecoles").insert(formToSchoolPayload(form)).select("id").single();
    setSubmitting(false);
    if (error) {
      toast.error(error.message.includes("duplicate") || error.code === "23505" ? "Ce code d'école existe déjà" : "Impossible de créer l'école");
      return;
    }
    toast.success("École créée : invitez maintenant son administration");
    closeForm();
    void qc.invalidateQueries({ queryKey: ["ecoles"] });
    // next step for a new school: invite the people who will run it
    if (data?.id) navigate(`/admin/ecoles/${data.id}?tab=administration`);
  };

  const FILTERS: [Filter, string][] = [
    ["toutes", "Toutes"],
    ["actives", "Actives"],
    ["sans_admin", "Sans administration"],
    ["impayes", "Impayées"],
    ["inactives", "Inactives"],
  ];
  const cols = "md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_6rem_6rem_minmax(0,1.3fr)_5.5rem_1rem]";

  return (
    <div>
      <PageBanner
        eyebrow="Écoles"
        title="Établissements"
        subtitle="Toutes les écoles de la plateforme. Ouvrez-en une pour tout gérer : administration, abonnement, modules."
        stats={
          isLoading
            ? undefined
            : [
                { label: "Écoles", value: String(counts.toutes) },
                { label: "Actives", value: String(counts.actives) },
                { label: "Sans administration", value: String(counts.sans_admin), hint: counts.sans_admin ? "à inviter" : "aucune" },
                { label: "Impayées", value: String(counts.impayes) },
              ]
        }
        actions={
          <Button size="sm" onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" />
            Nouvelle école
          </Button>
        }
      />
      <SectionTabs group="ecoles" />

      {showForm ? (
        <Modal open={showForm} title="Nouvelle école" onClose={closeForm} closeDisabled={submitting} size="lg">
          <p className="mb-4 text-sm text-slate-500">Tous les champs sont obligatoires. Vous inviterez son administration juste après.</p>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <SchoolFieldsForm form={form} onChange={setField} idPrefix="new" />
            <div className="flex gap-2">
              <Button type="submit" disabled={submitting}>
                {submitting ? "Création…" : "Créer l’école"}
              </Button>
              <Button type="button" variant="ghost" onClick={closeForm}>
                Annuler
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Filtrer les écoles" className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 text-sm font-medium dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {FILTERS.map(([key, label]) => {
            const alert = (key === "sans_admin" || key === "impayes") && counts[key] > 0;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={cn("whitespace-nowrap rounded px-3 py-1.5 transition", filter === key ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300")}
              >
                {label}
                <span className={cn("ml-1.5 text-xs tabular-nums", filter === key ? "text-white/80" : alert ? "rounded bg-amber-500 px-1.5 py-0.5 font-bold text-white" : "text-slate-400")}>
                  {counts[key]}
                </span>
              </button>
            );
          })}
        </div>
        <SearchField id="ecoles-search" value={query} onChange={setQuery} placeholder="Nom, code ou ville…" className="min-w-56 flex-1 lg:max-w-sm" />
        {testCount > 0 ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={hideTests} onChange={(e) => setHideTests(e.target.checked)} className="h-4 w-4" />
            Masquer les écoles de test ({testCount})
          </label>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
        <div className={cn("hidden gap-4 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600 md:grid dark:border-[var(--border)] dark:bg-slate-900/40 dark:text-slate-300", cols)}>
          <span>École</span>
          <span>Ville</span>
          <span className="text-right">Élèves</span>
          <span>Administration</span>
          <span>Abonnement</span>
          <span>Modules</span>
          <span />
        </div>
        {isLoading ? (
          <p className="px-4 py-6 text-sm text-slate-500">Chargement…</p>
        ) : visible.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-500">
            {schools.length === 0 ? "Aucune école enregistrée." : query.trim() ? `Aucune école ne correspond à « ${query.trim()} ».` : "Aucune école dans cette catégorie."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
            {visible.map((s) => (
              <SchoolListRow key={s.id} school={s} students={students.get(s.id) ?? 0} cols={cols} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function SchoolListRow({ school: s, students, cols }: { school: SchoolRow; students: number; cols: string }) {
  const st = s.billing_status ?? "trial";
  const left = daysLeft(s.subscription_ends_at);
  const soon = left !== null && left <= 30 && st !== "cancelled";
  const type = s.school_type ? schoolTypeLabel(s.school_type) : null;
  return (
    <li>
      <Link
        to={`/admin/ecoles/${s.id}`}
        className={cn("group flex flex-col gap-1 px-4 py-3 transition hover:bg-slate-50 md:grid md:items-center md:gap-4 dark:hover:bg-slate-900/40", cols, !s.active && "bg-rose-50/40 dark:bg-rose-950/20")}
      >
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-slate-900 group-hover:text-brand-700 dark:text-slate-50" title={s.name}>
              {s.name}
            </span>
            {!s.active ? <span className="shrink-0 rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">Inactive</span> : null}
          </span>
          <span className="block truncate text-xs text-slate-500">{[type && type !== "—" ? type : null, s.code].filter(Boolean).join(" · ") || "—"}</span>
        </span>
        <span className="truncate text-xs text-slate-600 md:text-sm dark:text-slate-300">{[s.city, s.region].filter(Boolean).join(" · ") || "—"}</span>
        <span className={cn("hidden text-right text-sm tabular-nums md:block", students ? "text-slate-800 dark:text-slate-100" : "text-slate-400")}>{students.toLocaleString("fr-FR")}</span>
        <span className="text-xs md:text-sm">
          {s.adminCount > 0 ? (
            <span className="text-slate-700 dark:text-slate-200">
              {s.adminCount} personne{s.adminCount > 1 ? "s" : ""}
            </span>
          ) : (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">À inviter</span>
          )}
        </span>
        <span className="min-w-0">
          <span className={cn("rounded px-1.5 py-0.5 text-xs font-semibold", BILLING_STATUS_CLS[st] ?? BILLING_STATUS_CLS.trial)}>{billingLabel(st)}</span>
          <span className={cn("ml-1.5 text-xs", soon ? "font-semibold text-amber-700" : "text-slate-500")}>
            {planLabel(s.plan)}
            {left !== null && soon ? (left < 0 ? " · terminé" : ` · ${left} j`) : ""}
          </span>
        </span>
        <span className="hidden text-sm tabular-nums text-slate-600 md:block dark:text-slate-300">
          {s.modulesOn == null ? (
            "—"
          ) : (
            <>
              {s.modulesOn}
              <span className="text-slate-400"> / {AVAILABLE_MODULES}</span>
            </>
          )}
        </span>
        <ChevronRight className="hidden h-4 w-4 text-slate-300 transition group-hover:text-slate-500 md:block" aria-hidden />
      </Link>
    </li>
  );
}
