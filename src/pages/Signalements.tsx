import { SectionTabs } from "@/components/admin/SectionTabs";
import { usePersonPanel } from "@/components/admin/PersonPanel";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { ROLE_LABELS, type AppRole } from "@/lib/types";
import { cn, fullName } from "@/lib/utils";
import { SearchField } from "@/components/SearchField";
import { Badge, Button, Card, EmptyState, Select, Textarea } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";

type Status = "nouveau" | "vu" | "en_cours" | "resolu";

type Row = {
  id: string;
  created_at: string;
  role: string | null;
  route: string | null;
  app_version: string | null;
  platform: string | null;
  online: boolean | null;
  viewport: string | null;
  user_agent: string | null;
  error_messages: string[] | null;
  message: string;
  status: Status;
  admin_note: string | null;
  handled_at: string | null;
  user_id: string;
  school_id: string | null;
  auteur: { first_name: string | null; last_name: string | null } | null;
  ecole: { name: string | null } | null;
};

const STATUS_LABEL: Record<Status, string> = {
  nouveau: "Nouveau",
  vu: "Vu",
  en_cours: "En cours",
  resolu: "Résolu",
};
const STATUS_TONE: Record<Status, "danger" | "info" | "warning" | "success"> = {
  nouveau: "danger",
  vu: "info",
  en_cours: "warning",
  resolu: "success",
};

function when(iso: string) {
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

type Tab = "ouverts" | Status | "tous";
const TABS: [Tab, string][] = [
  ["ouverts", "À traiter"],
  ["nouveau", "Nouveaux"],
  ["en_cours", "En cours"],
  ["resolu", "Résolus"],
  ["tous", "Tous"],
];
const DOT: Record<Status, string> = {
  nouveau: "bg-rose-500",
  vu: "bg-sky-500",
  en_cours: "bg-amber-500",
  resolu: "bg-brand-500",
};

function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "à l’instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.round(h / 24);
  return d < 30 ? `il y a ${d} j` : new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

/** Reports sent with « Signaler un problème ». School admins see their school, super admins see all. */
export default function Signalements() {
  const { role, supportSchoolId } = useAuth();
  const isSuper = role === "super_admin";
  const platform = isSuper && !supportSchoolId;
  const [tab, setTab] = useState<Tab>("ouverts");
  const [search, setSearch] = useState("");
  const [schoolF, setSchoolF] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ["signalements", "admin"],
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await supabase
        .from("signalements")
        .select(
          "id, created_at, role, route, app_version, platform, online, viewport, user_agent, error_messages, message, status, admin_note, handled_at, user_id, school_id, " +
            "auteur:profils!signalements_user_id_fkey(first_name, last_name), ecole:ecoles(name)",
        )
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });

  const schools = useMemo(() => [...new Set(rows.map((r) => r.ecole?.name).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  const narrowed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!schoolF || r.ecole?.name === schoolF) &&
        (!q || `${r.message} ${fullName(r.auteur?.first_name, r.auteur?.last_name)} ${r.ecole?.name ?? ""} ${r.route ?? ""}`.toLowerCase().includes(q)),
    );
  }, [rows, search, schoolF]);
  const inTab = (r: Row, t: Tab) => (t === "tous" ? true : t === "ouverts" ? r.status !== "resolu" : t === "en_cours" ? r.status === "en_cours" || r.status === "vu" : r.status === t);
  const shown = narrowed.filter((r) => inTab(r, tab));
  const count = (t: Tab) => narrowed.filter((r) => inTab(r, t)).length;
  const open = shown.find((r) => r.id === openId) ?? shown[0] ?? null;

  return (
    <div>
      <PageBanner eyebrow={platform ? "Plateforme" : undefined}
        title="Signalements"
        subtitle={
          isSuper
            ? "Problèmes signalés par les utilisateurs de toutes les écoles."
            : "Problèmes signalés par les utilisateurs de votre école."
        }
        stats={[
          { label: "Nouveaux", value: String(rows.filter((r) => r.status === "nouveau").length) },
          { label: "En cours", value: String(rows.filter((r) => r.status === "en_cours" || r.status === "vu").length) },
          { label: "Résolus", value: String(rows.filter((r) => r.status === "resolu").length) },
        ]}
      />
      {platform ? <SectionTabs group="plateforme" /> : null}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                setOpenId(null);
              }}
              className={cn(
                "rounded px-3 py-1.5 text-sm font-medium transition",
                tab === key ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300",
              )}
            >
              {label}
              <span className={cn("ml-1.5 text-xs", tab === key ? "text-white/80" : key === "nouveau" && count(key) > 0 ? "rounded bg-rose-500 px-1.5 py-0.5 font-bold text-white" : "text-slate-400")}>
                {count(key)}
              </span>
            </button>
          ))}
        </div>
        {isSuper && schools.length > 1 ? (
          <Select aria-label="École" value={schoolF} onChange={(e) => setSchoolF(e.target.value)} className="h-10 w-auto min-w-48">
            <option value="">Toutes les écoles</option>
            {schools.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </Select>
        ) : null}
        <SearchField id="signalements-search" value={search} onChange={setSearch} placeholder="Message, personne, page…" className="min-w-56 flex-1 lg:max-w-sm" />
      </div>

      {isLoading ? (
        <p className="text-slate-500">Chargement…</p>
      ) : error ? (
        <p className="text-red-600">Impossible de charger les signalements.</p>
      ) : shown.length === 0 ? (
        <EmptyState message={tab === "ouverts" ? "Rien à traiter : aucun signalement ouvert." : "Aucun signalement dans cette liste."} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <ul className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
            {shown.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(r.id)}
                  className={cn(
                    "flex w-full gap-3 px-3 py-3 text-left transition",
                    open?.id === r.id ? "bg-brand-50 dark:bg-emerald-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-900/40",
                  )}
                >
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", DOT[r.status])} aria-label={STATUS_LABEL[r.status]} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cn("truncate text-sm text-slate-900 dark:text-slate-50", r.status === "nouveau" ? "font-bold" : "font-semibold")}>
                        {fullName(r.auteur?.first_name, r.auteur?.last_name)}
                      </span>
                      <span className="shrink-0 text-xs text-slate-500">{ago(r.created_at)}</span>
                    </span>
                    {isSuper && r.ecole?.name ? <span className="block truncate text-xs text-slate-500">{r.ecole.name}</span> : null}
                    <span className="mt-0.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{r.message}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {open ? <ReportCard key={open.id} row={open} showSchool={isSuper} platform={platform} /> : null}
        </div>
      )}
    </div>
  );
}

