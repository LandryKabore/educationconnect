import { EduSheetSection } from "@/native/common/EduFormSheet";
import { SCHOOL_TYPES, type SchoolFormFields } from "@/lib/schoolForm";
import { InputRow, SelectRow } from "@/native/ecole/kit";

/** iOS SchoolFieldsSection: Identité, Localisation, Contact (every field required, like the web form). */
export function SchoolFieldsSection({ form, onChange }: { form: SchoolFormFields; onChange: (f: SchoolFormFields) => void }) {
  const set = (k: keyof SchoolFormFields) => (v: string) => onChange({ ...form, [k]: v });
  return (
    <div className="space-y-5">
      <EduSheetSection title="Identité">
        <InputRow placeholder="Nom de l’établissement" value={form.name} onChange={set("name")} />
        <InputRow placeholder="Code école (ex. LP-SJ-OUA)" value={form.code} onChange={(v) => set("code")(v.toUpperCase())} />
        <SelectRow label="Type d’établissement" value={form.schoolType} onChange={set("schoolType")} options={[{ value: "", label: "Choisir…" }, ...SCHOOL_TYPES.map((t) => ({ value: t.value, label: t.label }))]} />
      </EduSheetSection>
      <EduSheetSection title="Localisation">
        <InputRow placeholder="Région / province" value={form.region} onChange={set("region")} />
        <InputRow placeholder="Ville / commune" value={form.city} onChange={set("city")} />
        <InputRow placeholder="Adresse complète" value={form.address} onChange={set("address")} />
      </EduSheetSection>
      <EduSheetSection title="Contact">
        <InputRow placeholder="Téléphone" type="tel" value={form.phone} onChange={set("phone")} />
        <InputRow placeholder="E-mail de contact" type="email" value={form.email} onChange={set("email")} />
      </EduSheetSection>
    </div>
  );
}
