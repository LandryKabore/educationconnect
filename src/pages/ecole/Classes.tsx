import { SectionTabs } from "@/components/admin/SectionTabs";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import type { AcademicYear, ClassSection } from "@/lib/types";
import { CLASS_CATALOG, normalizeClassName, sortClassesByProgression } from "@/lib/classCatalog";
import { ClassBoard, type PendingClass } from "@/components/ClassBoard";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { SetupGuideBar } from "@/components/SetupGuideBar";
import { Modal } from "@/components/Modal";
import { cn } from "@/lib/utils";
import { Button, Card, Input, Label, Select } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";

export default function Classes() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();

  const [yearId, setYearId] = useState("");
  const [selected, setSelected] = useState<Map<string, PendingClass>>(() => new Map());
  const [saving, setSaving] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<ClassSection | null>(null);

  const [showCustom, setShowCustom] = useState(false);
  const [name, setName] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [capacity, setCapacity] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);

  const { data: years = [] } = useQuery({
    queryKey: ["annees", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data } = await supabase
        .from("annees_scolaires")
        .select("*")
        .eq("school_id", schoolId!)
        .order("start_date", { ascending: false });
      return (data ?? []) as AcademicYear[];
    },
  });

  useEffect(() => {
    if (!yearId && years.length) {
      const current = years.find((y) => y.is_current) ?? years[0];
      setYearId(current.id);
    }
  }, [years, yearId]);

  useEffect(() => {
    if (!showCustom) return;
    const id = window.setTimeout(() => nameInputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [showCustom]);

  const { data: classes = [], isLoading } = useQuery({
    queryKey: ["classes", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select("*, annees_scolaires(label)")
        .eq("school_id", schoolId!)
        .order("name");
      if (error) throw error;
      return data as (ClassSection & { annees_scolaires: { label: string } })[];
    },
  });

  const classesForYear = useMemo(
    () =>
      sortClassesByProgression(
        yearId ? classes.filter((c) => c.academic_year_id === yearId) : classes,
      ),
    [classes, yearId],
  );

  const yearLabel = years.find((y) => y.id === yearId)?.label ?? "";
  const cycleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of classesForYear) {
      const cat =
        CLASS_CATALOG.find((i) => normalizeClassName(i.gradeLevel) === normalizeClassName(c.grade_level ?? ""))?.category ??
        CLASS_CATALOG.find((i) => normalizeClassName(c.name).startsWith(normalizeClassName(i.gradeLevel)))?.category ??
        "Autres";
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [classesForYear]);

  const resetCustomForm = () => {
    setName("");
    setGradeLevel("");
    setCapacity("");
    setShowCustom(false);
  };

  const openCustomCreate = () => {
    setName("");
    setGradeLevel("");
    setCapacity("");
    setShowCustom(true);
  };

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["classes", schoolId] });
    void qc.invalidateQueries({ queryKey: ["classes-with-programme", schoolId] });
    void qc.invalidateQueries({ queryKey: ["eleves", schoolId] });
    void qc.invalidateQueries({ queryKey: ["eleves-sans-classe", schoolId] });
    void qc.invalidateQueries({ queryKey: ["school-setup", schoolId] });
  };

  const removeClass = async (cls: ClassSection) => {
    if (!schoolId) return;

    setSaving(true);
    const { error } = await supabase
      .from("classes")
      .delete()
      .eq("id", cls.id)
      .eq("school_id", schoolId);
    setSaving(false);
    setPendingRemove(null);

    if (error) {
      toast.error(error.message || "Suppression impossible");
      return;
    }
    toast.success(`« ${cls.name} » retirée`);
    invalidate();
  };

  const togglePending = (c: PendingClass) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(c.name)) next.delete(c.name);
      else next.set(c.name, c);
      return next;
    });

  const addPending = (list: PendingClass[]) =>
    setSelected((prev) => {
      const next = new Map(prev);
      for (const c of list) next.set(c.name, c);
      return next;
    });

  const clearSelection = () => setSelected(new Map());

  const handleAddSelected = async () => {
    if (!schoolId || !yearId) {
      toast.error("Choisissez d’abord une année scolaire.");
      return;
    }
    const existing = new Set(classesForYear.map((c) => normalizeClassName(c.name)));
    const toCreate = [...selected.values()].filter((c) => !existing.has(normalizeClassName(c.name)));
    if (toCreate.length === 0) {
      toast.message("Ces classes existent déjà pour cette année.");
      setSelected(new Map());
      return;
    }

    setSaving(true);
    const { error } = await supabase.from("classes").insert(
      toCreate.map((c) => ({
        school_id: schoolId,
        academic_year_id: yearId,
        name: c.name,
        grade_level: c.gradeLevel,
        capacity: null,
      })),
    );
    setSaving(false);

    if (error) {
      toast.error(error.message || "Ajout impossible");
      return;
    }

    toast.success(toCreate.length === 1 ? "Classe créée" : `${toCreate.length} classes créées`);
    setSelected(new Map());
    invalidate();
  };

  const handleCustomCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !yearId) {
      toast.error("Choisissez d’abord une année scolaire.");
      return;
    }

    const trimmed = name.trim();
    if (!trimmed) return;

    const dup = classes.some(
      (c) =>
        c.academic_year_id === yearId &&
        normalizeClassName(c.name) === normalizeClassName(trimmed),
    );
    if (dup) {
      toast.error("Cette classe existe déjà pour cette année.");
      return;
    }

    setSaving(true);
    const { error } = await supabase.from("classes").insert({
      school_id: schoolId,
      academic_year_id: yearId,
      name: trimmed,
      grade_level: gradeLevel.trim() || trimmed,
      capacity: capacity ? Number(capacity) : null,
    });
    setSaving(false);

    if (error) {
      toast.error(error.message || "Erreur lors de la création");
      return;
    }

    toast.success("Classe créée");
    resetCustomForm();
    invalidate();
  };

  return (
    <div>
      <SetupGuideBar />
      <ConfirmPasswordDialog
        open={!!pendingRemove}
        title={
          pendingRemove
            ? `Retirer « ${pendingRemove.name} » ?`
            : "Confirmer"
        }
        description="Cette action peut affecter inscriptions, programmes et notes. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Retirer la classe"
        onCancel={() => setPendingRemove(null)}
        onVerified={async () => {
          if (pendingRemove) await removeClass(pendingRemove);
        }}
      />
      <PageBanner
        title="Classes"
        subtitle="Les classes de l’année, niveau par niveau — le programme se fait à l’étape suivante"
        actions={
          <div className="flex flex-wrap items-center gap-2">
          {years.length > 0 ? (
            <Select
              id="classe-annee"
              aria-label="Année scolaire"
              value={yearId}
              onChange={(e) => {
                setYearId(e.target.value);
                setSelected(new Map());
              }}
              className="h-10 min-w-44 bg-white text-slate-900"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
                  {y.is_current ? " (courante)" : ""}
                </option>
              ))}
            </Select>
          ) : null}
            <Button data-tour="classes-custom" type="button" onClick={openCustomCreate} disabled={!yearId}>
              <Plus className="h-4 w-4" />
              Classe personnalisée
            </Button>
          </div>
        }
      />
      <SectionTabs group="structure" />

      {years.length === 0 ? (
        <Card className="mb-6">
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Créez d’abord une année dans{" "}
            <Link to="/annees" className="font-medium underline">
              Année et trimestres
            </Link>
            .
          </p>
        </Card>
      ) : null}

      {showCustom ? (
        <Modal
          open={showCustom}
          title="Classe personnalisée"
          onClose={resetCustomForm}
          closeDisabled={saving}
          size="lg"
        >
          <form
            onSubmit={(e) => void handleCustomCreate(e)}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="classe-nom">Nom</Label>
              <Input
                id="classe-nom"
                ref={nameInputRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ex. 1ère C"
                required
              />
            </div>
            <div>
              <Label htmlFor="classe-niveau">Niveau</Label>
              <Input
                id="classe-niveau"
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                placeholder="ex. Première"
              />
            </div>
            <div>
              <Label htmlFor="classe-capacite">Capacité (optionnel)</Label>
              <Input
                id="classe-capacite"
                type="number"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={saving || !yearId}>
                {saving ? "Création…" : "Créer"}
              </Button>
              <Button type="button" variant="ghost" onClick={resetCustomForm}>
                Annuler
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}

      {yearId ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-slate-200 bg-white px-4 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
            <p className="text-sm text-slate-900 dark:text-slate-50">
              <span className="text-2xl font-bold">{classesForYear.length}</span>{" "}
              classe{classesForYear.length > 1 ? "s" : ""}
              {yearLabel ? <span className="text-slate-500"> en {yearLabel}</span> : null}
            </p>
            {cycleCounts.map(([cat, n]) => (
              <p key={cat} className="text-sm text-slate-500">
                {cat} <span className="font-semibold text-slate-900 dark:text-slate-50">{n}</span>
              </p>
            ))}
            {classesForYear.length > 0 ? (
              <Link to="/programmes" className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                Étape suivante : les programmes <ArrowRight className="h-4 w-4" />
              </Link>
            ) : null}
          </div>

          <Card data-tour="classes-list" className={cn("mb-6", selected.size > 0 && "mb-24")}>
            <p className="mb-4 text-sm text-slate-500">
              Touchez une classe grise pour la cocher, « + Section » pour en ajouter une au niveau, une classe verte pour l’ouvrir, × pour la retirer.
            </p>
            {isLoading ? (
              <p className="text-slate-500">Chargement…</p>
            ) : (
              <ClassBoard
                created={classesForYear}
                pending={selected}
                togglePending={togglePending}
                addPending={addPending}
                onRemove={setPendingRemove}
                disabled={saving}
              />
            )}
          </Card>
        </>
      ) : null}

      {selected.size > 0 ? (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-4xl rounded-md border border-slate-200 bg-white px-4 py-3 shadow-xl lg:left-[19.5rem] lg:right-6 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 truncate text-sm text-slate-700 dark:text-slate-200">
              <span className="font-semibold">
                {selected.size} classe{selected.size > 1 ? "s" : ""} à créer
              </span>{" "}
              <span className="text-slate-500">· {[...selected.keys()].join(", ")}</span>
            </p>
            <Button type="button" variant="ghost" size="sm" onClick={clearSelection} disabled={saving}>
              Tout décocher
            </Button>
            <Button data-tour="classes-create" type="button" onClick={() => void handleAddSelected()} disabled={saving}>
              {saving ? "Création…" : selected.size === 1 ? "Créer la classe" : `Créer les ${selected.size} classes`}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