function ReportCard({ row, showSchool, platform }: { row: Row; showSchool: boolean; platform: boolean }) {
  const panel = usePersonPanel();
  const qc = useQueryClient();
  const [note, setNote] = useState(row.admin_note ?? "");
  const [details, setDetails] = useState(false);
  const errors = Array.isArray(row.error_messages) ? row.error_messages : [];
  const noteDirty = note.trim() !== (row.admin_note ?? "");

  const save = useMutation({
    mutationFn: async (patch: { status?: Status; admin_note?: string | null }) => {
      const { error } = await supabase.from("signalements").update(patch).eq("id", row.id);
      if (error) throw error;
      return patch;
    },
    onSuccess: (patch) => {
      toast.success(patch.status ? `Marqué « ${STATUS_LABEL[patch.status]} »` : "Note enregistrée");
      void qc.invalidateQueries({ queryKey: ["signalements"] });
    },
    onError: (e: Error) => toast.error(e.message || "Mise à jour impossible"),
  });

  return (
    <Card data-tour="report-detail" className="space-y-4 p-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge>
          {platform ? (
            <button type="button" onClick={() => panel.open(row.user_id)} className="text-base font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-100">
              {fullName(row.auteur?.first_name, row.auteur?.last_name)}
            </button>
          ) : (
            <span className="text-base font-semibold text-slate-900 dark:text-slate-100">{fullName(row.auteur?.first_name, row.auteur?.last_name)}</span>
          )}
        </div>
        <p className="mt-1 text-sm text-slate-500">
          {row.role ? (ROLE_LABELS[row.role as AppRole] ?? row.role) : "rôle inconnu"}
          {showSchool && row.ecole?.name ? (
            <>
              {" · "}
              {platform && row.school_id ? (
                <Link to={`/admin/ecoles/${row.school_id}`} className="font-medium text-brand-700 hover:underline">
                  {row.ecole.name}
                </Link>
              ) : (
                row.ecole.name
              )}
            </>
          ) : null}{" "}
          · {when(row.created_at)}
        </p>
      </div>

      <p className="whitespace-pre-wrap rounded-md bg-slate-50 p-4 text-sm leading-relaxed text-slate-800 dark:bg-slate-900/40 dark:text-slate-200">{row.message}</p>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {[
          ["Page", row.route ?? "?"],
          ["Version", row.app_version ?? "?"],
          ["Appareil", row.platform ?? "?"],
          ["Connexion", row.online === null ? "Inconnue" : row.online ? "En ligne" : "Hors ligne"],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-slate-500">{k}</dt>
            <dd className="truncate font-medium text-slate-800 dark:text-slate-100" title={v}>
              {v}
            </dd>
          </div>
        ))}
      </dl>

      {errors.length > 0 || row.user_agent ? (
        <div>
          <button type="button" className="text-sm font-medium text-brand-700 hover:underline" onClick={() => setDetails((v) => !v)}>
            {details ? "Masquer les détails techniques" : `Détails techniques${errors.length ? ` · ${errors.length} erreur${errors.length > 1 ? "s" : ""}` : ""}`}
          </button>
          {details ? (
            <div className="mt-2 rounded-md bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
              {row.viewport ? <p>Écran : {row.viewport}</p> : null}
              {row.user_agent ? <p className="break-all">Navigateur : {row.user_agent}</p> : null}
              {errors.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  {errors.map((m, i) => (
                    <li key={i} className="break-words font-mono">
                      {String(m)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="border-t border-slate-100 pt-4 dark:border-[var(--border)]">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Statut</p>
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 p-1 dark:border-[var(--border)]">
          {(Object.keys(STATUS_LABEL) as Status[]).map((st) => (
            <button
              key={st}
              type="button"
              disabled={save.isPending || row.status === st}
              onClick={() => save.mutate({ status: st })}
              className={cn(
                "flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium transition",
                row.status === st ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 disabled:opacity-50 dark:text-slate-300",
              )}
            >
              <span className={cn("h-2 w-2 rounded-full", DOT[st])} />
              {STATUS_LABEL[st]}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Note interne</p>
        <Textarea
          rows={3}
          maxLength={1000}
          placeholder="Ce que vous avez fait ou trouvé (visible seulement par les administrateurs)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {noteDirty ? (
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setNote(row.admin_note ?? "")}>
              Annuler
            </Button>
            <Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate({ admin_note: note.trim() || null })}>
              {save.isPending ? "Enregistrement…" : "Enregistrer la note"}
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
