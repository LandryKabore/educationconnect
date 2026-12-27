import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageBanner } from "@/components/PageBanner";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Headphones, KeyRound, Loader2, Lock, MoreHorizontal, RefreshCw, RotateCcw, Unlock } from "lucide-react";
import { Modal } from "@/components/Modal";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_LABELS, type AppRole } from "@/lib/types";
import { cn, fromAuthEmail, fullName } from "@/lib/utils";
import {
  fetchAdminUsersFacets,
  fetchAdminUsersPage,
} from "@/lib/scaleApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  Button,
  EmptyState,
  Input,
  Select,
} from "@/components/ui";

const PAGE = 50;

type RoleFilter = AppRole | "none";
type ClassFilter = "" | "__none__" | string;

const ROLE_FILTER_ORDER: RoleFilter[] = [
  "super_admin",
  "school_admin",
  "teacher",
  "student",
  "parent",
  "none",
];

const ROLES_WITH_SCHOOL_FILTER: RoleFilter[] = [
  "school_admin",
  "teacher",
  "student",
];

function roleFilterLabel(filter: RoleFilter) {
  if (filter === "none") return "Sans rôle actif";
  return ROLE_LABELS[filter];
}

async function invokeUserAction(action: string, userId: string) {
  const { data, error } = await supabase.functions.invoke("support-user-action", {
    body: { action, userId },
  });
  if (error) throw error;
  const res = data as { success?: boolean; error?: string; tempPassword?: string };
  if (res.error) throw new Error(res.error);
  return res;
}

