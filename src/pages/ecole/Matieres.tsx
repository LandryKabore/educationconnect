import { SectionTabs } from "@/components/admin/SectionTabs";
import { currentYearId } from "@/hooks/useCurrentClasses";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import type { Subject } from "@/lib/types";
import {
  SUBJECT_CATALOG,
  SUBJECT_CATEGORIES,
  normalizeSubjectKey,
  type CatalogSubject,
} from "@/lib/subjectCatalog";
import { cn } from "@/lib/utils";
import { SetupGuideBar } from "@/components/SetupGuideBar";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { Modal } from "@/components/Modal";
import { Button, Card, Input, Label } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";

function isAlreadyAdded(item: CatalogSubject, existing: Subject[]): boolean {
  const key = normalizeSubjectKey(item.name);
  const code = item.code.toUpperCase();
  return existing.some(
    (s) =>
      normalizeSubjectKey(s.name) === key ||
      (s.code && s.code.toUpperCase() === code),
  );
}

const CHIP =
  "inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600";

const CATEGORY_HINTS: Record<string, string> = {
  Primaire: "CP–CM : Histoire et Géographie sont séparées au primaire",
  "Sciences humaines (collège / lycée)": "Au collège et au lycée, prenez Histoire-Géographie (une seule matière)",
};

