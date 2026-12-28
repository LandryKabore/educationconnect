import { SectionTabs } from "@/components/admin/SectionTabs";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { BellRing, Plus, Rocket, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { PageBanner } from "@/components/PageBanner";
import { Modal } from "@/components/Modal";
import { Button, Input, Label, Select, Textarea } from "@/components/ui";
import { APP_VERSION } from "@/lib/appInfo";
import { cn } from "@/lib/utils";
import { compareVersions, PLATFORM_LABEL, type ReleasePlatform, type ReleaseRow } from "@/lib/releases";

const square = "rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]";
const PLATFORMS: ReleasePlatform[] = ["web", "ios", "android", "windows", "mac"];

/** Super admin: publish a version of the app; people are told and asked to update. */
export default function Versions() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["app-releases", "all"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_releases").select("*").order("published_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ReleaseRow[];
    },
  });
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<ReleasePlatform>("web");
  const [version, setVersion] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [url, setUrl] = useState("");
  const [minVersion, setMinVersion] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [histTab, setHistTab] = useState<ReleasePlatform | "all">("all");
  const [openNotes, setOpenNotes] = useState<Set<string>>(() => new Set());
  const [toRemove, setToRemove] = useState<ReleaseRow | null>(null);

  const latest = (p: ReleasePlatform) =>
    rows.filter((r) => r.platform === p).sort((a, b) => compareVersions(b.version, a.version))[0];

  const start = (p: ReleasePlatform) => {
    setPlatform(p);
    setVersion(p === "web" ? APP_VERSION : "");
    setTitle("");
    setNotes("");
    setUrl("");
    setMinVersion("");
    setNotify(p === "web" || p === "ios");
    setStep("edit");
    setOpen(true);
  };

  const check = () => {
    if (!/^\d+(\.\d+){0,3}$/.test(version.trim())) return toast.error("Numéro de version : par exemple 1.3.0"), false;
    if (!title.trim()) return toast.error("Donnez un titre (ce que les gens verront)."), false;
    const prev = latest(platform);
    if (prev && compareVersions(version.trim(), prev.version) <= 0) return toast.error(`La dernière version ${PLATFORM_LABEL[platform]} est déjà la ${prev.version}.`), false;
    if (minVersion.trim() && !/^\d+(\.\d+){0,3}$/.test(minVersion.trim())) return toast.error("Version minimum : par exemple 1.1"), false;
    return true;
  };

  const publish = async () => {
    if (!check()) return;
    setBusy(true);
    const { error } = await supabase.from("app_releases").insert({
      platform,
      version: version.trim(),
      title: title.trim(),
      notes: notes.trim(),
      download_url: url.trim() || null,
      min_version: minVersion.trim() || null,
      notify,
      published_by: user?.id ?? null,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(notify ? "Version publiée — notification envoyée" : "Version publiée");
    setOpen(false);
    void qc.invalidateQueries({ queryKey: ["app-releases"] });
  };

  const remove = async (r: ReleaseRow) => {
    const { error } = await supabase.from("app_releases").delete().eq("id", r.id);
    if (error) return toast.error(error.message);
    toast.success(`Version ${PLATFORM_LABEL[r.platform]} ${r.version} retirée`);
    setToRemove(null);
    void qc.invalidateQueries({ queryKey: ["app-releases"] });
  };

  const history = rows.filter((r) => histTab === "all" || r.platform === histTab);
  const noteLines = (t: string) => t.split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);

  return (
    <div className="space-y-6">
      <PageBanner eyebrow="Plateforme"
        title="Versions de l’application"
        subtitle="Publiez une nouvelle version : les utilisateurs voient les nouveautés et sont invités à mettre à jour."
      />
      <SectionTabs group="plateforme" />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {PLATFORMS.map((p) => {
          const r = latest(p);
          return (
            <div key={p} className={`${square} p-4`}>
              <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{PLATFORM_LABEL[p]}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">{r?.version ?? "—"}</p>
              <p className="mt-1 line-clamp-2 text-xs text-slate-500">{r?.title ?? "Aucune version publiée"}</p>
              {r?.min_version ? <p className="mt-1 text-xs font-semibold text-amber-700">Minimum : {r.min_version}</p> : null}
              {r ? <p className="mt-1 text-xs text-slate-400">{format(new Date(r.published_at), "d MMM yyyy", { locale: fr })}</p> : null}
              {p === "web" && (!r || compareVersions(APP_VERSION, r.version) > 0) ? (
                <p className="mt-1 text-xs font-semibold text-sky-700">En ligne : {APP_VERSION}, pas encore annoncée</p>
              ) : null}
              <Button size="sm" variant="outline" className="mt-3 w-full rounded-md" onClick={() => start(p)}>
                <Plus className="h-4 w-4" /> Nouvelle version
              </Button>
            </div>
          );
        })}
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-brand-700">Historique</h2>
          <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
            {(["all", ...PLATFORMS] as const).map((p) => {
              const n = p === "all" ? rows.length : rows.filter((r) => r.platform === p).length;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setHistTab(p)}
                  className={cn("rounded px-3 py-1 text-sm font-medium transition", histTab === p ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300")}
                >
                  {p === "all" ? "Toutes" : PLATFORM_LABEL[p]}
                  <span className={cn("ml-1.5 text-xs", histTab === p ? "text-white/80" : "text-slate-400")}>{n}</span>
                </button>
              );
            })}
          </div>
        </div>
        {isLoading ? (
          <p className="text-sm text-slate-500">Chargement…</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-slate-500">Aucune version publiée ici.</p>
        ) : (
          <ul className={`${square} divide-y divide-slate-100 dark:divide-[var(--border)]`}>
            {history.map((r) => {
              const lines = noteLines(r.notes ?? "");
              const shownNotes = openNotes.has(r.id);
              return (
                <li key={r.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="w-28 shrink-0 rounded bg-brand-50 px-1.5 py-0.5 text-center text-xs font-bold text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100">
                      {PLATFORM_LABEL[r.platform]} {r.version}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-slate-900 dark:text-slate-50">{r.title}</span>
                    {r.notify ? (
                      <span className="flex items-center gap-1 text-xs text-brand-700">
                        <BellRing className="h-3.5 w-3.5" /> notifiée
                      </span>
                    ) : null}
                    {r.min_version ? <span className="text-xs font-semibold text-amber-700">obligatoire sous {r.min_version}</span> : null}
                    <span className="text-xs text-slate-400">{format(new Date(r.published_at), "d MMM yyyy HH:mm", { locale: fr })}</span>
                    {lines.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setOpenNotes((prev) => {
                            const next = new Set(prev);
                            if (next.has(r.id)) next.delete(r.id);
                            else next.add(r.id);
                            return next;
                          })
                        }
                        className="text-xs font-semibold text-brand-700 hover:underline"
                      >
                        {shownNotes ? "Masquer" : `${lines.length} nouveauté${lines.length > 1 ? "s" : ""}`}
                      </button>
                    ) : null}
                    <button type="button" onClick={() => setToRemove(r)} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label={`Retirer ${PLATFORM_LABEL[r.platform]} ${r.version}`} title="Retirer">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {shownNotes ? (
                    <ul className="mt-2 list-disc space-y-0.5 pl-36 text-sm text-slate-600 dark:text-slate-300">
                      {lines.map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {toRemove ? (
        <Modal open title={`Retirer la version ${PLATFORM_LABEL[toRemove.platform]} ${toRemove.version} ?`} onClose={() => setToRemove(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Elle disparaît de l’historique et n’est plus proposée en mise à jour
            {latest(toRemove.platform)?.id === toRemove.id ? " ; la version précédente redevient la dernière" : ""}. Une notification déjà envoyée ne peut pas être reprise.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setToRemove(null)}>
              Annuler
            </Button>
            <Button className="bg-rose-700 hover:bg-rose-800" onClick={() => void remove(toRemove)}>
              Retirer
            </Button>
          </div>
        </Modal>
      ) : null}

      <Modal open={open} title={step === "review" ? `Vérifier avant de publier · ${PLATFORM_LABEL[platform]} ${version.trim()}` : `Nouvelle version · ${PLATFORM_LABEL[platform]}`} onClose={() => (busy ? undefined : setOpen(false))} size="lg">
        {step === "review" ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">Voici ce que les utilisateurs verront :</p>
            <div className="rounded-md border border-brand-200 bg-brand-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
              <p className="text-xs font-bold uppercase tracking-wide text-brand-700">Nouveautés · version {version.trim()}</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-50">{title.trim()}</p>
              {noteLines(notes).length ? (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-slate-700 dark:text-slate-200">
                  {noteLines(notes).map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-slate-500">(pas de liste de nouveautés)</p>
              )}
            </div>
            <ul className="space-y-1.5 text-sm">
              <li>
                <span className="font-semibold">Notification :</span>{" "}
                {notify ? "oui, envoyée tout de suite à tous les utilisateurs de l’application iPhone — impossible à annuler" : "non"}
              </li>
              {platform !== "web" ? (
                <>
                  <li>
                    <span className="font-semibold">Lien :</span> {url.trim() || <span className="text-amber-700">aucun (les gens ne sauront pas où télécharger)</span>}
                  </li>
                  <li>
                    <span className="font-semibold">Obligatoire :</span>{" "}
                    {minVersion.trim() ? <span className="font-semibold text-amber-700">oui, pour toute version sous {minVersion.trim()}</span> : "non"}
                  </li>
                </>
              ) : null}
            </ul>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-[var(--border)]">
              <Button variant="outline" disabled={busy} onClick={() => setStep("edit")}>
                Modifier
              </Button>
              <Button onClick={() => void publish()} disabled={busy}>
                <Rocket className="h-4 w-4" /> {busy ? "Publication…" : notify ? "Publier et notifier" : "Publier"}
              </Button>
            </div>
          </div>
        ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="v-platform">Plateforme</Label>
              <Select id="v-platform" value={platform} onChange={(e) => setPlatform(e.target.value as ReleasePlatform)}>
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="v-version">Numéro de version</Label>
              <Input id="v-version" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.3.0" />
              {latest(platform) ? <p className="mt-1 text-xs text-slate-500">Actuelle : {latest(platform)!.version}</p> : null}
            </div>
          </div>
          <div>
            <Label htmlFor="v-title">Titre</Label>
            <Input id="v-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Ex. : Espace classe et notifications" />
          </div>
          <div>
            <Label htmlFor="v-notes">Nouveautés (une par ligne)</Label>
            <Textarea id="v-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={6} maxLength={4000} />
          </div>
          {platform !== "web" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="v-url">Lien de téléchargement</Label>
                <Input id="v-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={platform === "ios" ? "Lien App Store ou TestFlight" : "https://…"} />
              </div>
              <div>
                <Label htmlFor="v-min">Version minimum (facultatif)</Label>
                <Input id="v-min" value={minVersion} onChange={(e) => setMinVersion(e.target.value)} placeholder="Ex. : 1.1" />
                <p className="mt-1 text-xs text-slate-500">En dessous, la mise à jour est obligatoire.</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Sur le web, le site est déjà à jour : les onglets ouverts se mettent à jour d’eux-mêmes. Publier ici sert à annoncer les nouveautés.</p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="accent-brand-700" />
            Envoyer une notification à tous les utilisateurs de l’application iPhone
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="rounded-md" onClick={() => setOpen(false)}>Annuler</Button>
            <Button className="rounded-md" onClick={() => check() && setStep("review")}>
              Vérifier
            </Button>
          </div>
        </div>
        )}
      </Modal>
    </div>
  );
}
