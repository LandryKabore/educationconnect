import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, ChevronRight, CircleHelp, ContactRound, ListFilter, Square, UserPlus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { exitReasonLabel, fetchStudentsPage, fetchStudentsWithoutClass, type StudentPageRow } from "@/lib/scaleApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { cn, personName } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection, eduNotice } from "@/native/common/EduFormSheet";
import { BannerButton, BulkBar, DateRow, FullViewLink, Initials, InputRow, PickerLine, SearchRow, SelectRow, ToggleRow, useSchoolClasses, type SchoolClass } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner, plural } from "./ui";

/** Android « Élèves » = iOS SchoolStudentsView (recherche, classe / sans classe / anciens, affectation en lot, nouvel élève). */
const STEPS: CoachMarkStep[] = [
  { id: "el.new", icon: <UserPlus />, title: "Nouvel élève", message: "Créez le compte d’un élève dans sa classe : l’identifiant et le mot de passe temporaire s’affichent. L’import CSV / Excel se fait sur le site." },
  { id: "el.filters", icon: <ListFilter />, title: "Classe", message: "Toutes les classes, une classe, les élèves sans classe ou les anciens élèves. Cherchez par nom ou matricule." },
  { id: "el.list", icon: <ContactRound />, title: "Fiche élève", message: "Touchez un élève pour ouvrir sa fiche. Pour les élèves sans classe : « Sélectionner », puis affectez-les à une classe d’un coup." },
  { id: "el.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const PAGE = 50;

export default function SchoolStudentsNative() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [classFilter, setClassFilter] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkClassId, setBulkClassId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: classes = [] } = useSchoolClasses();
  const missingQ = useQuery({ queryKey: ["eleves-sans-classe", schoolId, "v5"], enabled: !!schoolId, queryFn: () => fetchStudentsWithoutClass(schoolId!, 0) });
  const withoutClass = missingQ.data?.count ?? 0;
  const listQ = useInfiniteQuery({
    queryKey: ["eleves", schoolId, "ios", classFilter, q],
    enabled: !!schoolId,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchStudentsPage(schoolId!, { classId: classFilter, search: q, limit: PAGE, offset: pageParam }),
    getNextPageParam: (last, all) => {
      const n = all.reduce((k, p) => k + p.rows.length, 0);
      return n < last.total ? n : undefined;
    },
  });
  const rows = listQ.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = listQ.data?.pages[0]?.total ?? 0;
  const ready = !listQ.isLoading;
  const tour = useTabTour("eleves-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  useEffect(() => {
    setSelected(new Set());
  }, [classFilter]);
  const filterLabel = classFilter === "" ? "Toutes les classes" : classFilter === "__none__" ? "Sans classe" : classFilter === "__former__" ? "Anciens élèves" : classes.find((c) => c.id === classFilter)?.name ?? "Classe";
  const refresh = () => {
    for (const k of ["eleves", "eleves-class-counts", "eleves-sans-classe", "school-setup", "ecole-stats", "identifiants-eleves", "ecole-home-ios"]) void qc.invalidateQueries({ queryKey: [k] });
  };
  const bulkAssign = async () => {
    const target = classes.find((c) => c.id === bulkClassId);
    if (!target) return;
    if (!target.academic_year_id) return setError("Cette classe n’a pas d’année scolaire");
    const ids = [...selected];
    const { error: e } = await supabase.from("inscriptions").insert(ids.map((id) => ({ student_id: id, class_section_id: target.id, academic_year_id: target.academic_year_id, status: "active" })));
    if (e) return setError(e.message);
    setSelected(new Set());
    setSelecting(false);
    setBulkClassId("");
    setError(null);
    refresh();
    void eduNotice("Affectation enregistrée", `${plural(ids.length, "élève")} affecté${ids.length > 1 ? "s" : ""} en ${target.name}.`);
  };
  const open = (r: StudentPageRow) => navigate(`/eleves/${r.id}`, { state: { elevesList: "/eleves" } });

  if (!ready) return <Loading />;
  return (
    <div className={cn("space-y-3.5", selecting ? "pb-36" : "pb-8")}>
      <SchoolBanner title="Élèves" subtitle="Comptes, identifiants, anciens élèves." onHelp={tour.start} helpCoach="el.help">
        <BannerButton icon={<UserPlus />} onClick={() => setCreating(true)} coach="el.new">
          Nouvel élève
        </BannerButton>
      </SchoolBanner>
      {withoutClass > 0 && classFilter !== "__none__" ? (
        <section className="space-y-2 rounded-[14px] border border-[#fde68a] bg-[#fffbeb] p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
          <p className="text-[15px] font-semibold text-[#b45309] dark:text-amber-300">{plural(withoutClass, "élève")} sans classe</p>
          <p className={cn("text-[13px]", MUTED)}>Filtrez sur « Sans classe », sélectionnez les élèves, puis affectez-les en masse à une classe.</p>
          <button type="button" onClick={() => setClassFilter("__none__")} className="min-h-9 rounded-[6px] bg-[#fef3c7] px-3 text-[12px] font-semibold text-[#b45309] dark:bg-amber-500/20 dark:text-amber-300">
            Voir sans classe
          </button>
        </section>
      ) : null}
      <section className={cn(HOME_CARD, "space-y-1 px-4 pb-1 pt-3")} {...coachTarget("el.filters")}>
        <SearchRow value={search} onChange={setSearch} placeholder="Nom, prénom, matricule…" />
        <PickerLine
          label="Classe"
          value={classFilter}
          onChange={setClassFilter}
          options={[{ value: "", label: "Toutes les classes" }, ...classes.map((c) => ({ value: c.id, label: c.name })), { value: "__none__", label: `Sans classe (${withoutClass})` }, { value: "__former__", label: "Anciens élèves" }]}
        />
      </section>
      {error ? <p className="text-[15px] text-[#d4372e]">{error}</p> : null}
      {listQ.error ? <p className="text-[15px] text-[#d4372e]">{(listQ.error as Error).message}</p> : null}
      <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("el.list")}>
        <div className="flex min-h-11 items-center justify-between px-4 pt-1">
          <p className={cn("text-[15px] font-semibold", INK)}>
            {plural(total, "élève")} · {filterLabel}
          </p>
          {classFilter === "__none__" && total > 0 ? (
            <button type="button" className="min-h-11 text-[15px] font-semibold text-[#0f766e] dark:text-teal-300" onClick={() => (setSelecting(!selecting), setSelected(new Set()))}>
              {selecting ? "Terminer" : "Sélectionner"}
            </button>
          ) : null}
        </div>
        {rows.length === 0 ? (
          <p className={cn("px-4 pb-4 text-[15px]", MUTED)}>{classFilter === "__none__" ? "Aucun élève sans classe." : search ? "Aucun élève ne correspond à la recherche." : "Aucun élève dans cette sélection."}</p>
        ) : (
          <ul className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
            {rows.map((r) => {
              const on = selected.has(r.id);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
                    onClick={() => (selecting ? setSelected((s) => (s.has(r.id) ? (s.delete(r.id), new Set(s)) : new Set(s.add(r.id)))) : open(r))}
                  >
                    {selecting ? on ? <CheckSquare className="h-5 w-5 shrink-0 text-[#0f766e]" /> : <Square className="h-5 w-5 shrink-0 text-[#94a3b8]" /> : null}
                    <Initials first={r.first_name} last={r.last_name} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[15px] font-semibold", INK)}>{personName(r.first_name, r.last_name) || "Élève"}</span>
                      <span className="flex flex-wrap gap-1.5 text-[12px]">
                        {r.exit ? (
                          <span className={MUTED}>
                            Sorti le {r.exit.leftAt.slice(0, 10).split("-").reverse().join("/")} · {exitReasonLabel(r.exit.reason)}
                            {r.exit.className ? ` · ${r.exit.className}` : ""}
                          </span>
                        ) : r.className ? (
                          <span className={MUTED}>{r.className}</span>
                        ) : (
                          <span className="font-medium text-[#b45309] dark:text-amber-300">Sans classe</span>
                        )}
                        {r.matricule ? <span className={MUTED}>· {r.matricule}</span> : null}
                      </span>
                    </span>
                    {!selecting ? <ChevronRight className="h-4 w-4 shrink-0 text-[#94a3b8]" /> : null}
                  </button>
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
      <FullViewLink>Import CSV / Excel, exports et identifiants</FullViewLink>
      {selecting ? (
        <BulkBar>
          <p className={cn("text-center text-[12px]", MUTED)}>
            {plural(selected.size, "élève")} sélectionné{selected.size > 1 ? "s" : ""}
          </p>
          <div className="flex gap-2">
            <select value={bulkClassId} onChange={(e) => setBulkClassId(e.target.value)} aria-label="Classe" className={cn("min-h-11 flex-1 rounded-[6px] border border-[#cbd5e1] bg-transparent px-2 text-[15px] dark:border-[var(--border)]", INK)}>
              <option value="">Choisir une classe</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" disabled={!selected.size || !bulkClassId} onClick={() => void bulkAssign()} className="min-h-11 rounded-[6px] bg-[#0f766e] px-4 text-[15px] font-semibold text-white disabled:opacity-50">
              Affecter
            </button>
          </div>
        </BulkBar>
      ) : null}
      {creating ? (
        <NewStudentSheet
          classes={classes}
          initialClassId={classes.some((c) => c.id === classFilter) ? classFilter : ""}
          onClose={() => setCreating(false)}
          onDone={(res) => {
            refresh();
            if (res) window.setTimeout(() => void eduNotice("Compte créé", `Identifiant : ${res.username}\nMot de passe temporaire : ${res.tempPassword}`, `${res.username}\n${res.tempPassword}`), 450);
          }}
        />
      ) : null}
      {tour.overlay}
    </div>
  );
}

function NewStudentSheet({ classes, initialClassId, onClose, onDone }: { classes: SchoolClass[]; initialClassId: string; onClose: () => void; onDone: (r: { username: string; tempPassword: string } | null) => void }) {
  const { schoolId } = useAuth();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [classId, setClassId] = useState(initialClassId);
  const [hasBirth, setHasBirth] = useState(false);
  const [birth, setBirth] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 12);
    return d.toISOString().slice(0, 10);
  });
  const [gender, setGender] = useState("");
  const [phone, setPhone] = useState("");
  const [matricule, setMatricule] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const cls = classes.find((c) => c.id === classId);
    if (!schoolId || !cls) return;
    setSaving(true);
    try {
      const { data, error: e } = await supabase.functions.invoke("creer-utilisateur", {
        body: {
          role: "student",
          schoolId,
          firstName: first.trim(),
          lastName: last.trim(),
          classId,
          academicYearId: cls.academic_year_id,
          dateOfBirth: hasBirth ? birth : null,
          gender: gender || null,
          phone: phone.trim() || null,
          matricule: matricule.trim() || null,
          address: address.trim() || null,
        },
      });
      if (e) throw e;
      const res = data as { username?: string; tempPassword?: string; error?: string };
      if (res.error) return setError(res.error);
      onDone(res.username ? { username: res.username, tempPassword: res.tempPassword ?? "—" } : null);
      onClose();
    } catch {
      setError("La création a échoué");
    } finally {
      setSaving(false);
    }
  };
  return (
    <EduFormSheet
      open
      title="Nouvel élève"
      primary={saving ? "Création…" : "Créer"}
      primaryDisabled={saving || !first.trim() || !last.trim() || !classId}
      busy={saving}
      onPrimary={() => void save()}
      onClose={onClose}
      size="large"
    >
      <div className="space-y-5">
        <EduSheetSection>
          <InputRow placeholder="Prénom" value={first} onChange={setFirst} />
          <InputRow placeholder="Nom" value={last} onChange={setLast} />
          <SelectRow label="Classe" value={classId} onChange={setClassId} options={[{ value: "", label: "Choisir…" }, ...classes.map((c) => ({ value: c.id, label: c.name }))]} />
        </EduSheetSection>
        <EduSheetSection title="Facultatif">
          <ToggleRow label="Date de naissance" checked={hasBirth} onChange={setHasBirth} />
          {hasBirth ? <DateRow label="Née / né le" value={birth} onChange={setBirth} /> : null}
          <SelectRow label="Sexe" value={gender} onChange={setGender} options={[{ value: "", label: "—" }, { value: "M", label: "Masculin" }, { value: "F", label: "Féminin" }]} />
          <InputRow placeholder="Téléphone" type="tel" value={phone} onChange={setPhone} />
          <InputRow placeholder="Matricule" value={matricule} onChange={setMatricule} />
          <InputRow placeholder="Adresse" value={address} onChange={setAddress} />
        </EduSheetSection>
        {error ? <p className="px-1 text-[15px] text-[#d4372e]">{error}</p> : null}
      </div>
    </EduFormSheet>
  );
}
