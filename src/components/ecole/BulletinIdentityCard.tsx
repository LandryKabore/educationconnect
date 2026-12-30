import { useEffect, useRef, useState } from "react";
import { FileText, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { schoolLogoUrl } from "@/lib/schoolLogo";
import type { School } from "@/lib/types";
import { Button, Card, Input, Label } from "@/components/ui";

const TITLES = ["Le Directeur", "La Directrice", "Le Principal", "La Principale", "Le Proviseur", "La Proviseure", "Le Chef d’établissement"];

/** Shrinks a picked image to at most 600 px, as PNG (keeps the transparency of a logo). */
async function toLogoPng(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Image illisible"))), "image/png"));
}

/**
 * « Sur le bulletin »: what the school prints on its bulletins besides its name and contact —
 * its logo, the head of school (title and name, at the signature), the line under the ministry —
 * with a preview of the bulletin's header and signature.
 */
export function BulletinIdentityCard({ school }: { school: School }) {
  const { refreshProfile } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [headTitle, setHeadTitle] = useState("");
  const [headName, setHeadName] = useState("");
  const [area, setArea] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    setHeadTitle(school.head_title ?? "");
    setHeadName(school.head_name ?? "");
    setArea(school.admin_area ?? "");
  }, [school.head_title, school.head_name, school.admin_area]);

  const dirty = headTitle.trim() !== (school.head_title ?? "") || headName.trim() !== (school.head_name ?? "") || area.trim() !== (school.admin_area ?? "");
  const logo = school.logo_path ? `${schoolLogoUrl(school.logo_path)}?v=${version}` : `${import.meta.env.BASE_URL || "/"}edufaso-logo-tight.png`;

  const save = async () => {
    setSaving(true);
    const { error } = await supabase
      .from("ecoles")
      .update({ head_title: headTitle.trim() || null, head_name: headName.trim() || null, admin_area: area.trim() || null })
      .eq("id", school.id);
    setSaving(false);
    if (error) return void toast.error(error.message || "Impossible d’enregistrer");
    toast.success("Bulletin mis à jour");
    await refreshProfile();
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return void toast.error("Choisissez une image (PNG ou JPEG)");
    setUploading(true);
    try {
      const png = await toLogoPng(file);
      const path = `${school.id}/logo.png`;
      const { error } = await supabase.storage.from("school-logos").upload(path, png, { contentType: "image/png", upsert: true });
      if (error) throw error;
      const { error: e2 } = await supabase.from("ecoles").update({ logo_path: path }).eq("id", school.id);
      if (e2) throw e2;
      setVersion(Date.now());
      toast.success("Logo enregistré : il figure sur les prochains bulletins");
      await refreshProfile();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Envoi impossible");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeLogo = async () => {
    if (!school.logo_path) return;
    setUploading(true);
    await supabase.storage.from("school-logos").remove([school.logo_path]);
    const { error } = await supabase.from("ecoles").update({ logo_path: null }).eq("id", school.id);
    setUploading(false);
    if (error) return void toast.error(error.message || "Impossible de retirer le logo");
    toast.success("Logo retiré : le logo EduFaso sera imprimé");
    await refreshProfile();
  };

  const place = [school.address, school.city].filter(Boolean).join(", ");
  const coords = [place || null, school.phone ? `Tél. ${school.phone}` : null, school.email || null].filter(Boolean).join("  ·  ");

  return (
    <Card data-tour="settings-bulletin" className="p-0">
      <div className="flex items-center gap-3 border-b border-slate-100 p-6 dark:border-[var(--border)]">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300">
          <FileText className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-slate-900 dark:text-slate-50">Sur le bulletin</h2>
          <p className="text-xs text-slate-500">Logo, signature et en-tête : l’aperçu montre le haut et le bas de chaque bulletin.</p>
        </div>
      </div>

      <div className="grid gap-6 p-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div data-tour="settings-logo">
            <Label>Logo de l’école</Label>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white p-1 dark:border-slate-700">
                <img src={logo} alt="" className="max-h-full max-w-full object-contain" />
              </span>
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
                <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  <ImagePlus className="h-3.5 w-3.5" />
                  {uploading ? "Envoi…" : school.logo_path ? "Changer" : "Ajouter le logo"}
                </Button>
                {school.logo_path ? (
                  <Button type="button" size="sm" variant="ghost" disabled={uploading} className="text-red-600 hover:bg-red-50" onClick={() => void removeLogo()}>
                    <Trash2 className="h-3.5 w-3.5" />
                    Retirer
                  </Button>
                ) : null}
              </div>
            </div>
            {!school.logo_path ? <p className="mt-1 text-xs text-slate-500">Sans logo, celui d’EduFaso est imprimé.</p> : null}
          </div>
          <div data-tour="settings-head">
            <Label htmlFor="bul-titre">Au-dessus de la signature</Label>
            <Input id="bul-titre" list="bul-titres" value={headTitle} onChange={(e) => setHeadTitle(e.target.value)} placeholder="Le Chef d’établissement" maxLength={40} />
            <datalist id="bul-titres">
              {TITLES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div>
            <Label htmlFor="bul-nom">Nom du chef d’établissement</Label>
            <Input id="bul-nom" value={headName} onChange={(e) => setHeadName(e.target.value)} placeholder="ex. M. Issa Ouédraogo" maxLength={80} />
          </div>
          <div>
            <Label htmlFor="bul-zone">Sous le ministère</Label>
            <Input id="bul-zone" value={area} onChange={(e) => setArea(e.target.value)} placeholder="ex. Direction régionale du Centre" maxLength={120} />
          </div>
          <div className="flex items-center gap-3">
            <Button data-tour="settings-bulletin-save" type="button" onClick={() => void save()} disabled={!dirty || saving}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
            {dirty ? <span className="text-sm text-amber-700">Modifications non enregistrées</span> : null}
          </div>
        </div>

        {/* preview, drawn like the PDF */}
        <div data-tour="settings-preview" aria-label="Aperçu du bulletin" className="rounded-md border border-slate-200 bg-white p-4 font-sans text-slate-900 shadow-sm dark:border-slate-700">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold tracking-[0.2em]">BURKINA FASO</p>
              <p className="text-[9px] italic text-slate-700">La Patrie ou la Mort, Nous Vaincrons</p>
            </div>
            <img src={logo} alt="" className="h-10 w-10 object-contain" />
            <div className="text-right text-[8px] font-bold leading-tight tracking-wide">
              <p>MINISTÈRE DE L’ÉDUCATION NATIONALE,</p>
              <p>DE L’ALPHABÉTISATION ET DE LA PROMOTION</p>
              <p>DES LANGUES NATIONALES</p>
              {area.trim() ? <p className="mt-0.5 font-normal text-slate-700">{area.trim()}</p> : null}
            </div>
          </div>
          <div className="my-2 border-t-2 border-slate-900" />
          <p className="text-center text-xs font-bold tracking-[0.2em]">{(school.name || "École").toUpperCase()}</p>
          {coords ? <p className="text-center text-[9px] text-slate-600">{coords}</p> : null}
          <p className="mt-2 text-center text-[11px] font-bold tracking-[0.25em]">BULLETIN DU 1ᵉʳ TRIMESTRE</p>
          <div className="my-3 h-10 rounded-sm bg-slate-100" aria-hidden />
          <div className="flex justify-end">
            <div className="w-40 text-center">
              <p className="text-[8px] tracking-[0.2em] text-slate-600">{(headTitle.trim() || "Le Chef d’établissement").toUpperCase()}</p>
              <div className="mt-6 border-t border-slate-400" />
              <p className={headName.trim() ? "text-[9px] font-bold" : "text-[8px] text-slate-500"}>{headName.trim() || "Signature et cachet"}</p>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
