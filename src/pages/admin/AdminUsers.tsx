import { SectionTabs } from "@/components/admin/SectionTabs";
import { copyWithFeedback } from "@/lib/clipboard";
import { useMemo, useState } from "react";
import type { AdminUserRow } from "@/lib/scaleApi";
import { useNavigate, useSearchParams } from "react-router-dom";
import { usePersonPanel } from "@/components/admin/PersonPanel";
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
  const [urlParams] = useSearchParams();
  const panel = usePersonPanel();
  const [search, setSearch] = useState(() => urlParams.get("q") ?? "");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>(() => (urlParams.get("role") as RoleFilter | null) ?? "school_admin");
  const [schoolFilter, setSchoolFilter] = useState("");
  const [classFilter, setClassFilter] = useState<ClassFilter>("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ id: string; name: string; action: UserAction; schoolId?: string; schoolName?: string } | null>(null);
  const [lockedView, setLockedView] = useState(false);
  const myId = auth.user?.id;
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

  // Locked accounts across every role (locking also switches their roles off, so the role tabs miss them).
  const { data: locked = [], isLoading: lockedLoading } = useQuery({
    queryKey: ["admin-users", "locked"],
    queryFn: async () => {
      const { data: profs, error } = await supabase
        .from("profils")
        .select("*")
        .eq("active", false)
        .order("last_name")
        .limit(500);
      if (error) throw error;
      const ids = (profs ?? []).map((p) => p.id as string);
      const { data: roles } = ids.length
        ? await supabase.from("roles_utilisateurs").select("id, user_id, role, school_id, active, ecoles(name)").in("user_id", ids)
        : { data: [] };
      return (profs ?? []).map((p) => {
        const mine = ((roles ?? []) as unknown as { id: string; user_id: string; role: string; school_id: string | null; active: boolean; ecoles: { name: string } | null }[]).filter((r) => r.user_id === p.id);
        return {
          ...p,
          roles: mine.map(({ ecoles: _e, ...r }) => r),
          schoolNames: [...new Set(mine.map((r) => r.ecoles?.name).filter(Boolean) as string[])],
          schoolIds: [...new Set(mine.map((r) => r.school_id).filter(Boolean) as string[])],
          classId: null,
          className: null,
          classSchoolId: null,
          lockedRoles: [...new Set(mine.map((r) => r.role))],
        } as AdminUserRow & { lockedRoles: string[] };
      });
    },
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

  const lockedShown = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return locked;
    return locked.filter((u) => `${u.first_name} ${u.last_name} ${u.email ?? ""} ${u.schoolNames.join(" ")}`.toLowerCase().includes(q));
  }, [locked, debouncedSearch]);
  const pageRows = useMemo(() => (pages?.pages ?? []).flatMap((p) => p.rows), [pages]);
  const filtered = lockedView ? lockedShown : pageRows;
  const total = lockedView ? lockedShown.length : (pages?.pages[0]?.total ?? 0);
  const schools = facets?.schools ?? [];
  const classes = facets?.classes ?? [];
  const showSchoolFilter = ROLES_WITH_SCHOOL_FILTER.includes(roleFilter);
  const showClassFilter = roleFilter === "student";

  const setRole = (role: RoleFilter) => {
    setLockedView(false);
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
          description: <span className="select-all font-mono text-base font-semibold tracking-wide">{res.tempPassword}</span>,
          action: {
            label: "Copier",
            onClick: () => void copyWithFeedback(res.tempPassword!, "Mot de passe copié"),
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
      <PageBanner eyebrow="Personnes"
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
      <SectionTabs group="personnes" />

      <div className="mb-3 flex flex-wrap gap-1 rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
        {ROLE_FILTER_ORDER.map((role) => (
          <button
            key={role}
            type="button"
            onClick={() => setRole(role)}
            className={cn(
              "rounded px-3 py-1.5 text-sm font-medium transition",
              !lockedView && roleFilter === role ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300",
            )}
          >
            {roleFilterLabel(role)}
            <span className={cn("ml-1.5 text-xs", !lockedView && roleFilter === role ? "text-white/80" : "text-slate-400")}>{roleCount(role)}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setLockedView(true);
            setMenuFor(null);
          }}
          className={cn(
            "ml-auto flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium transition",
            lockedView ? "bg-rose-700 text-white" : "text-rose-700 hover:bg-rose-50 dark:text-rose-300",
          )}
        >
          <Lock className="h-3.5 w-3.5" />
          Comptes verrouillés
          <span className={cn("text-xs", lockedView ? "text-white/80" : "text-rose-400")}>{lockedLoading ? "…" : locked.length}</span>
        </button>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        {showSchoolFilter && !lockedView ? (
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
        {showClassFilter && !lockedView ? (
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

      {(lockedView ? lockedLoading : isLoading) ? (
        <p className="text-slate-500">Chargement…</p>
      ) : filtered.length === 0 ? (
        <EmptyState
          message={
            lockedView
              ? "Aucun compte verrouillé."
              : selectedClassLabel
              ? `Aucun élève dans « ${selectedClassLabel} »${selectedSchoolName ? ` (${selectedSchoolName})` : ""}.`
              : selectedSchoolName
                ? `Aucun ${roleFilterLabel(roleFilter).toLowerCase()} pour « ${selectedSchoolName} ».`
                : `Aucun utilisateur « ${roleFilterLabel(roleFilter)} » trouvé.`
          }
        />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-500">
            {lockedView ? (
              <>
                {total} compte{total > 1 ? "s" : ""} verrouillé{total > 1 ? "s" : ""} — ces personnes ne peuvent plus se connecter.
              </>
            ) : (
              <>
                {total} utilisateur{total > 1 ? "s" : ""} — {roleFilterLabel(roleFilter)}
                {selectedSchoolName ? ` · ${selectedSchoolName}` : ""}
                {selectedClassLabel ? ` · ${selectedClassLabel}` : ""}
              </>
            )}
          </p>
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {filtered.map((u) => {
            const activeRoles = u.roles.filter((r) => r.active);
            const schoolAdminRole = activeRoles.find((r) => r.role === "school_admin" && r.school_id);
            const rowBusy = busy?.userId === u.id;
            const name = fullName(u.first_name, u.last_name);
            const initials = `${u.first_name?.[0] ?? ""}${u.last_name?.[0] ?? ""}`.toUpperCase() || "?";
            const otherRoles = lockedView ? [] : activeRoles.filter((r) => r.role !== roleFilter);
            const isMe = u.id === myId;
            const lockedRoles = (u as { lockedRoles?: string[] }).lockedRoles ?? [];
            const where = [u.schoolNames.join(", "), roleFilter === "student" ? (u.className ?? "Sans classe") : ""].filter(Boolean).join(" · ");
            return (
              <li key={u.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", !u.active && "bg-rose-50/40 dark:bg-rose-950/20")}>
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-xs font-bold", u.active ? "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100" : "bg-slate-200 text-slate-500")}>
                  {initials}
                </span>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => panel.open(u.id)} className="truncate text-left text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50">{name}</button>
                    {!u.active ? <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">Verrouillé</span> : null}
                    {u.must_change_password ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">MDP à changer</span> : null}
                    {isMe ? <span className="rounded bg-brand-700 px-1.5 py-0.5 text-[11px] font-semibold text-white">Vous</span> : null}
                    {lockedRoles.map((r) => (
                      <span key={r} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                        {ROLE_LABELS[r as AppRole] ?? r}
                      </span>
                    ))}
                    {activeRoles.length === 0 && !lockedView ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">Aucun rôle actif</span> : null}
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
                    <Button type="button" variant="outline" size="sm" disabled={rowBusy} onClick={() => setConfirmAction({ id: u.id, name, action: "support", schoolId: schoolAdminRole.school_id!, schoolName: u.schoolNames[0] })} title="Ouvrir l’école comme cet administrateur">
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
                        {isMe ? (
                          <p className="px-3 py-2 text-xs text-slate-500">
                            C’est votre compte : changez votre mot de passe depuis Profil. Il ne peut pas être verrouillé.
                          </p>
                        ) : (
                          <>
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
                                setConfirmAction({ id: u.id, name, action: "force_password_change" });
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
                                hint="Rend l’accès et réactive ses rôles"
                                onClick={() => {
                                  setMenuFor(null);
                                  setConfirmAction({ id: u.id, name, action: "unlock" });
                                }}
                              />
                            )}
                          </>
                        )}
                      </div>
                    </>
                  ) : null}
                </span>
              </li>
            );
          })}
          </ul>
          {hasNextPage && !lockedView ? (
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
        <Modal open title={CONFIRM[confirmAction.action].title(confirmAction.name)} onClose={() => setConfirmAction(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {CONFIRM[confirmAction.action].text(confirmAction.schoolName ?? "son école")}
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
                if (a.action === "support") enterSupport(a.schoolId!);
                else void runAction(a.id, a.action);
              }}
            >
              {CONFIRM[confirmAction.action].button}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

type UserAction = "lock" | "unlock" | "reset_password" | "force_password_change" | "support";

const CONFIRM: Record<UserAction, { title: (name: string) => string; text: (school: string) => string; button: string }> = {
  lock: {
    title: (n) => `Verrouiller le compte de ${n} ?`,
    text: () => "Cette personne ne pourra plus se connecter et ses rôles seront désactivés, jusqu’à ce que vous déverrouilliez son compte.",
    button: "Verrouiller",
  },
  unlock: {
    title: (n) => `Déverrouiller le compte de ${n} ?`,
    text: () => "Cette personne pourra de nouveau se connecter, avec ses rôles d’avant.",
    button: "Déverrouiller",
  },
  reset_password: {
    title: (n) => `Réinitialiser le mot de passe de ${n} ?`,
    text: () => "Son mot de passe actuel ne marchera plus. Un mot de passe temporaire s’affichera pour que vous le lui transmettiez ; elle devra le changer à la connexion.",
    button: "Réinitialiser",
  },
  force_password_change: {
    title: (n) => `Forcer ${n} à changer de mot de passe ?`,
    text: () => "Son mot de passe actuel marche encore, mais à sa prochaine connexion on lui demandera d’en choisir un nouveau.",
    button: "Forcer le changement",
  },
  support: {
    title: (n) => `Ouvrir le mode support pour ${n} ?`,
    text: (school) => `Vous verrez ${school} comme son administration. Ce que vous y modifiez est réel, pour toute l’école.`,
    button: "Ouvrir",
  },
};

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
