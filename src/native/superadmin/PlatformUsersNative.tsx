import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleHelp, Headphones, KeyRound, ListFilter, Lock, LockOpen, RotateCcw, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { copyToClipboard } from "@/lib/clipboard";
import { fetchAdminUsersFacets, fetchAdminUsersPage, type AdminUserRow } from "@/lib/scaleApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useTabTour, coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection, eduConfirm } from "@/native/common/EduFormSheet";
import { FilterCard } from "@/native/ecole/kit";
import { Loading } from "@/native/ecole/ui";
import { BannerStat, HOME_CARD, INK, MUTED, Notices, PButton, PChip, PEmpty, PlatformBanner, SearchField, errText, invoke, nameOf } from "./kit";
import { roleLabel } from "./data";
import { useOpenSupport } from "./support";

/** Android super admin « Utilisateurs » = iOS PlatformUsersView (web AdminUsers, 50 at a time). */
const STEPS: CoachMarkStep[] = [
  { id: "au.filters", icon: <ListFilter />, title: "Filtrer", message: "Par rôle, puis par école et par classe. Ou cherchez un nom ou un e-mail." },
  { id: "au.list", icon: <Users />, title: "Les comptes", message: "Chaque compte avec ses rôles et ses écoles : verrouillez-le, ou réinitialisez son mot de passe." },
  { id: "au.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const ROLE_ORDER = ["super_admin", "school_admin", "teacher", "student", "parent", "none"];
const WITH_SCHOOL = ["school_admin", "teacher", "student"];
const PLURAL: Record<string, string> = { super_admin: "Super admins", school_admin: "Administrateurs d’école", teacher: "Enseignants", student: "Élèves", parent: "Parents" };
type Action = "lock" | "unlock" | "force_password_change" | "reset_password";
const ACTION: Record<Action, { title: string; message: string; confirm: string }> = {
  lock: { title: "Verrouiller ce compte ?", message: "La personne ne pourra plus se connecter tant que le compte est verrouillé.", confirm: "Verrouiller" },
  unlock: { title: "Déverrouiller ce compte ?", message: "La personne pourra de nouveau se connecter.", confirm: "Déverrouiller" },
  force_password_change: { title: "Forcer le changement de mot de passe ?", message: "La personne devra choisir un nouveau mot de passe à sa prochaine connexion.", confirm: "Forcer le changement" },
  reset_password: { title: "Réinitialiser le mot de passe ?", message: "Un mot de passe temporaire est créé : transmettez-le à la personne, qui devra le changer.", confirm: "Réinitialiser" },
};

export default function PlatformUsersNative() {
  const qc = useQueryClient();
  const openSupport = useOpenSupport();
  const [role, setRole] = useState("school_admin");
  const [schoolId, setSchoolId] = useState("");
  const [classId, setClassId] = useState("");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search, 300);
  const [busy, setBusy] = useState<{ id: string; action: Action } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [temp, setTemp] = useState<{ name: string; password: string } | null>(null);

  const facets = useQuery({
    queryKey: ["admin-users", "facets", role, schoolId],
    queryFn: () => fetchAdminUsersFacets(role, schoolId || undefined),
    placeholderData: keepPreviousData,
  });
  const pages = useInfiniteQuery({
    queryKey: ["admin-users", "page", role, schoolId, role === "student" ? classId : "", debounced.trim()],
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchAdminUsersPage({ role, schoolId: schoolId || undefined, classId: role === "student" ? classId : "", search: debounced.trim(), limit: 50, offset: pageParam }),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.rows.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const rows = useMemo(() => (pages.data?.pages ?? []).flatMap((p) => p.rows), [pages.data]);
  const total = pages.data?.pages[0]?.total ?? 0;
  const tour = useTabTour("admin-utilisateurs", STEPS);
  const ready = !pages.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);

  const f = facets.data;
  const showSchool = WITH_SCHOOL.includes(role);
  const schoolName = f?.schools?.find((s) => s.id === schoolId)?.name ?? null;
  const className = classId === "__none__" ? "Sans classe" : (f?.classes?.find((c) => c.id === classId)?.name ?? null);
  const emptyText = className
    ? `Aucun élève dans « ${className} »${schoolName ? ` (${schoolName})` : ""}.`
    : schoolName
      ? `Aucun ${roleLabel(role).toLowerCase()} pour « ${schoolName} ».`
      : `Aucun utilisateur « ${roleLabel(role)} » trouvé.`;

  const run = async (u: AdminUserRow, action: Action) => {
    setMenuFor(null);
    const a = ACTION[action];
    const ok = await eduConfirm({ title: a.title, message: `${nameOf(u) || u.email || ""}\n\n${a.message}`, confirm: a.confirm, destructive: action === "lock" });
    if (!ok) return;
    setBusy({ id: u.id, action });
    try {
      const res = await invoke<{ error?: string; tempPassword?: string }>("support-user-action", { action, userId: u.id });
      if (action === "reset_password") {
        if (res.tempPassword) setTemp({ name: nameOf(u), password: res.tempPassword });
        setNotice("Mot de passe temporaire généré.");
      } else setNotice(action === "lock" ? "Compte verrouillé." : action === "unlock" ? "Compte déverrouillé." : "Changement de mot de passe requis au prochain accès.");
      setError(null);
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (e) {
      setError(errText(e, "Action impossible"));
    } finally {
      setBusy(null);
    }
  };

  if (!ready) return <Loading />;
  const filterRows = [
    { label: "Rôle", value: role, onChange: (r: string) => { setRole(r); setClassId(""); if (!WITH_SCHOOL.includes(r)) setSchoolId(""); }, options: ROLE_ORDER.map((r) => ({ value: r, label: `${roleLabel(r)} (${f?.roleCounts?.[r] ?? 0})` })) },
    ...(showSchool ? [{ label: "École", value: schoolId, onChange: (v: string) => { setSchoolId(v); setClassId(""); }, options: [{ value: "", label: "Toutes les écoles" }, ...(f?.schools ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.count})` }))] }] : []),
    ...(role === "student"
      ? [{ label: "Classe", value: classId, onChange: setClassId, options: [{ value: "", label: "Toutes les classes" }, ...((f?.noClass ?? 0) > 0 ? [{ value: "__none__", label: `Sans classe (${f?.noClass})` }] : []), ...(f?.classes ?? []).map((c) => ({ value: c.id, label: `${c.name} (${c.count})` }))] }]
      : []),
  ];
  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title="Utilisateurs" subtitle="Gérer les comptes et rôles de la plateforme." onHelp={tour.start} helpId="au.help">
        <div className="flex">
          <BannerStat label={PLURAL[role] ?? "Sans rôle actif"} value={total} hint={[schoolName, className].filter(Boolean).join(" · ") || null} />
        </div>
      </PlatformBanner>
      <div className="space-y-2" {...coachTarget("au.filters")}>
        <SearchField placeholder="Rechercher par nom ou e-mail…" value={search} onChange={setSearch} />
        <FilterCard rows={filterRows} />
      </div>
      <Notices notice={notice} error={error ?? (pages.error ? "Impossible de charger les utilisateurs." : null)} />
      <div className="space-y-2.5" {...coachTarget("au.list")}>
        {rows.length === 0 ? (
          <PEmpty text={emptyText} />
        ) : (
          <>
            {rows.map((u) => {
              const roles = u.roles.filter((r) => r.active);
              const rowBusy = busy?.id === u.id;
              const adminRole = roles.find((r) => r.role === "school_admin" && r.school_id);
              const locked = u.active === false;
              return (
                <article key={u.id} className={cn(HOME_CARD, "space-y-2.5 p-3.5")}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-[17px] font-semibold", INK)}>{nameOf(u) || "Sans nom"}</p>
                      {u.email ? <p className={cn("break-all text-[12px]", MUTED)}>{u.email}</p> : null}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      {locked ? <PChip tone="rose">Verrouillé</PChip> : <PChip tone="emerald">Actif</PChip>}
                      {u.must_change_password ? <PChip tone="amber">MDP à changer</PChip> : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {roles.length === 0 ? <PChip tone="slate">Aucun rôle actif</PChip> : null}
                    {roles.map((r) => (
                      <PChip key={r.id} tone="sky">{roleLabel(r.role)}</PChip>
                    ))}
                  </div>
                  {u.schoolNames.length ? <p className={cn("text-[12px]", MUTED)}>{`École${u.schoolNames.length > 1 ? "s" : ""} : ${u.schoolNames.join(", ")}`}</p> : null}
                  {role === "student" ? <p className={cn("text-[12px]", MUTED)}>{`Classe : ${u.className ?? "Sans classe"}`}</p> : null}
                  {adminRole?.school_id ? (
                    <PButton outline icon={<Headphones />} onClick={() => void openSupport(adminRole.school_id!)}>
                      Mode support
                    </PButton>
                  ) : null}
                  <div className="flex gap-2">
                    {locked ? (
                      <PButton outline icon={<LockOpen />} busy={rowBusy && busy?.action === "unlock"} onClick={() => void run(u, "unlock")}>
                        Déverrouiller
                      </PButton>
                    ) : (
                      <PButton outline danger icon={<Lock />} busy={rowBusy && busy?.action === "lock"} onClick={() => void run(u, "lock")}>
                        Verrouiller
                      </PButton>
                    )}
                    <div className="relative flex-1">
                      <PButton icon={<KeyRound />} busy={rowBusy && busy?.action !== "lock" && busy?.action !== "unlock"} disabled={rowBusy} onClick={() => setMenuFor(menuFor === u.id ? null : u.id)}>
                        Mot de passe
                      </PButton>
                      {menuFor === u.id ? (
                        <div className="absolute bottom-12 right-0 z-30 w-72 overflow-hidden rounded-[12px] border border-[#e2e8f0] bg-white shadow-xl dark:border-[var(--border)] dark:bg-[var(--surface)]">
                          <button type="button" onClick={() => void run(u, "force_password_change")} className={cn("flex min-h-[44px] w-full items-center justify-between px-4 text-left text-[15px]", INK)}>
                            Forcer le changement de mot de passe <KeyRound className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => void run(u, "reset_password")} className={cn("flex min-h-[44px] w-full items-center justify-between border-t border-[#e2e8f0] px-4 text-left text-[15px] dark:border-[var(--border)]", INK)}>
                            Réinitialiser le mot de passe <RotateCcw className="h-4 w-4" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
            {rows.length < total ? (
              <PButton outline busy={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>
                {pages.isFetchingNextPage ? "Chargement…" : `Afficher plus (${total - rows.length} restants)`}
              </PButton>
            ) : null}
          </>
        )}
      </div>
      <EduFormSheet
        open={!!temp}
        title="Mot de passe temporaire"
        subtitle={temp?.name}
        primary="Copier"
        onPrimary={async () => {
          await copyToClipboard(temp?.password ?? "");
          setTemp(null);
          setNotice("Mot de passe temporaire copié.");
        }}
        onClose={() => setTemp(null)}
      >
        <EduSheetSection title="À transmettre à la personne" footer="La personne devra le changer à sa prochaine connexion.">
          <p className={cn("select-text font-mono text-[20px] font-semibold", INK)}>{temp?.password}</p>
        </EduSheetSection>
      </EduFormSheet>
      {tour.overlay}
    </div>
  );
}
