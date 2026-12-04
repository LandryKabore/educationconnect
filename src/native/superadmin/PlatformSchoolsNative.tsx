import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, CircleHelp, ListFilter, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { MODULES, resolveModuleStates, type SchoolModuleRow } from "@/lib/modules";
import { emptySchoolForm, formToSchoolPayload, isSchoolFormComplete, type SchoolFormFields } from "@/lib/schoolForm";
import { useTabTour, coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet } from "@/native/common/EduFormSheet";
import { Loading } from "@/native/ecole/ui";
import { Link } from "react-router-dom";
import { ActiveChip, BannerWideButton, FilterBar, HOME_CARD, INK, MUTED, Notices, PChip, PEmpty, PlatformBanner, RED, SearchField, normalized, typeLabel } from "./kit";
import { fetchAdminSchoolIds, fetchSchools, isActive, placeOf, type PSchool } from "./data";
import { SchoolFieldsSection } from "./SchoolFields";

/** Android super admin « Écoles » = iOS PlatformSchoolsView. */
const STEPS: CoachMarkStep[] = [
  { id: "ae.new", icon: <Plus />, title: "Nouvelle école", message: "Créez un établissement : tous les champs sont obligatoires." },
  { id: "ae.filter", icon: <ListFilter />, title: "Rechercher et filtrer", message: "Par nom, code ou ville ; ou seulement les écoles actives, inactives ou sans administrateur." },
  { id: "ae.list", icon: <Building2 />, title: "Les écoles", message: "Touchez une école pour voir ses informations, ses administrateurs, ses modules et ses permissions." },
  { id: "ae.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
export const AVAILABLE_MODULES = MODULES.filter((m) => m.available).length;
type Filter = "toutes" | "actives" | "inactives" | "sans_admin";
type Item = { school: PSchool; adminCount: number; modulesOn: number | null };

export default function PlatformSchoolsNative() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("toutes");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<SchoolFormFields>(emptySchoolForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin-ecoles-ios"],
    queryFn: async () => {
      const [rows, admins] = await Promise.all([fetchSchools(), fetchAdminSchoolIds()]);
      const m = await supabase.from("ecole_modules").select("school_id, module_key, enabled");
      const modules = m.error ? null : ((m.data ?? []) as SchoolModuleRow[]);
      const counts: Record<string, number> = {};
      for (const id of admins) if (id) counts[id] = (counts[id] ?? 0) + 1;
      return rows.map<Item>((s) => ({
        school: s,
        adminCount: counts[s.id] ?? 0,
        modulesOn: modules ? Object.values(resolveModuleStates(modules.filter((r) => r.school_id === s.id))).filter(Boolean).length : null,
      }));
    },
  });
  const schools = useMemo(() => q.data ?? [], [q.data]);
  const tour = useTabTour("admin-ecoles", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  useEffect(() => {
    if (params.get("nouvelle")) {
      openCreate();
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const counts = {
    toutes: schools.length,
    actives: schools.filter((i) => isActive(i.school)).length,
    inactives: schools.filter((i) => !isActive(i.school)).length,
    sans_admin: schools.filter((i) => i.adminCount === 0).length,
  };
  const visible = useMemo(() => {
    const n = normalized(query.trim());
    return schools.filter(({ school: s, adminCount }) => {
      if (filter === "actives" && !isActive(s)) return false;
      if (filter === "inactives" && isActive(s)) return false;
      if (filter === "sans_admin" && adminCount > 0) return false;
      return !n || normalized([s.name, s.code, s.city, s.region].filter(Boolean).join(" ")).includes(n);
    });
  }, [schools, query, filter]);

  function openCreate() {
    setForm(emptySchoolForm);
    setFormError(null);
    setCreating(true);
  }
  const create = async () => {
    if (!isSchoolFormComplete(form)) return setFormError("Tous les champs sont obligatoires");
    setSaving(true);
    const { error } = await supabase.from("ecoles").insert(formToSchoolPayload(form));
    setSaving(false);
    if (error) return setFormError(error.code === "23505" || /duplicate/i.test(error.message) ? "Ce code d'école existe déjà" : "Impossible de créer l'école");
    setCreating(false);
    setNotice("École créée.");
    void qc.invalidateQueries({ queryKey: ["admin-ecoles-ios"] });
    void qc.invalidateQueries({ queryKey: ["admin-dashboard-ios"] });
  };

  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title="Écoles" subtitle={`${counts.toutes} établissements · ${counts.actives} actifs · ${counts.sans_admin} sans administrateur`} onHelp={tour.start} helpId="ae.help">
        <BannerWideButton icon={<Plus />} onClick={openCreate} coach="ae.new">
          Nouvelle école
        </BannerWideButton>
      </PlatformBanner>
      <div className="space-y-2" {...coachTarget("ae.filter")}>
        <SearchField placeholder="Rechercher par nom, code ou ville" value={query} onChange={setQuery} />
        <FilterBar<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { key: "toutes", label: "Toutes", count: counts.toutes },
            { key: "actives", label: "Actives", count: counts.actives },
            { key: "inactives", label: "Inactives", count: counts.inactives },
            { key: "sans_admin", label: "Sans administrateur", count: counts.sans_admin },
          ]}
        />
      </div>
      <Notices notice={notice} error={q.error ? "Impossible de charger les écoles." : null} />
      <div className="space-y-2" {...coachTarget("ae.list")}>
        {visible.length === 0 ? (
          <PEmpty text={schools.length === 0 ? "Aucune école enregistrée." : "Aucune école ne correspond à cette recherche."} />
        ) : (
          visible.map((i) => <SchoolCard key={i.school.id} item={i} />)
        )}
      </div>
      <EduFormSheet open={creating} title="Nouvelle école" subtitle="Tous les champs sont obligatoires." primary={saving ? "Création…" : "Créer l’école"} primaryDisabled={!isSchoolFormComplete(form)} busy={saving} onPrimary={() => void create()} onClose={() => setCreating(false)} size="large">
        <SchoolFieldsSection form={form} onChange={setForm} />
        {formError ? <p className={cn("mt-3 px-1 text-[13px] font-semibold", RED)}>{formError}</p> : null}
      </EduFormSheet>
      {tour.overlay}
    </div>
  );
}

function SchoolCard({ item: { school: s, adminCount, modulesOn } }: { item: Item }) {
  const place = placeOf(s);
  return (
    <Link to={`/admin/ecoles/${s.id}`} className={cn(HOME_CARD, "block space-y-2 p-3.5")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className={cn("line-clamp-2 text-[17px] font-semibold leading-snug", INK)}>{s.name}</p>
          {s.code ? <p className={cn("font-mono text-[12px]", MUTED)}>{s.code}</p> : null}
        </div>
        <ActiveChip on={isActive(s)} />
      </div>
      <p className={cn("text-[12px]", MUTED)}>{[typeLabel(s.school_type) ?? "Type non renseigné", place || "Lieu non renseigné"].join(" · ")}</p>
      <div className="flex items-center gap-1.5">
        {adminCount > 0 ? <PChip tone="sky">{`${adminCount} admin${adminCount > 1 ? "s" : ""}`}</PChip> : <PChip tone="amber">Aucun administrateur</PChip>}
        {modulesOn !== null ? <PChip>{`${modulesOn} / ${AVAILABLE_MODULES} modules`}</PChip> : null}
        <span className="flex-1" />
        <ChevronRight className={cn("h-4 w-4", MUTED)} />
      </div>
    </Link>
  );
}
