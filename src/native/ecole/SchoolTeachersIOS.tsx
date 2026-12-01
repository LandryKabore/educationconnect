import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, ChevronDown, ChevronRight, CircleHelp, Ellipsis, Hourglass, KeyRound, Link2, Square, UserPlus, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { supabase } from "@/lib/supabase";
import { copyToClipboard } from "@/lib/clipboard";
import { fetchTeachersPage } from "@/lib/scaleApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { cn, fromAuthEmail, personName } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection, eduNotice } from "@/native/common/EduFormSheet";
import { BannerButton, FullViewLink, InputRow, SearchRow, gradeRank, useSchoolClasses, useSchoolSubjects } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SUBTLE, SchoolBanner, plural } from "./ui";

/** Android « Enseignants » = iOS SchoolTeachersView (comptes, identifiants, affectations par enseignant). */
const STEPS: CoachMarkStep[] = [
  { id: "en.new", icon: <UserPlus />, title: "Nouvel enseignant", message: "Créez le compte : l’identifiant et le mot de passe temporaire s’affichent, à donner à l’enseignant." },
  { id: "en.list", icon: <Users />, title: "Les comptes", message: "Pour chaque enseignant : son identifiant, son mot de passe temporaire tant qu’il ne l’a pas changé, et ses classes. « Affecter » ajoute des classes et matières ; « ⋯ » pour un nouveau mot de passe ou un lien." },
  { id: "en.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type Teacher = { id: string; first_name: string | null; last_name: string | null; phone: string | null; email: string | null };
type Assignment = { id: string; teacher_id: string; class_section_id: string; subject_id: string; classes: { name: string } | null; matieres: { name: string } | null };
type Cred = { user_id: string; username: string; temp_password_hint: string | null; used: boolean | null };
const PAGE = 50;

export default function SchoolTeachersIOS() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [assigning, setAssigning] = useState<Teacher | null>(null);
  const [removing, setRemoving] = useState<Assignment | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listQ = useInfiniteQuery({
    queryKey: ["enseignants", schoolId, "ios", q],
    enabled: !!schoolId,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchTeachersPage(schoolId!, { search: q, limit: PAGE, offset: pageParam }),
    getNextPageParam: (last, all) => {
      const n = all.reduce((k, p) => k + p.rows.length, 0);
      return n < last.total ? n : undefined;
    },
  });
  const rows = (listQ.data?.pages.flatMap((p) => p.rows) ?? []) as unknown as Teacher[];
  const total = listQ.data?.pages[0]?.total ?? 0;
  const ids = rows.map((r) => r.id);
  const credQ = useQuery({
    queryKey: ["identifiants-enseignants", "ios", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("identifiants_temporaires").select("user_id, username, temp_password_hint, used").in("user_id", ids);
      if (e) throw e;
      return Object.fromEntries(((data ?? []) as Cred[]).map((c) => [c.user_id, c]));
    },
  });
  const assignQ = useQuery({
    queryKey: ["affectations", schoolId, "ios-rows"],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("affectations_enseignement").select("id, teacher_id, class_section_id, subject_id, classes!inner(name, school_id), matieres(name)").eq("classes.school_id", schoolId!);
      if (e) throw e;
      return (data ?? []) as unknown as Assignment[];
    },
  });
  const ready = !listQ.isLoading;
  const tour = useTabTour("enseignants-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const reloadAssignments = () => {
    void qc.invalidateQueries({ queryKey: ["affectations"] });
    void qc.invalidateQueries({ queryKey: ["ecole-ios"] });
    void qc.invalidateQueries({ queryKey: ["school-setup"] });
  };
  const groups = (t: Teacher) => {
    const by = new Map<string, Assignment[]>();
    for (const a of (assignQ.data ?? []).filter((x) => x.teacher_id === t.id)) {
      const k = a.classes?.name ?? "Classe";
      by.set(k, [...(by.get(k) ?? []), a]);
    }
    return [...by.entries()]
      .map(([k, v]) => [k, v.sort((a, b) => (a.matieres?.name ?? "").localeCompare(b.matieres?.name ?? "", "fr"))] as const)
      .sort((a, b) => gradeRank(a[0], null) - gradeRank(b[0], null) || a[0].localeCompare(b[0], "fr", { numeric: true }));
  };
  const credentialAction = async (t: Teacher, reset: boolean) => {
    if (!schoolId) return;
    setMenu(null);
    setBusyId(t.id);
    try {
      const { data: ps } = await supabase.from("platform_settings").select("invite_site_url").limit(1).maybeSingle();
      const site = ((ps as { invite_site_url?: string | null } | null)?.invite_site_url || "https://edufaso.bf").replace(/\/+$/, "");
      const { data, error: e } = await supabase.functions.invoke("gerer-identifiant", { body: { action: reset ? "reset_password" : "recovery_link", userId: t.id, schoolId, redirectTo: `${site}/premiere-connexion` } });
      if (e) throw e;
      const res = data as { error?: string; tempPassword?: string; username?: string; recoveryLink?: string };
      if (res.error) throw new Error(res.error);
      if (reset && res.tempPassword) {
        void qc.invalidateQueries({ queryKey: ["identifiants-enseignants"] });
        await eduNotice("Nouveau mot de passe temporaire", `${res.username ?? ""}\n${res.tempPassword}`, `${res.username ?? ""}\n${res.tempPassword}`);
      } else if (res.recoveryLink) {
        await copyToClipboard(res.recoveryLink);
        await eduNotice("Lien de réinitialisation copié", "Envoyez-le à l’enseignant.", res.recoveryLink);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible");
    } finally {
      setBusyId(null);
    }
  };

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Enseignants" subtitle="Comptes, identifiants et affectations par enseignant." onHelp={tour.start} helpCoach="en.help">
        <BannerButton icon={<UserPlus />} onClick={() => setCreating(true)} coach="en.new">
          Nouvel enseignant
        </BannerButton>
      </SchoolBanner>
      <div className={cn(HOME_CARD, "p-3")}>
        <SearchRow value={search} onChange={setSearch} placeholder="Rechercher un enseignant…" />
      </div>
      {error ? <p className="text-[15px] text-[#d4372e]">{error}</p> : null}
      {listQ.error ? <p className="text-[15px] text-[#d4372e]">{(listQ.error as Error).message}</p> : null}
      <section className={cn(HOME_CARD, "overflow-visible")} {...coachTarget("en.list")}>
        <p className={cn("p-4 text-[15px] font-semibold", INK)}>{plural(total, "enseignant")}</p>
        {rows.length === 0 ? (
          <p className={cn("px-4 pb-4 text-[15px]", MUTED)}>{search ? "Aucun enseignant ne correspond à la recherche." : "Aucun enseignant pour le moment."}</p>
        ) : (
          <ul className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] dark:divide-[var(--border)] dark:border-[var(--border)]">
            {rows.map((t) => {
              const c = credQ.data?.[t.id];
              const username = c?.username ?? (fromAuthEmail(t.email) || "—");
              const pw = c && !c.used ? c.temp_password_hint : null;
              const gs = groups(t);
              const count = gs.reduce((n, g) => n + g[1].length, 0);
              const open = expanded.has(t.id);
              return (
                <li key={t.id} className="space-y-2 px-4 py-3">
                  <div className="flex items-start gap-2.5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className={cn("text-[15px] font-semibold", INK)}>{personName(t.first_name, t.last_name) || "Enseignant"}</p>
                      {t.phone ? <p className={cn("text-[12px]", MUTED)}>{t.phone}</p> : null}
                      <div className="flex flex-wrap gap-1.5">
                        <span className="select-text rounded-[4px] bg-[#f1f5f9] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#64748b] dark:bg-white/[0.08] dark:text-slate-300">{username}</span>
                        {pw ? <span className="select-text rounded-[4px] bg-[#fffbeb] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#b45309] dark:bg-amber-500/15 dark:text-amber-300">{pw}</span> : null}
                      </div>
                    </div>
                    <button type="button" onClick={() => setAssigning(t)} className={cn("min-h-9 rounded-[6px] border border-[#cbd5e1] px-3 text-[12px] font-semibold dark:border-[var(--border)]", INK)}>
                      Affecter
                    </button>
                    <div className="relative">
                      <button type="button" aria-label="Plus d’options" onClick={() => setMenu(menu === t.id ? null : t.id)} className="flex h-9 w-9 items-center justify-center rounded-[6px] text-[#0f766e] dark:text-teal-300">
                        {busyId === t.id ? <Hourglass className="h-4 w-4" /> : <Ellipsis className="h-5 w-5" />}
                      </button>
                      {menu === t.id ? (
                        <div className="absolute right-0 top-10 z-30 w-56 overflow-hidden rounded-[12px] border border-[#e2e8f0] bg-white shadow-xl dark:border-[var(--border)] dark:bg-[var(--surface)]">
                          <button type="button" onClick={() => void credentialAction(t, true)} className={cn("flex min-h-11 w-full items-center justify-between px-4 text-left text-[15px]", INK)}>
                            Nouveau mot de passe <KeyRound className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => void credentialAction(t, false)} className={cn("flex min-h-11 w-full items-center justify-between border-t border-[#e2e8f0] px-4 text-left text-[15px] dark:border-[var(--border)]", INK)}>
                            Lien oublié <Link2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  {count === 0 ? (
                    <p className={cn("text-[12px]", SUBTLE)}>Pas encore affecté</p>
                  ) : (
                    <button type="button" onClick={() => setExpanded((s) => (s.has(t.id) ? (s.delete(t.id), new Set(s)) : new Set(s.add(t.id))))} className="flex min-h-8 items-center gap-1 text-[12px] font-semibold text-[#0f766e] dark:text-teal-300">
                      {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      {plural(gs.length, "classe")} · {plural(count, "matière")}
                    </button>
                  )}
                  {open ? (
                    <div className="space-y-2 rounded-[8px] bg-[#f8fafc] p-3 dark:bg-white/[0.04]">
                      {gs.map(([name, list]) => (
                        <div key={name} className="space-y-1">
                          <p className={cn("text-[12px] font-semibold", INK)}>
                            {name} · {plural(list.length, "matière")}
                          </p>
                          {list.map((a) => (
                            <div key={a.id} className="flex items-center justify-between">
                              <span className={cn("text-[12px] opacity-80", INK)}>{a.matieres?.name ?? "—"}</span>
                              <button type="button" onClick={() => setRemoving(a)} className="min-h-8 px-1 text-[12px] font-semibold text-[#d4372e]">
                                Retirer
                              </button>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {listQ.hasNextPage ? (
          <button type="button" disabled={listQ.isFetchingNextPage} onClick={() => void listQ.fetchNextPage()} className="min-h-11 w-full border-t border-[#e2e8f0] text-[15px] font-semibold text-[#0f766e] dark:border-[var(--border)] dark:text-teal-300">
            {listQ.isFetchingNextPage ? "Chargement…" : `Afficher plus (${total - rows.length} restants)`}
          </button>
        ) : null}
      </section>
      <FullViewLink>Import, exports et désactivation des comptes</FullViewLink>
      {creating ? (
        <NewTeacherSheet
          onClose={() => setCreating(false)}
          onDone={async (c) => {
            await qc.invalidateQueries({ queryKey: ["enseignants"] });
            if (!c) return;
            await new Promise((r) => window.setTimeout(r, 450));
            await eduNotice("Compte créé", `Identifiant : ${c.username}\nMot de passe temporaire : ${c.tempPassword}\n\nDonnez-les à l’enseignant ; il choisira son mot de passe à la première connexion.`, `${c.username}\n${c.tempPassword}`);
            if (c.userId) {
              await new Promise((r) => window.setTimeout(r, 450));
              setAssigning({ id: c.userId, first_name: c.first, last_name: c.last, phone: null, email: null });
            }
          }}
        />
      ) : null}
      {assigning ? <AssignSheet teacher={assigning} onClose={() => setAssigning(null)} onDone={reloadAssignments} /> : null}
      <ConfirmPasswordDialog
        open={!!removing}
        title={`Retirer ${removing?.matieres?.name ?? "cette matière"} en ${removing?.classes?.name ?? "classe"} ?`}
        description="L’enseignant ne verra plus cette classe pour cette matière. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Retirer"
        onCancel={() => setRemoving(null)}
        onVerified={async () => {
          const a = removing;
          setRemoving(null);
          if (!a) return;
          const { error: e } = await supabase.from("affectations_enseignement").delete().eq("id", a.id);
          if (e) setError(e.message);
          reloadAssignments();
        }}
      />
      {tour.overlay}
    </div>
  );
}

function NewTeacherSheet({ onClose, onDone }: { onClose: () => void; onDone: (c: { userId?: string; username: string; tempPassword: string; first: string; last: string } | null) => void }) {
  const { schoolId } = useAuth();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!schoolId) return;
    setSaving(true);
    try {
      const { data, error: e } = await supabase.functions.invoke("creer-utilisateur", { body: { role: "teacher", schoolId, firstName: first.trim(), lastName: last.trim() } });
      if (e) throw e;
      const res = data as { username?: string; tempPassword?: string; userId?: string; error?: string };
      if (res.error) return setError(res.error);
      onClose();
      onDone(res.username ? { userId: res.userId, username: res.username, tempPassword: res.tempPassword ?? "—", first: first.trim(), last: last.trim() } : null);
    } catch {
      setError("La création a échoué");
    } finally {
      setSaving(false);
    }
  };
  return (
    <EduFormSheet open title="Nouvel enseignant" primary={saving ? "Création…" : "Créer"} primaryDisabled={saving || !first.trim() || !last.trim()} busy={saving} onPrimary={() => void save()} onClose={onClose}>
      <div className="space-y-5">
        <EduSheetSection footer="L’identifiant et un mot de passe temporaire sont créés. Vous pourrez ensuite affecter ses classes.">
          <InputRow placeholder="Prénom" value={first} onChange={setFirst} />
          <InputRow placeholder="Nom" value={last} onChange={setLast} />
        </EduSheetSection>
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}

function AssignSheet({ teacher, onClose, onDone }: { teacher: Teacher; onClose: () => void; onDone: () => void }) {
  const { data: classes = [] } = useSchoolClasses();
  const { data: subjects = [] } = useSchoolSubjects();
  const classIds = classes.map((c) => c.id);
  const { data: programme = {} } = useQuery({
    queryKey: ["ecole-ios", "programme-map", classIds],
    enabled: classIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("programme_classe").select("class_section_id, subject_id").in("class_section_id", classIds);
      const map: Record<string, string[]> = {};
      for (const r of (data ?? []) as { class_section_id: string; subject_id: string }[]) (map[r.class_section_id] ??= []).push(r.subject_id);
      return map;
    },
  });
  const [picked, setPicked] = useState<Record<string, Set<string>>>({});
  const [openClass, setOpenClass] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = useMemo(() => Object.values(picked).reduce((n, s) => n + s.size, 0), [picked]);
  const subjectsFor = (cid: string) => {
    const ids = new Set(programme[cid] ?? []);
    return (ids.size ? subjects.filter((s) => ids.has(s.id)) : subjects).slice().sort((a, b) => a.name.localeCompare(b.name, "fr"));
  };
  const save = async () => {
    setSaving(true);
    let ok = 0;
    let skipped = 0;
    try {
      for (const [cid, set] of Object.entries(picked))
        for (const sid of set) {
          const { error: e } = await supabase.from("affectations_enseignement").insert({ teacher_id: teacher.id, class_section_id: cid, subject_id: sid });
          if (!e) ok += 1;
          else if (e.code === "23505" || /duplicate/i.test(e.message)) skipped += 1;
          else {
            setError(e.message);
            return;
          }
        }
      onDone();
      if (ok > 0 || skipped > 0) onClose();
    } finally {
      setSaving(false);
    }
  };
  const name = personName(teacher.first_name, teacher.last_name);
  return (
    <EduFormSheet open title={`Affecter ${name}`} primary={saving ? "Enregistrement…" : `Affecter (${chosen})`} primaryDisabled={saving || chosen === 0} busy={saving} onPrimary={() => void save()} onClose={onClose} size="large">
      <div className="space-y-4">
        <EduSheetSection>
          <p className={cn("text-[12px]", MUTED)}>Choisissez une ou plusieurs classes, puis les matières qu’il y enseigne.</p>
        </EduSheetSection>
        {classes.map((c) => {
          const n = picked[c.id]?.size ?? 0;
          const isOpen = openClass === c.id;
          return (
            <EduSheetSection key={c.id}>
              <button type="button" onClick={() => setOpenClass(isOpen ? null : c.id)} className={cn("flex min-h-11 w-full items-center gap-2 text-left text-[15px] font-semibold", INK)}>
                <span className="flex-1">{c.name}</span>
                {n > 0 ? <span className="rounded-full bg-[#0f766e] px-2 py-0.5 text-[12px] font-bold text-white">{n}</span> : null}
                {isOpen ? <ChevronDown className="h-4 w-4 text-[#0f766e]" /> : <ChevronRight className="h-4 w-4 text-[#0f766e]" />}
              </button>
              {isOpen
                ? subjectsFor(c.id).map((s) => {
                    const on = picked[c.id]?.has(s.id) ?? false;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          setPicked((p) => {
                            const set = new Set(p[c.id] ?? []);
                            if (on) set.delete(s.id);
                            else set.add(s.id);
                            return { ...p, [c.id]: set };
                          })
                        }
                        className={cn("flex min-h-11 w-full items-center gap-2.5 text-left text-[17px]", INK)}
                      >
                        {on ? <CheckSquare className="h-5 w-5 text-[#0f766e]" /> : <Square className="h-5 w-5 text-[#94a3b8]" />}
                        {s.name}
                      </button>
                    );
                  })
                : null}
            </EduSheetSection>
          );
        })}
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}