export default function AdminUsers() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const auth = useAuth();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("school_admin");
  const [schoolFilter, setSchoolFilter] = useState("");
  const [classFilter, setClassFilter] = useState<ClassFilter>("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ id: string; name: string; action: "lock" | "reset_password" } | null>(null);
  const [busy, setBusy] = useState<{ userId: string; action: string } | null>(
    null,
  );

  // The user list is searched and paged by the database (50 at a time); the role / school /
  // class counts come from one small facets query.  The old page downloaded every profile,
  // role and enrollment in the platform, which is cut at 1,000 rows by the API.
  const debouncedSearch = useDebouncedValue(search, 300);

  const { data: facets } = useQuery({
    queryKey: ["admin-users", "facets", roleFilter, schoolFilter],
    queryFn: () => fetchAdminUsersFacets(roleFilter, schoolFilter || undefined),
    placeholderData: keepPreviousData,
  });

  const {
    data: pages,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["admin-users", "page", roleFilter, schoolFilter, classFilter, debouncedSearch],
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      fetchAdminUsersPage({
        role: roleFilter,
        schoolId: schoolFilter || undefined,
        classId: roleFilter === "student" ? classFilter : "",
        search: debouncedSearch,
        limit: PAGE,
        offset: pageParam,
      }),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.rows.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });

  const filtered = useMemo(
    () => (pages?.pages ?? []).flatMap((p) => p.rows),
    [pages],
  );
  const total = pages?.pages[0]?.total ?? 0;
  const schools = facets?.schools ?? [];
  const classes = facets?.classes ?? [];
  const showSchoolFilter = ROLES_WITH_SCHOOL_FILTER.includes(roleFilter);
  const showClassFilter = roleFilter === "student";

  const setRole = (role: RoleFilter) => {
    setRoleFilter(role);
    setClassFilter("");
    if (!ROLES_WITH_SCHOOL_FILTER.includes(role)) setSchoolFilter("");
  };

  const setSchool = (schoolId: string) => {
    setSchoolFilter(schoolId);
    setClassFilter("");
  };

  const roleCount = (r: RoleFilter) => facets?.roleCounts?.[r] ?? 0;
  const schoolOptions = showSchoolFilter ? schools : [];
  const classOptions = {
    listed: showClassFilter ? classes : [],
    noneCount: showClassFilter ? (facets?.noClass ?? 0) : 0,
  };

  const selectedSchoolName = schoolFilter
    ? schools.find((s) => s.id === schoolFilter)?.name
    : null;

  const selectedClassLabel =
    classFilter === "__none__"
      ? "Sans classe"
      : classFilter
        ? classes.find((c) => c.id === classFilter)?.name
        : null;

  const runAction = async (userId: string, action: string) => {
    setBusy({ userId, action });
    const loadingToast = toast.loading(
      action === "lock"
        ? "Verrouillage…"
        : action === "unlock"
          ? "Déverrouillage…"
          : action === "reset_password"
            ? "Réinitialisation…"
            : "Traitement…",
    );
    try {
      const res = await invokeUserAction(action, userId);
      toast.dismiss(loadingToast);
      if (action === "reset_password" && res.tempPassword) {
        toast.success("Mot de passe temporaire généré", {
          description: res.tempPassword,
          action: {
            label: "Copier",
            onClick: () => void navigator.clipboard.writeText(res.tempPassword!),
          },
          duration: 30_000,
        });
      } else if (action === "lock") {
        toast.success("Compte verrouillé");
      } else if (action === "unlock") {
        toast.success("Compte déverrouillé");
      } else if (action === "force_password_change") {
        toast.success("Changement de mot de passe requis au prochain accès");
      }
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (err) {
      toast.dismiss(loadingToast);
      toast.error(err instanceof Error ? err.message : "Action impossible");
    } finally {
      setBusy(null);
    }
  };

  const enterSupport = (schoolId: string) => {
    if (auth.enterSupportMode) {
      auth.enterSupportMode(schoolId);
    } else {
      sessionStorage.setItem("ef_support_school", schoolId);
    }
    navigate("/ecole");
  };

  return (
    <div>
      <PageBanner
        title="Utilisateurs"
        subtitle="Gérer les comptes et rôles de la plateforme"
        stats={[
          { label: "Admins d’école", value: String(roleCount("school_admin")) },
          { label: "Enseignants", value: String(roleCount("teacher")) },
          { label: "Élèves", value: String(roleCount("student")) },
          { label: "Parents", value: String(roleCount("parent")) },
        ]}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void qc.invalidateQueries({ queryKey: ["admin-users"] })}
          >
            <RefreshCw className="h-4 w-4" />
            Actualiser
          </Button>
        }
      />

      <div className="mb-3 flex flex-wrap gap-1 rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
        {ROLE_FILTER_ORDER.map((role) => (
          <button
            key={role}
            type="button"
            onClick={() => setRole(role)}
            className={cn(
              "rounded px-3 py-1.5 text-sm font-medium transition",
              roleFilter === role ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300",
            )}
          >
            {roleFilterLabel(role)}
            <span className={cn("ml-1.5 text-xs", roleFilter === role ? "text-white/80" : "text-slate-400")}>{roleCount(role)}</span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        {showSchoolFilter ? (
          <div className="sm:w-64">
            <Select
              value={schoolFilter}
              onChange={(e) => setSchool(e.target.value)}
              aria-label="Filtrer par école"
            >
              <option value="">Toutes les écoles</option>
              {schoolOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.count})
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        {showClassFilter ? (
          <div className="sm:w-64">
            <Select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value as ClassFilter)}
              aria-label="Filtrer par classe"
            >
              <option value="">Toutes les classes</option>
              {classOptions.noneCount > 0 ? (
                <option value="__none__">
                  Sans classe ({classOptions.noneCount})
                </option>
              ) : null}
              {classOptions.listed.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.count})
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        <Input
          className="flex-1"
          placeholder="Rechercher par nom ou e-mail…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading ? (
        <p className="text-slate-500">Chargement…</p>
      ) : filtered.length === 0 ? (
        <EmptyState
          message={
            selectedClassLabel
              ? `Aucun élève dans « ${selectedClassLabel} »${selectedSchoolName ? ` (${selectedSchoolName})` : ""}.`
              : selectedSchoolName
                ? `Aucun ${roleFilterLabel(roleFilter).toLowerCase()} pour « ${selectedSchoolName} ».`
                : `Aucun utilisateur « ${roleFilterLabel(roleFilter)} » trouvé.`
          }
        />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-500">
            {total} utilisateur{total > 1 ? "s" : ""} — {roleFilterLabel(roleFilter)}
            {selectedSchoolName ? ` · ${selectedSchoolName}` : ""}
            {selectedClassLabel ? ` · ${selectedClassLabel}` : ""}
          </p>
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {filtered.map((u) => {
            const activeRoles = u.roles.filter((r) => r.active);
            const schoolAdminRole = activeRoles.find((r) => r.role === "school_admin" && r.school_id);
            const rowBusy = busy?.userId === u.id;
            const name = fullName(u.first_name, u.last_name);
            const initials = `${u.first_name?.[0] ?? ""}${u.last_name?.[0] ?? ""}`.toUpperCase() || "?";
            const otherRoles = activeRoles.filter((r) => r.role !== roleFilter);
            const where = [u.schoolNames.join(", "), roleFilter === "student" ? (u.className ?? "Sans classe") : ""].filter(Boolean).join(" · ");
            return (
              <li key={u.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", !u.active && "bg-rose-50/40 dark:bg-rose-950/20")}>
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-xs font-bold", u.active ? "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100" : "bg-slate-200 text-slate-500")}>
                  {initials}
                </span>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{name}</span>
                    {!u.active ? <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">Verrouillé</span> : null}
                    {u.must_change_password ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">MDP à changer</span> : null}
                    {activeRoles.length === 0 ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">Aucun rôle actif</span> : null}
                    {otherRoles.map((r) => (
                      <span key={r.id} className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800">
                        aussi {(ROLE_LABELS[r.role as AppRole] ?? r.role).toLowerCase()}
                      </span>
                    ))}
                  </span>
                  <span className="block truncate text-xs text-slate-500">{u.email ? fromAuthEmail(u.email) : "—"}</span>
                </span>
                <span className="hidden min-w-0 basis-48 truncate text-sm text-slate-600 md:block dark:text-slate-300">{where || "—"}</span>
                <span className="relative ml-auto flex shrink-0 items-center gap-1.5">
                  {schoolAdminRole?.school_id ? (
                    <Button type="button" variant="outline" size="sm" disabled={rowBusy} onClick={() => enterSupport(schoolAdminRole.school_id!)} title="Ouvrir l’école comme cet administrateur">
                      <Headphones className="h-4 w-4" />
                      Mode support
                    </Button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setMenuFor(menuFor === u.id ? null : u.id)}
                    disabled={rowBusy}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:border-brand-500 hover:text-brand-800 disabled:opacity-50 dark:border-[var(--border)]"
                    aria-label={`Actions pour ${name}`}
                    aria-expanded={menuFor === u.id}
                  >
                    {rowBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                  </button>
                  {menuFor === u.id ? (
                    <>
                      <button type="button" className="fixed inset-0 z-30 cursor-default" aria-label="Fermer" onClick={() => setMenuFor(null)} />
                      <div className="absolute right-0 top-10 z-40 w-64 overflow-hidden rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg dark:border-[var(--border)] dark:bg-[var(--surface)]">
                        <MenuItem
                          icon={KeyRound}
                          label="Réinitialiser le mot de passe"
                          hint="Donne un mot de passe temporaire"
                          onClick={() => {
                            setMenuFor(null);
                            setConfirmAction({ id: u.id, name, action: "reset_password" });
                          }}
                        />
                        <MenuItem
                          icon={RotateCcw}
                          label="Forcer le changement"
                          hint="Nouveau mot de passe à la prochaine connexion"
                          onClick={() => {
                            setMenuFor(null);
                            void runAction(u.id, "force_password_change");
                          }}
                        />
                        <div className="my-1 border-t border-slate-100 dark:border-[var(--border)]" />
                        {u.active ? (
                          <MenuItem
                            icon={Lock}
                            danger
                            label="Verrouiller le compte"
                            hint="Bloque la connexion"
                            onClick={() => {
                              setMenuFor(null);
                              setConfirmAction({ id: u.id, name, action: "lock" });
                            }}
                          />
                        ) : (
                          <MenuItem
                            icon={Unlock}
                            label="Déverrouiller le compte"
                            onClick={() => {
                              setMenuFor(null);
                              void runAction(u.id, "unlock");
                            }}
                          />
                        )}
                      </div>
                    </>
                  ) : null}
                </span>
              </li>
            );
          })}
          </ul>
          {hasNextPage ? (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
              >
                {isFetchingNextPage
                  ? "Chargement…"
                  : `Afficher plus (${total - filtered.length} restants)`}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      {confirmAction ? (
        <Modal
          open
          title={confirmAction.action === "lock" ? `Verrouiller le compte de ${confirmAction.name} ?` : `Réinitialiser le mot de passe de ${confirmAction.name} ?`}
          onClose={() => setConfirmAction(null)}
        >
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {confirmAction.action === "lock"
              ? "Cette personne ne pourra plus se connecter tant que vous n’aurez pas déverrouillé son compte."
              : "Son mot de passe actuel ne marchera plus. Un mot de passe temporaire s’affichera pour que vous le lui transmettiez ; elle devra le changer à la connexion."}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmAction(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              className={confirmAction.action === "lock" ? "bg-rose-700 hover:bg-rose-800" : undefined}
              onClick={() => {
                const a = confirmAction;
                setConfirmAction(null);
                void runAction(a.id, a.action);
              }}
            >
              {confirmAction.action === "lock" ? "Verrouiller" : "Réinitialiser"}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  hint,
  danger,
  onClick,
}: {
  icon: typeof Lock;
  label: string;
  hint?: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-900/40", danger ? "text-rose-700" : "text-slate-800 dark:text-slate-100")}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        <span className="block font-medium">{label}</span>
        {hint ? <span className="block text-xs text-slate-500">{hint}</span> : null}
      </span>
    </button>
  );
}
