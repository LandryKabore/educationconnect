import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Check, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import type { AcademicYear } from "@/lib/types";
import { isoToFr } from "@/lib/dateFr";
import { levelOrder, parseClass } from "@/lib/programmeGrid";
import { LEAVE, defaultDestination, nextYearLabel, plusOneYear, sameClass } from "@/lib/rentree";
import { cn, fullName } from "@/lib/utils";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { UnsavedChangesDialog } from "@/components/UnsavedChangesDialog";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { Modal } from "@/components/Modal";
import { PageBanner } from "@/components/PageBanner";
import { Badge, Button, Card, DateInputFr, Input, Label, Select } from "@/components/ui";

type Cls = { id: string; name: string; grade_level: string | null };
type Pupil = { id: string; classId: string; name: string };
/** a pupil whose decision is not the one of the class */
type Exception = "passe" | "redouble" | "quitte";

const byLevel = (a: Cls, b: Cls) =>
  levelOrder(parseClass(a.name, a.grade_level)?.level) - levelOrder(parseClass(b.name, b.grade_level)?.level) ||
  a.name.localeCompare(b.name, "fr", { numeric: true });

function Step({ n, title, done, active, children }: { n: number; title: string; done?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <Card data-tour={`rentree-step-${n}`} className={cn("space-y-4", active ? "ring-2 ring-brand-500" : !done && "opacity-60")}>
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
            done ? "bg-emerald-600 text-white" : active ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
          )}
        >
          {done ? <Check className="h-4 w-4" /> : n}
        </span>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
      </div>
      {children}
    </Card>
  );
}

/**
 * « Préparer la rentrée »: 1. the new year with the same classes (and coefficients, teachers,
 * timetables), 2. where each class goes and who repeats or leaves, 3. start the year — every pupil
 * moves at once and the new year becomes the current one.
 */