/** A subject the school has: solid chip, click to rename, × to delete. */
function OwnChip({ subject, onEdit, onDelete }: { subject: Subject; onEdit: (s: Subject) => void; onDelete: (s: Subject) => void }) {
  return (
    <span className={cn(CHIP, "border-brand-700 bg-brand-700 pr-1 text-white")}>
      <button type="button" onClick={() => onEdit(subject)} className="inline-flex items-center gap-1.5 hover:underline" title="Renommer">
        <Check className="h-3.5 w-3.5" />
        {subject.name}
      </button>
      <button
        type="button"
        onClick={() => onDelete(subject)}
        className="ml-0.5 rounded p-1 text-white/70 hover:bg-white/15 hover:text-white"
        aria-label={`Supprimer ${subject.name}`}
        title="Supprimer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}

export default function Matieres() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [pendingDelete, setPendingDelete] = useState<Subject | null>(null);
  const [pendingDeleteHint, setPendingDeleteHint] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!showCustom && !editingId) return;
    const id = window.setTimeout(() => nameInputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [showCustom, editingId]);

  const { data: subjects = [], isLoading } = useQuery({
    queryKey: ["matieres", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("matieres")
        .select("*")
        .eq("school_id", schoolId!)
        .order("name");
      if (error) throw error;
      return data as Subject[];
    },
  });

  const { data: classCount = 0 } = useQuery({
    queryKey: ["classes-count", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const year = await currentYearId(schoolId!);
      let q = supabase.from("classes").select("id", { count: "exact", head: true }).eq("school_id", schoolId!);
      if (year) q = q.or(`academic_year_id.eq.${year},academic_year_id.is.null`);
      const { count } = await q;
      return count ?? 0;
    },
  });

  const addedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of SUBJECT_CATALOG) {
      if (isAlreadyAdded(item, subjects)) keys.add(item.code);
    }
    return keys;
  }, [subjects]);

  /** the school's subject behind a catalogue entry, if it has it */
  const subjectFor = (item: CatalogSubject) => {
    const key = normalizeSubjectKey(item.name);
    const code = item.code.toUpperCase();
    return subjects.find((x) => normalizeSubjectKey(x.name) === key || (!!x.code && x.code.toUpperCase() === code));
  };
  const customSubjects = useMemo(
    () => subjects.filter((x) => !SUBJECT_CATALOG.some((item) => isAlreadyAdded(item, [x]))),
    [subjects],
  );

  const resetCustomForm = () => {
    setName("");
    setCode("");
    setEditingId(null);
    setShowCustom(false);
  };

  const openCustomCreate = () => {
    setEditingId(null);
    setName("");
    setCode("");
    setShowCustom(true);
  };

  const openEdit = (s: Subject) => {
    setShowCustom(true);
    setEditingId(s.id);
    setName(s.name);
    setCode(s.code ?? "");
  };

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["matieres", schoolId] });
    void qc.invalidateQueries({ queryKey: ["school-setup", schoolId] });
  };

  const toggleCatalog = (item: CatalogSubject) => {
    if (addedKeys.has(item.code)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(item.code)) next.delete(item.code);
      else next.add(item.code);
      return next;
    });
  };

  const selectCategory = (category: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const item of SUBJECT_CATALOG) {
        if (item.category !== category) continue;
        if (addedKeys.has(item.code)) continue;
        next.add(item.code);
      }
      return next;
    });
  };

  const clearSelection = () => setSelected(new Set());

  const handleAddSelected = async () => {
    if (!schoolId || selected.size === 0) return;
    setSaving(true);

    const seen = new Set<string>();
    const rows: {
      school_id: string;
      name: string;
      code: string;
      coefficient: number;
    }[] = [];
    for (const item of SUBJECT_CATALOG) {
      if (!selected.has(item.code) || addedKeys.has(item.code)) continue;
      if (seen.has(item.code)) continue;
      seen.add(item.code);
      rows.push({
        school_id: schoolId,
        name: item.name,
        code: item.code,
        coefficient: 1,
      });
    }

    if (rows.length === 0) {
      setSaving(false);
      toast.message("Ces matières sont déjà dans le catalogue.");
      return;
    }

    const { error } = await supabase.from("matieres").insert(rows);
    setSaving(false);

    if (error) {
      toast.error(error.message || "Ajout impossible");
      return;
    }

    toast.success(
      rows.length === 1
        ? "Matière ajoutée au catalogue"
        : `${rows.length} matières ajoutées au catalogue`,
    );
    setSelected(new Set());
    invalidate();
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId) return;

    const trimmed = name.trim();
    if (!trimmed) return;

    const dup = subjects.some(
      (s) =>
        s.id !== editingId &&
        (normalizeSubjectKey(s.name) === normalizeSubjectKey(trimmed) ||
          (code.trim() &&
            s.code &&
            s.code.toUpperCase() === code.trim().toUpperCase())),
    );
    if (dup) {
      toast.error("Cette matière existe déjà dans le catalogue.");
      return;
    }

    setSaving(true);

    if (editingId) {
      const { error } = await supabase
        .from("matieres")
        .update({
          name: trimmed,
          code: code.trim() || null,
        })
        .eq("id", editingId)
        .eq("school_id", schoolId);
      setSaving(false);
      if (error) {
        toast.error(error.message || "Modification impossible");
        return;
      }
      toast.success("Matière mise à jour");
    } else {
      const { error } = await supabase.from("matieres").insert({
        school_id: schoolId,
        name: trimmed,
        code: code.trim() || null,
        coefficient: 1,
      });
      setSaving(false);
      if (error) {
        toast.error(error.message || "Création impossible");
        return;
      }
      toast.success("Matière personnalisée ajoutée");
    }

    resetCustomForm();
    invalidate();
  };

  const handleDelete = async (s: Subject) => {
    if (!schoolId) return;

    const { error } = await supabase
      .from("matieres")
      .delete()
      .eq("id", s.id)
      .eq("school_id", schoolId);

    if (error) {
      toast.error(error.message || "Suppression impossible");
      return;
    }

    if (editingId === s.id) resetCustomForm();
    toast.success("Matière supprimée");
    setPendingDelete(null);
    setPendingDeleteHint("");
    invalidate();
  };

  const requestDelete = async (s: Subject) => {
    if (!schoolId) return;

    const [{ count: notesCount }, { count: programmeCount }, { count: affCount }] =
      await Promise.all([
        supabase
          .from("notes")
          .select("id", { count: "exact", head: true })
          .eq("subject_id", s.id),
        supabase
          .from("programme_classe")
          .select("id", { count: "exact", head: true })
          .eq("subject_id", s.id),
        supabase
          .from("affectations_enseignement")
          .select("id", { count: "exact", head: true })
          .eq("subject_id", s.id),
      ]);

    const usage = [
      (notesCount ?? 0) > 0 ? `${notesCount} note(s)` : null,
      (programmeCount ?? 0) > 0 ? `${programmeCount} classe(s)` : null,
      (affCount ?? 0) > 0 ? `${affCount} affectation(s)` : null,
    ].filter(Boolean);

    setPendingDeleteHint(
      usage.length
        ? `Attention : cela retirera aussi ${usage.join(", ")} liés à cette matière. Saisissez votre mot de passe administrateur pour confirmer.`
        : "Cette matière sera définitivement retirée. Saisissez votre mot de passe administrateur pour confirmer.",
    );
    setPendingDelete(s);
  };

  return (
    <div>
      <ConfirmPasswordDialog
        open={!!pendingDelete}
        title={
          pendingDelete
            ? `Supprimer « ${pendingDelete.name} » ?`
            : "Confirmer"
        }
        description={
          pendingDeleteHint ||
          "Saisissez votre mot de passe administrateur pour confirmer."
        }
        confirmLabel="Supprimer la matière"
        onCancel={() => {
          setPendingDelete(null);
          setPendingDeleteHint("");
        }}
        onVerified={async () => {
          if (pendingDelete) await handleDelete(pendingDelete);
        }}
      />
      <SetupGuideBar />
      <PageBanner
        title="Matières"
        subtitle="Catalogue de l’école — le programme se règle ensuite dans chaque classe"
        actions={
          <Button
            data-tour="matieres-custom"
            type="button"
            onClick={openCustomCreate}
          >
            <Plus className="h-4 w-4" />
            Matière personnalisée
          </Button>
        }
      />
      <SectionTabs group="structure" />

      {(showCustom || editingId) && (
        <Modal
          open={showCustom || !!editingId}
          title={editingId ? "Modifier la matière" : "Matière personnalisée"}
          onClose={resetCustomForm}
          closeDisabled={saving}
        >
          <form
            onSubmit={(e) => void handleCustomSubmit(e)}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="matiere-nom">Nom</Label>
              <Input
                id="matiere-nom"
                ref={nameInputRef}
                name="name"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="matiere-code">Code (optionnel)</Label>
              <Input
                id="matiere-code"
                name="code"
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="ex. OPT"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={saving}>
                {saving
                  ? "Enregistrement…"
                  : editingId
                    ? "Enregistrer"
                    : "Créer"}
              </Button>
              <Button type="button" variant="ghost" onClick={resetCustomForm}>
                Annuler
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {isLoading ? (
        <p className="text-slate-500">Chargement…</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-slate-200 bg-white px-4 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
            <p className="text-sm text-slate-900 dark:text-slate-50">
              <span className="text-2xl font-bold">{subjects.length}</span> matière{subjects.length > 1 ? "s" : ""} dans votre école
            </p>
            {subjects.length > 0 && classCount > 0 ? (
              <Link to="/programmes" className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                Étape suivante : les programmes <ArrowRight className="h-4 w-4" />
              </Link>
            ) : null}
          </div>

          <Card data-tour="matieres-list" className={cn("mb-6", selected.size > 0 && "mb-24")}>
            <p className="mb-5 text-sm text-slate-500">
              Touchez une matière grise pour la cocher. Une matière verte est déjà dans votre école : touchez-la pour la renommer, × pour la supprimer.
            </p>
            <div className="space-y-5">
              {SUBJECT_CATEGORIES.map((category) => {
                const items = SUBJECT_CATALOG.filter((item) => item.category === category);
                if (items.length === 0) return null;
                const missing = items.filter((item) => !addedKeys.has(item.code) && !selected.has(item.code));
                const have = items.filter((item) => addedKeys.has(item.code)).length;
                return (
                  <section key={category}>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                          {category}
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            {have}/{items.length}
                          </span>
                        </h4>
                        {CATEGORY_HINTS[category] ? <p className="text-xs text-slate-500">{CATEGORY_HINTS[category]}</p> : null}
                      </div>
                      {missing.length ? (
                        <button type="button" className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => selectCategory(category)}>
                          Tout cocher
                        </button>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((item) => {
                        const own = subjectFor(item);
                        if (own) return <OwnChip key={item.code} subject={own} onEdit={openEdit} onDelete={(x) => void requestDelete(x)} />;
                        const on = selected.has(item.code);
                        return (
                          <button
                            key={item.code}
                            type="button"
                            aria-pressed={on}
                            title={item.code}
                            disabled={saving}
                            onClick={() => toggleCatalog(item)}
                            className={cn(
                              CHIP,
                              on
                                ? "border-dashed border-brand-600 bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100"
                                : "border-slate-200 bg-white text-slate-500 hover:border-brand-600 hover:text-brand-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-400",
                            )}
                          >
                            {on ? <Plus className="h-3.5 w-3.5" /> : null}
                            {item.name}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              <section>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    Vos autres matières
                    {customSubjects.length ? <span className="ml-2 text-xs font-normal text-slate-500">{customSubjects.length}</span> : null}
                  </h4>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {customSubjects.map((x) => (
                    <OwnChip key={x.id} subject={x} onEdit={openEdit} onDelete={(y) => void requestDelete(y)} />
                  ))}
                  <button
                    type="button"
                    onClick={openCustomCreate}
                    className="inline-flex h-9 items-center gap-1 rounded-md border border-dashed border-slate-300 px-3 text-sm font-semibold text-brand-700 hover:border-brand-600 dark:border-[var(--border)]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Matière personnalisée
                  </button>
                </div>
              </section>
            </div>
          </Card>
        </>
      )}

      {selected.size > 0 ? (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-4xl rounded-md border border-slate-200 bg-white px-4 py-3 shadow-xl lg:left-[19.5rem] lg:right-6 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 truncate text-sm text-slate-700 dark:text-slate-200">
              <span className="font-semibold">
                {selected.size} matière{selected.size > 1 ? "s" : ""} à ajouter
              </span>{" "}
              <span className="text-slate-500">
                · {SUBJECT_CATALOG.filter((i, idx, arr) => selected.has(i.code) && arr.findIndex((j) => j.code === i.code) === idx).map((i) => i.name).join(", ")}
              </span>
            </p>
            <Button type="button" variant="ghost" size="sm" onClick={clearSelection} disabled={saving}>
              Tout décocher
            </Button>
            <Button data-tour="matieres-add" type="button" onClick={() => void handleAddSelected()} disabled={saving}>
              {saving ? "Ajout…" : selected.size === 1 ? "Ajouter la matière" : `Ajouter les ${selected.size} matières`}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
