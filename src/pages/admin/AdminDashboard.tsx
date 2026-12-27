import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { AlertTriangle, Building2, CheckCircle2, ChevronRight, ClipboardList, CreditCard, Download, FileBarChart, Mail, Plus, RefreshCw, ScrollText, Users, Zap } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { schoolTypeLabel } from "@/lib/schoolForm";
import { getTimeGreeting } from "@/lib/greeting";
import { relativeFr } from "@/lib/portalHomeFormat";
import { formatDateSafe } from "@/lib/dateFr";
import { fullName, cn } from "@/lib/utils";
import type { School as SchoolRow } from "@/lib/types";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui";
import {
  AdminEmpty,
  AdminList,
  AdminListRow,
  AdminLoading,
  AdminPageHeader,
  AdminSection,
  AdminStatusDot,
} from "@/components/admin/AdminKit";

const DAY_MS = 24 * 60 * 60 * 1000;

type PendingInvite = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  role: string;
  school_id: string | null;
  expires_at: string;
  created_at: string;
  ecoles: { name: string } | null;
};

type AttentionGroup = {
  key: string;
  tone: "warning" | "danger";
  title: string;
  hint?: string;
  to?: string;
  action?: string;
  items: { id: string; label: string; to: string }[];
};

/** Schools created for tests: their name starts with « TEST ». */
const isTestSchool = (x: SchoolRow) => /^test\b/i.test(x.name.trim());