export default function Rentree() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data: years = [], isLoading } = useQuery({
    queryKey: ["annees", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase.from("annees_scolaires").select("*").eq("school_id", schoolId!).order("start_date", { ascending: false });
      if (error) throw error;
      return data as AcademicYear[];
    },
  });
  const current = years.find((y) => y.is_current) ?? null;
  const prepared = current ? (years.find((y) => !y.is_current && y.start_date > current.start_date) ?? null) : null;

  const { data: classes = [] } = useQuery({
    queryKey: ["rentree-classes", schoolId, current?.id, prepared?.id],
    enabled: !!schoolId && !!current,
    queryFn: async () => {
      const ids = [current!.id, ...(prepared ? [prepared.id] : [])];
      const { data, error } = await supabase.from("classes").select("id, name, grade_level, academic_year_id").eq("school_id", schoolId!).in("academic_year_id", ids);
      if (error) throw error;
      return (data ?? []) as (Cls & { academic_year_id: string })[];
    },
  });
  const oldClasses = useMemo(() => classes.filter((c) => c.academic_year_id === current?.id).sort(byLevel), [classes, current]);
  const newClasses = useMemo(() => classes.filter((c) => c.academic_year_id === prepared?.id).sort(byLevel), [classes, prepared]);

  const { data: pupils = [], isLoading: pupilsLoading } = useQuery({
    queryKey: ["rentree-eleves", schoolId, current?.id],
    enabled: !!schoolId && !!current,
    queryFn: async () => {
      const out: Pupil[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("inscriptions")
          .select("student_id, class_section_id, profils(first_name, last_name)")
          .eq("academic_year_id", current!.id)
          .eq("status", "active")
          .order("id")
          .range(from, from + 999);
        if (error) throw error;
        for (const r of (data ?? []) as unknown as { student_id: string; class_section_id: string; profils: { first_name: string | null; last_name: string | null } | null }[]) {
          out.push({ id: r.student_id, classId: r.class_section_id, name: fullName(r.profils?.first_name, r.profils?.last_name) || "Élève" });
        }
        if (!data || data.length < 1000) break;
      }
      return out.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    },
  });
  const pupilsByClass = useMemo(() => {
    const m = new Map<string, Pupil[]>();
    for (const p of pupils) m.set(p.classId, [...(m.get(p.classId) ?? []), p]);
    return m;
  }, [pupils]);

  /* ---------- step 1: the new year ---------- */
  const [label, setLabel] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [copyProg, setCopyProg] = useState(true);
  const [copyAff, setCopyAff] = useState(true);
  const [copyEdt, setCopyEdt] = useState(false);
  const [preparing, setPreparing] = useState(false);
  useEffect(() => {
    if (!current || label) return;
    setLabel(nextYearLabel(current.label));
    setStart(plusOneYear(current.start_date));
    setEnd(plusOneYear(current.end_date));
  }, [current, label]);

  const prepare = async () => {
    if (!schoolId || !current) return;
    if (!label.trim() || !start || !end) return void toast.error("Indiquez le nom et les dates de la nouvelle année");
    if (end <= start) return void toast.error("La fin doit être après le début");
    setPreparing(true);
    const { data, error } = await supabase.rpc("ef_prepare_year", {
      p_school: schoolId,
      p_from_year: current.id,
      p_label: label.trim(),
      p_start: start,
      p_end: end,
      p_copy_programmes: copyProg,
      p_copy_affectations: copyAff,
      p_copy_edt: copyEdt,
    });
    setPreparing(false);
    if (error) return void toast.error(error.message || "Création impossible");
    const r = data as { classes: number };
    toast.success(`${label.trim()} créée avec ${r.classes} classe${r.classes > 1 ? "s" : ""}`);
    void qc.invalidateQueries({ queryKey: ["annees", schoolId] });
    void qc.invalidateQueries({ queryKey: ["rentree-classes"] });
  };

  /* ---------- step 2: the passage ---------- */
  const storeKey = prepared ? `edufaso:rentree:${prepared.id}` : "";
  const [dest, setDest] = useState<Record<string, string>>({});
  const [exceptions, setExceptions] = useState<Record<string, Exception>>({});
  const [loadedKey, setLoadedKey] = useState("");
  // defaults, then whatever the admin already chose on this computer
  useEffect(() => {
    if (!storeKey || !oldClasses.length || !newClasses.length || loadedKey === storeKey) return;
    let saved: { dest?: Record<string, string>; exceptions?: Record<string, Exception> } = {};
    try {
      saved = JSON.parse(localStorage.getItem(storeKey) ?? "{}");
    } catch {
      /* ignore */
    }
    const d: Record<string, string> = {};
    for (const c of oldClasses) d[c.id] = saved.dest?.[c.id] ?? defaultDestination(c, newClasses);
    setDest(d);
    setExceptions(saved.exceptions ?? {});
    setLoadedKey(storeKey);
  }, [storeKey, oldClasses, newClasses, loadedKey]);
  useEffect(() => {
    if (storeKey && loadedKey === storeKey) localStorage.setItem(storeKey, JSON.stringify({ dest, exceptions }));
  }, [storeKey, loadedKey, dest, exceptions]);

  const [openClass, setOpenClass] = useState<Cls | null>(null);
  const [started, setStarted] = useState(false);
  // choices that differ from the defaults: kept on this computer, applied only by « Commencer »
  const changedCount = useMemo(
    () =>
      !storeKey || loadedKey !== storeKey
        ? 0
        : Object.keys(exceptions).length + oldClasses.filter((c) => (dest[c.id] ?? "") !== defaultDestination(c, newClasses)).length,
    [storeKey, loadedKey, exceptions, dest, oldClasses, newClasses],
  );
  const blocker = useUnsavedChangesGuard(!started && !!prepared && changedCount > 0);
  const newName = (id: string) => newClasses.find((c) => c.id === id)?.name ?? "";

  /** the decision for one pupil: where and how */
  const decide = (p: Pupil): { kind: "passage" | "redoublement" | "sortie"; to: string } | null => {
    const from = oldClasses.find((c) => c.id === p.classId);
    const e = exceptions[p.id];
    if (e === "quitte") return { kind: "sortie", to: "" };
    if (e === "redouble") {
      const to = from ? sameClass(from, newClasses) : "";
      return to ? { kind: "redoublement", to } : null;
    }
    const d = dest[p.classId] ?? "";
    if (d === LEAVE) return e === "passe" ? null : { kind: "sortie", to: "" };
    return d ? { kind: "passage", to: d } : null;
  };
  const totals = useMemo(() => {
    const t = { passage: 0, redoublement: 0, sortie: 0, none: 0 };
    for (const p of pupils) {
      const d = decide(p);
      if (d) t[d.kind] += 1;
      else t.none += 1;
    }
    return t;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pupils, dest, exceptions, newClasses, oldClasses]);

  /* ---------- step 3: start the year ---------- */
  const [confirmStart, setConfirmStart] = useState(false);
  const startYear = async () => {
    if (!schoolId || !prepared) return;
    const moves = pupils.flatMap((p) => {
      const d = decide(p);
      return d ? [{ s: p.id, k: d.kind, ...(d.to ? { c: d.to } : {}) }] : [];
    });
    const { data, error } = await supabase.rpc("ef_start_year", { p_school: schoolId, p_new_year: prepared.id, p_moves: moves });
    if (error) {
      toast.error(error.message || "Impossible de commencer l’année");
      return;
    }
    const r = data as { moved: number; left: number };
    setStarted(true);
    toast.success(`${prepared.label} commence : ${r.moved} élève(s) dans leur nouvelle classe, ${r.left} sorti(s)`);
    localStorage.removeItem(storeKey);
    setConfirmStart(false);
    void qc.invalidateQueries();
    setTimeout(() => navigate("/annees"), 0);
  };

  if (isLoading) return <p className="text-slate-500">Chargement…</p>;
  if (!current) {
    return (
      <Card className="space-y-2">
        <p>Aucune année courante. Créez d’abord votre année scolaire.</p>
        <Link to="/annees" className="font-medium text-brand-700 underline">
          Année et trimestres
        </Link>
      </Card>
    );
  }

  const unreadable = oldClasses.filter((c) => !dest[c.id]);

  return (
    <div className="space-y-5">
      <Link to="/annees" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" />
        Année et trimestres
      </Link>
      <PageBanner
        title={`Rentrée ${prepared?.label ?? nextYearLabel(current.label)}`}
        subtitle={`Les élèves de ${current.label} passent dans leurs classes de l’année suivante, en une fois.`}
      />

      {/* 1 */}
      <Step n={1} title="Nouvelle année et ses classes" done={!!prepared} active={!prepared}>
        {prepared ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-slate-700 dark:text-slate-200">
              <b>{prepared.label}</b> · du {isoToFr(prepared.start_date)} au {isoToFr(prepared.end_date)} · {newClasses.length} classe(s)
            </p>
            <Link to="/classes" className="font-medium text-brand-700 hover:underline dark:text-brand-300">
              Ajouter ou renommer des classes (choisissez {prepared.label} en haut)
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="r-nom">Nom</Label>
                <Input id="r-nom" value={label} onChange={(e) => setLabel(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="r-debut">Rentrée le</Label>
                <DateInputFr id="r-debut" value={start} onChange={setStart} />
              </div>
              <div>
                <Label htmlFor="r-fin">Fin le</Label>
                <DateInputFr id="r-fin" value={end} onChange={setEnd} />
              </div>
            </div>
            <fieldset className="space-y-2 text-sm">
              <legend className="mb-1 font-medium text-slate-900 dark:text-slate-100">
                Les {oldClasses.length} classes de {current.label} sont recréées, avec :
              </legend>
              {[
                { v: copyProg, set: setCopyProg, t: "les matières et coefficients", h: "Programme de chaque classe" },
                { v: copyAff, set: setCopyAff, t: "qui enseigne quoi", h: "Seulement les enseignants encore actifs" },
                { v: copyEdt, set: setCopyEdt, t: "les emplois du temps", h: "Si les horaires restent les mêmes" },
              ].map((o) => (
                <label key={o.t} className="flex cursor-pointer items-start gap-2">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-600" checked={o.v} onChange={(e) => o.set(e.target.checked)} />
                  <span>
                    {o.t} <span className="text-slate-500">· {o.h}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="text-xs text-slate-500">Rien ne change pour les élèves à cette étape : {current.label} reste l’année courante.</p>
            <Button onClick={() => void prepare()} disabled={preparing || !oldClasses.length}>
              {preparing ? "Création…" : `Créer ${label.trim() || "l’année"} et ses ${oldClasses.length} classes`}
            </Button>
          </div>
        )}
      </Step>

      {/* 2 */}
      <Step n={2} title="Passage des élèves" active={!!prepared}>
        {!prepared ? (
          <p className="text-sm text-slate-600">D’abord la nouvelle année.</p>
        ) : pupilsLoading ? (
          <p className="text-sm text-slate-500">Chargement des élèves…</p>
        ) : (
          <div className="space-y-4">
            {changedCount > 0 ? (
              <p className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
                <Check className="h-4 w-4 shrink-0" />
                {changedCount} choix gardé{changedCount > 1 ? "s" : ""} sur cet ordinateur. Rien n’est appliqué avant « Commencer » (étape 3).
              </p>
            ) : null}
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Chaque classe passe en entier dans la classe choisie. Ouvrez une classe pour marquer les élèves qui redoublent ou qui quittent l’école.
            </p>
            {unreadable.length ? (
              <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                Choisissez la classe suivante de : {unreadable.map((c) => c.name).join(", ")}.
              </p>
            ) : null}
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
              {oldClasses.map((c) => {
                const list = pupilsByClass.get(c.id) ?? [];
                const ex = list.filter((p) => exceptions[p.id]);
                const red = ex.filter((p) => exceptions[p.id] === "redouble").length;
                const out = ex.filter((p) => exceptions[p.id] === "quitte").length;
                return (
                  <div key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                    <div className="w-40 min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">{c.name}</p>
                      <p className="text-xs text-slate-500">{list.length} élève(s)</p>
                    </div>
                    <span className="text-slate-400" aria-hidden>
                      →
                    </span>
                    <Select
                      aria-label={`Classe suivante de ${c.name}`}
                      className={cn("h-9 w-56", !dest[c.id] && "border-amber-400")}
                      value={dest[c.id] ?? ""}
                      onChange={(e) => setDest({ ...dest, [c.id]: e.target.value })}
                    >
                      <option value="">Choisir…</option>
                      {newClasses.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                      <option value={LEAVE}>Quittent l’école (fin de cycle)</option>
                    </Select>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {red ? <Badge tone="warning">{red} redouble{red > 1 ? "nt" : ""}</Badge> : null}
                      {out ? <Badge tone="danger">{out} quitte{out > 1 ? "nt" : ""}</Badge> : null}
                    </div>
                    <Button size="sm" variant="outline" className="ml-auto" onClick={() => setOpenClass(c)} disabled={!list.length}>
                      <Users className="h-3.5 w-3.5" />
                      Élèves
                    </Button>
                  </div>
                );
              })}
            </div>
            <div className="grid gap-2 text-sm sm:grid-cols-4">
              {[
                { t: "passent", n: totals.passage, c: "text-emerald-700 dark:text-emerald-300" },
                { t: "redoublent", n: totals.redoublement, c: "text-amber-700 dark:text-amber-300" },
                { t: "quittent l’école", n: totals.sortie, c: "text-red-700 dark:text-red-400" },
                { t: "sans décision (sans classe ensuite)", n: totals.none, c: "text-slate-600 dark:text-slate-300" },
              ].map((x) => (
                <div key={x.t} className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700">
                  <p className={cn("text-xl font-semibold", x.c)}>{x.n}</p>
                  <p className="text-xs text-slate-500">{x.t}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Step>

      {/* 3 */}
      <Step n={3} title={`Commencer ${prepared?.label ?? "la nouvelle année"}`} active={!!prepared}>
        {!prepared ? (
          <p className="text-sm text-slate-600">Après le passage.</p>
        ) : (
          <div className="space-y-3 text-sm">
            <ul className="space-y-1.5 text-slate-700 dark:text-slate-200">
              <li className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Imprimez avant les bulletins de {current.label} (annuels compris) :{" "}
                  <Link to="/bulletins" className="font-medium text-brand-700 underline dark:text-brand-300">
                    Bulletins
                  </Link>
                  . Ensuite, la page Bulletins montre la nouvelle année.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Les notes, présences et bulletins de {current.label} restent enregistrés, et le parcours de chaque élève est gardé.
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Les élèves sans décision restent inscrits dans l’école, « sans classe » : vous les placerez depuis Élèves.
              </li>
            </ul>
            <Button onClick={() => setConfirmStart(true)} disabled={pupilsLoading || totals.passage + totals.redoublement + totals.sortie === 0}>
              Commencer {prepared.label} : {totals.passage + totals.redoublement} élève(s) en classe, {totals.sortie} sortie(s)
            </Button>
          </div>
        )}
      </Step>

      {openClass ? (
        <Modal open size="lg" title={`${openClass.name} → ${dest[openClass.id] === LEAVE ? "quittent l’école" : newName(dest[openClass.id] ?? "") || "à choisir"}`} onClose={() => setOpenClass(null)}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              Par défaut, tous suivent la classe. Changez seulement ceux qui redoublent (ils restent en {sameClass(openClass, newClasses) ? newName(sameClass(openClass, newClasses)) : openClass.name}) ou qui quittent l’école.
            </p>
            {!sameClass(openClass, newClasses) ? (
              <p className="text-xs text-amber-700">Il n’y a pas de classe « {openClass.name} » l’année prochaine : un élève qui redouble restera sans classe.</p>
            ) : null}
            <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
              {(pupilsByClass.get(openClass.id) ?? []).map((p) => {
                const leaveByDefault = dest[openClass.id] === LEAVE;
                const value: Exception = exceptions[p.id] ?? (leaveByDefault ? "quitte" : "passe");
                const choices: { v: Exception; t: string }[] = leaveByDefault
                  ? [
                      { v: "quitte", t: "Quitte" },
                      { v: "redouble", t: "Redouble" },
                    ]
                  : [
                      { v: "passe", t: "Passe" },
                      { v: "redouble", t: "Redouble" },
                      { v: "quitte", t: "Quitte" },
                    ];
                return (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="text-slate-900 dark:text-slate-100">{p.name}</span>
                    <div className="inline-flex rounded-md border border-slate-200 p-0.5 dark:border-slate-700" role="radiogroup" aria-label={`Décision pour ${p.name}`}>
                      {choices.map((ch) => (
                        <button
                          key={ch.v}
                          type="button"
                          role="radio"
                          aria-checked={value === ch.v}
                          onClick={() => {
                            const isDefault = ch.v === (leaveByDefault ? "quitte" : "passe");
                            const nextEx = { ...exceptions };
                            if (isDefault) delete nextEx[p.id];
                            else nextEx[p.id] = ch.v;
                            setExceptions(nextEx);
                          }}
                          className={cn(
                            "rounded px-2.5 py-1 text-xs font-medium",
                            value === ch.v
                              ? ch.v === "passe"
                                ? "bg-emerald-600 text-white"
                                : ch.v === "redouble"
                                  ? "bg-amber-500 text-white"
                                  : "bg-red-600 text-white"
                              : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
                          )}
                        >
                          {ch.t}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <p className="mr-auto text-xs text-slate-500">
                {(() => {
                  const n = (pupilsByClass.get(openClass.id) ?? []).filter((p) => exceptions[p.id]).length;
                  return n
                    ? `${n} changement${n > 1 ? "s" : ""} gardé${n > 1 ? "s" : ""} · appliqué${n > 1 ? "s" : ""} seulement à « Commencer »`
                    : "Chaque choix est gardé dès que vous le touchez.";
                })()}
              </p>
              <Button onClick={() => setOpenClass(null)}>Terminé</Button>
            </div>
          </div>
        </Modal>
      ) : null}

      <UnsavedChangesDialog
        blocker={blocker}
        title="Rentrée pas encore commencée"
        message={`Vos ${changedCount} choix de passage sont gardés sur cet ordinateur, mais ne sont pas encore appliqués : les élèves changent de classe seulement quand vous cliquez « Commencer ». Quitter quand même ?`}
      />
      <ConfirmPasswordDialog
        open={confirmStart}
        title={`Commencer ${prepared?.label ?? ""} ?`}
        description={`${totals.passage} élève(s) passent, ${totals.redoublement} redoublent, ${totals.sortie} quittent l’école${totals.none ? `, ${totals.none} restent sans classe` : ""}. ${prepared?.label ?? ""} devient l’année courante pour toute l’école. Saisissez votre mot de passe administrateur pour confirmer.`}
        confirmLabel={`Commencer ${prepared?.label ?? ""}`}
        onCancel={() => setConfirmStart(false)}
        onVerified={startYear}
      />
    </div>
  );
}
