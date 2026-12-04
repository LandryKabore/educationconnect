import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleHelp, HeartHandshake, UserPlus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { fetchParentsPage, fetchStudentsPage, type StudentPageRow } from "@/lib/scaleApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { cn, fromAuthEmail, personName } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection, eduNotice } from "@/native/common/EduFormSheet";
import { BannerButton, CredTags, CredentialMenu, FullViewLink, InputRow, SearchRow, SelectRow, manageCredential } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner, plural } from "./ui";

/** Android « Parents » = iOS SchoolParentsView (comptes, identifiants, liaison avec les élèves). */
const STEPS: CoachMarkStep[] = [
  { id: "pa.new", icon: <UserPlus />, title: "Nouveau parent", message: "Créez le compte d’un parent et liez-le à son enfant : l’identifiant et le mot de passe temporaire s’affichent." },
  { id: "pa.list", icon: <HeartHandshake />, title: "Les parents", message: "Pour chaque parent : ses enfants, son identifiant et son mot de passe temporaire tant qu’il ne l’a pas changé. « ⋯ » pour un nouveau mot de passe ou un lien." },
  { id: "pa.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type Cred = { user_id: string; username: string; temp_password_hint: string | null; used: boolean | null };

export default function SchoolParentsNative() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listQ = useInfiniteQuery({
    queryKey: ["parents", schoolId, "ios", q],
    enabled: !!schoolId,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchParentsPage(schoolId!, { search: q, limit: 50, offset: pageParam }),
    getNextPageParam: (last, all) => {
      const n = all.reduce((k, p) => k + p.rows.length, 0);
      return n < last.total ? n : undefined;
    },
  });
  const rows = listQ.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = listQ.data?.pages[0]?.total ?? 0;
  const ids = rows.map((r) => r.id);
  const credQ = useQuery({
    queryKey: ["identifiants-parents", "ios", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("identifiants_temporaires").select("user_id, username, temp_password_hint, used").in("user_id", ids);
      return Object.fromEntries(((data ?? []) as Cred[]).map((c) => [c.user_id, c]));
    },
  });
  const ready = !listQ.isLoading;
  const tour = useTabTour("parents-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const act = async (id: string, reset: boolean) => {
    if (!schoolId) return;
    setMenu(null);
    setBusyId(id);
    try {
      if ((await manageCredential({ schoolId, userId: id, reset, who: "au parent" })) === "reset") void qc.invalidateQueries({ queryKey: ["identifiants-parents"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action impossible");
    } finally {
      setBusyId(null);
    }
  };

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Parents" subtitle="Comptes, identifiants et liaison avec les élèves." onHelp={tour.start} helpCoach="pa.help">
        <BannerButton icon={<UserPlus />} onClick={() => setCreating(true)} coach="pa.new">
          Nouveau parent
        </BannerButton>
      </SchoolBanner>
      <div className={cn(HOME_CARD, "p-3")}>
        <SearchRow value={search} onChange={setSearch} placeholder="Rechercher un parent ou un enfant…" />
      </div>
      {error ? <p className="text-[15px] text-[#d4372e]">{error}</p> : null}
      {listQ.error ? <p className="text-[15px] text-[#d4372e]">{(listQ.error as Error).message}</p> : null}
      <section className={HOME_CARD} {...coachTarget("pa.list")}>
        <p className={cn("p-4 text-[15px] font-semibold", INK)}>{plural(total, "parent")}</p>
        {rows.length === 0 ? (
          <p className={cn("px-4 pb-4 text-[15px]", MUTED)}>{search ? "Aucun parent ne correspond à la recherche." : "Aucun parent pour le moment."}</p>
        ) : (
          <ul className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] dark:divide-[var(--border)] dark:border-[var(--border)]">
            {rows.map((p) => {
              const c = credQ.data?.[p.id];
              return (
                <li key={p.id} className="flex items-start gap-2.5 px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className={cn("text-[15px] font-semibold", INK)}>{personName(p.first_name, p.last_name) || "Parent"}</p>
                    <p className={cn("text-[12px]", MUTED)}>{(p.children ?? []).length ? `Parent de ${p.children.join(", ")}` : "Aucun enfant lié"}</p>
                    {p.phone ? <p className={cn("text-[12px]", MUTED)}>{p.phone}</p> : null}
                    <CredTags username={c?.username ?? (fromAuthEmail(p.email) || "—")} tempPassword={c && !c.used ? c.temp_password_hint : null} />
                  </div>
                  <CredentialMenu busy={busyId === p.id} open={menu === p.id} onToggle={() => setMenu(menu === p.id ? null : p.id)} onAction={(reset) => void act(p.id, reset)} />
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
      <FullViewLink>Fiches famille, liaisons multiples et exports</FullViewLink>
      {creating ? (
        <NewParentSheet
          onClose={() => setCreating(false)}
          onDone={async (res) => {
            await qc.invalidateQueries({ queryKey: ["parents"] });
            if (!res) return;
            await new Promise((r) => window.setTimeout(r, 450));
            await eduNotice("Compte créé", `Identifiant : ${res[0]}\nMot de passe temporaire : ${res[1]}`, `${res[0]}\n${res[1]}`);
          }}
        />
      ) : null}
      {tour.overlay}
    </div>
  );
}

function NewParentSheet({ onClose, onDone }: { onClose: () => void; onDone: (r: [string, string] | null) => void }) {
  const { schoolId } = useAuth();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [relationship, setRelationship] = useState("pere");
  const [studentQuery, setStudentQuery] = useState("");
  const [student, setStudent] = useState<StudentPageRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sq = useDebouncedValue(studentQuery.trim(), 250);
  const { data: results = [] } = useQuery({
    queryKey: ["parent-link-students", schoolId, sq],
    enabled: !!schoolId && sq.length >= 2 && !student,
    queryFn: async () => (await fetchStudentsPage(schoolId!, { search: sq, limit: 6, offset: 0 })).rows,
  });
  const save = async () => {
    if (!schoolId) return;
    setSaving(true);
    try {
      const { data, error: e } = await supabase.functions.invoke("creer-utilisateur", {
        body: { role: "parent", schoolId, firstName: first.trim(), lastName: last.trim(), studentId: student?.id || undefined, phone: phone.trim() || null, contactEmail: email.trim() || null, address: address.trim() || null, relationship: relationship || "parent" },
      });
      if (e) throw e;
      const res = data as { username?: string; tempPassword?: string; error?: string };
      if (res.error) return setError(res.error);
      onClose();
      onDone(res.username ? [res.username, res.tempPassword ?? "—"] : null);
    } catch {
      setError("La création a échoué");
    } finally {
      setSaving(false);
    }
  };
  const label = (r: StudentPageRow) => `${personName(r.first_name, r.last_name)}${r.className ? ` · ${r.className}` : ""}`;
  return (
    <EduFormSheet open title="Nouveau parent" primary={saving ? "Création…" : "Créer"} primaryDisabled={saving || !first.trim() || !last.trim()} busy={saving} onPrimary={() => void save()} onClose={onClose} size="large">
      <div className="space-y-5">
        <EduSheetSection>
          <InputRow placeholder="Prénom" value={first} onChange={setFirst} />
          <InputRow placeholder="Nom" value={last} onChange={setLast} />
          <InputRow placeholder="Téléphone" type="tel" value={phone} onChange={setPhone} />
          <InputRow placeholder="E-mail de contact (optionnel)" type="email" value={email} onChange={setEmail} />
          <InputRow placeholder="Adresse (optionnel)" value={address} onChange={setAddress} />
        </EduSheetSection>
        <EduSheetSection title="Élève à lier">
          <SelectRow label="Lien avec l’élève" value={relationship} onChange={setRelationship} options={[{ value: "pere", label: "Père" }, { value: "mere", label: "Mère" }, { value: "tuteur", label: "Tuteur / Tutrice" }, { value: "autre", label: "Autre" }]} />
          {student ? (
            <div className="flex items-center justify-between gap-2">
              <span className={cn("text-[17px]", INK)}>{label(student)}</span>
              <button type="button" onClick={() => setStudent(null)} className="min-h-9 text-[12px] font-semibold text-[#0f766e] dark:text-teal-300">
                Changer
              </button>
            </div>
          ) : (
            <>
              <InputRow placeholder="Rechercher un élève…" value={studentQuery} onChange={setStudentQuery} />
              {results.map((r) => (
                <button key={r.id} type="button" onClick={() => (setStudent(r), setStudentQuery(""))} className={cn("block w-full text-left text-[17px]", INK)}>
                  {label(r)}
                </button>
              ))}
            </>
          )}
        </EduSheetSection>
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}