const BILLING: Record<string, { label: string; cls: string }> = {
  active: { label: "Abonnée", cls: "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100" },
  trial: { label: "Essai", cls: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200" },
  past_due: { label: "Impayé", cls: "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200" },
  cancelled: { label: "Résiliée", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
};

const SHORTCUTS: [string, string, typeof Building2][] = [
  ["/admin/ecoles", "Écoles", Building2],
  ["/admin/utilisateurs", "Utilisateurs", Users],
  ["/admin/abonnements", "Abonnements", CreditCard],
  ["/admin/rapports", "Rapports", FileBarChart],
  ["/admin/versions", "Versions de l’app", Download],
  ["/admin/audit", "Journal d’audit", ScrollText],
];

export default function AdminDashboard() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const refreshing = useIsFetching() > 0;

  const { data: allSchools = [], isLoading: loadingSchools } = useQuery({
    queryKey: ["ecoles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ecoles").select("*").order("name");
      if (error) throw error;
      return data as SchoolRow[];
    },
  });

  const { data: adminRoles = [] } = useQuery({
    queryKey: ["admin-dashboard-school-admins"],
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

  const { data: allInvites = [], isLoading: loadingInvites } = useQuery({
    queryKey: ["admin-dashboard-pending-invites"],
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invitations")
        .select(
          "id, email, first_name, last_name, role, school_id, expires_at, created_at, ecoles(name)",
        )
        .is("accepted_at", null)
        .is("cancelled_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as PendingInvite[];
    },
  });

  const [hideTests, setHideTestsState] = useState(() => localStorage.getItem("edufaso.admin.hideTests") !== "0");
  const setHideTests = (v: boolean) => {
    localStorage.setItem("edufaso.admin.hideTests", v ? "1" : "0");
    setHideTestsState(v);
  };
  const testCount = useMemo(() => allSchools.filter(isTestSchool).length, [allSchools]);
  const schools = useMemo(() => (hideTests ? allSchools.filter((x) => !isTestSchool(x)) : allSchools), [allSchools, hideTests]);
  const pendingInvites = useMemo(() => {
    if (!hideTests) return allInvites;
    const testIds = new Set(allSchools.filter(isTestSchool).map((x) => x.id));
    return allInvites.filter((i) => !i.school_id || !testIds.has(i.school_id));
  }, [allInvites, allSchools, hideTests]);

  const stats = useMemo(() => {
    const now = Date.now();
    const active = schools.filter((s) => s.active);
    const withAdmin = new Set(
      adminRoles.map((r) => r.school_id).filter(Boolean) as string[],
    );
    const withoutAdmin = active.filter((s) => !withAdmin.has(s.id));
    const expiringInvites = pendingInvites.filter(
      (i) => new Date(i.expires_at).getTime() - now < 2 * DAY_MS,
    );
    const pastDue = active.filter((s) => s.billing_status === "past_due");
    const endingSoon = active.filter((s) => {
      if (!s.subscription_ends_at || s.billing_status === "cancelled") return false;
      const left = new Date(s.subscription_ends_at).getTime() - now;
      return left >= 0 && left < 30 * DAY_MS;
    });
    const recent = [...schools]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 6);

    const dateFr = (d: string | null) => formatDateSafe(d, "d MMM", { locale: fr });
    const groups: AttentionGroup[] = [
      {
        key: "due",
        tone: "danger",
        title: "Abonnements impayés",
        to: "/admin/abonnements",
        action: "Voir les abonnements",
        items: pastDue.map((x) => ({ id: x.id, label: x.name, to: "/admin/abonnements" })),
      },
      {
        key: "admin",
        tone: "warning",
        title: "Écoles sans administrateur",
        hint: "Ouvrez l’école pour inviter son administrateur.",
        items: withoutAdmin.map((x) => ({ id: x.id, label: x.name, to: `/admin/ecoles/${x.id}` })),
      },
      {
        key: "end",
        tone: "warning",
        title: "Abonnements qui se terminent sous 30 jours",
        to: "/admin/abonnements",
        action: "Voir les abonnements",
        items: endingSoon.map((x) => ({ id: x.id, label: `${x.name} · ${dateFr(x.subscription_ends_at)}`, to: "/admin/abonnements" })),
      },
      {
        key: "inv",
        tone: "warning",
        title: "Invitations qui expirent sous 48 h",
        to: "/admin/invitations",
        action: "Renvoyer",
        items: expiringInvites.map((i) => ({ id: i.id, label: fullName(i.first_name, i.last_name), to: "/admin/invitations" })),
      },
    ].filter((g) => g.items.length > 0) as AttentionGroup[];
    const attentionCount = groups.reduce((n, g) => n + g.items.length, 0);
    const adminSchools = withAdmin;

    return {
      total: schools.length,
      active: active.length,
      inactive: schools.length - active.length,
      adminCount: adminRoles.length,
      withoutAdmin: withoutAdmin.length,
      pending: pendingInvites.length,
      expiring: expiringInvites.length,
      paying: schools.filter((s) => s.billing_status === "active").length,
      trial: schools.filter((s) => (s.billing_status ?? "trial") === "trial").length,
      pastDue: pastDue.length,
      recent,
      groups,
      attentionCount,
      adminSchools,
    };
  }, [schools, adminRoles, pendingInvites]);

  const firstName = profile?.first_name?.trim();
  const today = format(new Date(), "EEEE d MMMM yyyy", { locale: fr });

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Tableau de bord"
        stats={[
          {
            label: "Écoles",
            value: String(stats.total),
            hint: `${stats.active} active${stats.active > 1 ? "s" : ""} · ${stats.inactive} inactive${stats.inactive > 1 ? "s" : ""}`,
            to: "/admin/ecoles",
          },
          {
            label: "Admins d’école",
            value: String(stats.adminCount),
            hint:
              stats.withoutAdmin > 0
                ? `${stats.withoutAdmin} école${stats.withoutAdmin > 1 ? "s" : ""} sans admin`
                : "Chaque école en a un",
            to: "/admin/utilisateurs",
          },
          {
            label: "Invitations",
            value: String(stats.pending),
            hint: stats.expiring > 0 ? `${stats.expiring} expire${stats.expiring > 1 ? "nt" : ""} sous 48 h` : "en attente",
            to: "/admin/invitations",
          },
          {
            label: "Abonnements actifs",
            value: String(stats.paying),
            hint: `${stats.trial} en essai · ${stats.pastDue} impayé${stats.pastDue > 1 ? "s" : ""}`,
            to: "/admin/abonnements",
          },
        ]}
        subtitle={
          <>
            {getTimeGreeting()}
            {firstName ? `, ${firstName}` : ""} · {today}
          </>
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              
              onClick={() => void qc.invalidateQueries()}
              disabled={refreshing}
              aria-label="Actualiser les données"
            >
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
              Actualiser
            </Button>
            <Button
              size="sm"
              
              onClick={() => navigate("/admin/ecoles")}
            >
              <Plus className="h-4 w-4" />
              Nouvelle école
            </Button>
          </>
        }
      />

      {testCount > 0 ? (
        <label className="-mt-2 flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={hideTests} onChange={(e) => setHideTests(e.target.checked)} className="h-4 w-4 accent-[var(--brand-700,#0f766e)]" />
          Masquer les écoles de test ({testCount})
        </label>
      ) : null}

      <AdminSection title="À traiter" icon={ClipboardList} count={loadingSchools ? undefined : stats.attentionCount}>
        {loadingSchools ? (
          <AdminLoading />
        ) : stats.groups.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-4 text-sm text-slate-600">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden />
            Rien à traiter pour le moment.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[var(--border)]">
            {stats.groups.map((g) => (
              <div key={g.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
                <div className="flex shrink-0 items-start gap-2 sm:w-64">
                  <AlertTriangle className={cn("mt-0.5 h-4 w-4 shrink-0", g.tone === "danger" ? "text-red-600" : "text-amber-600")} aria-hidden />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      {g.title} <span className={cn("ml-1 rounded px-1.5 py-0.5 text-xs", g.tone === "danger" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900")}>{g.items.length}</span>
                    </p>
                    {g.hint ? <p className="mt-0.5 text-xs text-slate-500">{g.hint}</p> : null}
                  </div>
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                  {g.items.map((it) => (
                    <Link
                      key={it.id}
                      to={it.to}
                      className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-slate-200 bg-white px-2.5 py-1 text-sm text-slate-800 transition hover:border-brand-500 hover:text-brand-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100"
                    >
                      <span className="truncate">{it.label}</span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </Link>
                  ))}
                </div>
                {g.to && g.action ? (
                  <Link to={g.to} className="shrink-0 self-start text-sm font-semibold text-brand-700 hover:underline">
                    {g.action}
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </AdminSection>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AdminSection title="Écoles récentes" icon={Building2} linkTo="/admin/ecoles">
            {loadingSchools ? (
              <AdminLoading />
            ) : stats.recent.length === 0 ? (
              <AdminEmpty message="Aucune école pour le moment." />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
                {stats.recent.map((x) => {
                  const bill = BILLING[x.billing_status ?? "trial"] ?? BILLING.trial;
                  const hasAdmin = stats.adminSchools.has(x.id);
                  return (
                    <li key={x.id}>
                      <Link to={`/admin/ecoles/${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{x.name}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {[schoolTypeLabel(x.school_type), x.city, `créée ${relativeFr(x.created_at)}`].filter((v) => v && v !== "—").join(" · ")}
                          </span>
                        </span>
                        <span className={cn("hidden shrink-0 rounded px-2 py-0.5 text-xs font-semibold sm:inline", hasAdmin ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" : "bg-amber-100 text-amber-900")}>
                          {hasAdmin ? "Admin ✓" : "Sans admin"}
                        </span>
                        <span className={cn("shrink-0 rounded px-2 py-0.5 text-xs font-semibold", bill.cls)}>{bill.label}</span>
                        {!x.active ? <AdminStatusDot tone="danger" label="Inactive" /> : null}
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </AdminSection>
        </div>

        <div className="space-y-6">
          <AdminSection title="Invitations en attente" icon={Mail} count={loadingInvites ? undefined : stats.pending} linkTo="/admin/invitations">
            {loadingInvites ? (
              <AdminLoading />
            ) : pendingInvites.length === 0 ? (
              <p className="px-4 py-3 text-sm text-slate-500">Aucune invitation en cours.</p>
            ) : (
              <AdminList>
                {pendingInvites.slice(0, 5).map((inv) => (
                  <AdminListRow
                    key={inv.id}
                    to="/admin/invitations"
                    primary={fullName(inv.first_name, inv.last_name)}
                    secondary={inv.role === "super_admin" ? "Super admin" : (inv.ecoles?.name ?? "École")}
                    aside={<span className="text-xs text-slate-500">expire {relativeFr(inv.expires_at)}</span>}
                  />
                ))}
              </AdminList>
            )}
          </AdminSection>

          <AdminSection title="Raccourcis" icon={Zap}>
            <div className="grid grid-cols-2 gap-2 p-3">
              {SHORTCUTS.map(([to, label, Icon]) => (
                <Link
                  key={to}
                  to={to}
                  className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:border-brand-500 hover:text-brand-800 dark:border-[var(--border)] dark:text-slate-200"
                >
                  <Icon className="h-4 w-4 shrink-0 text-brand-700" />
                  <span className="truncate">{label}</span>
                </Link>
              ))}
            </div>
          </AdminSection>
        </div>
      </div>
    </div>
  );
}
