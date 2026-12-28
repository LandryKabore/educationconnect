import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Download,
  KeyRound,
  Lock,
  LockOpen,
  Mail,
  School,
  ShieldCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { AuditLogRow } from "@/lib/types";
import { cn, fullName } from "@/lib/utils";
import { Button, EmptyState } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";
import { SearchField } from "@/components/SearchField";
import { Modal } from "@/components/Modal";
import { DateRangeFilter, inDateRange, type DateRange } from "@/components/DateRangeFilter";

type Category = "comptes" | "eleves" | "invitations" | "ecoles";

const CATEGORY_LABEL: Record<Category, string> = {
  comptes: "Comptes",
  eleves: "Élèves",
  invitations: "Invitations",
  ecoles: "Écoles et abonnements",
};

/** How each recorded action reads. `who` is the target (a person, an invitation, a school). */
const ACTIONS: Record<string, { cat: Category; icon: LucideIcon; tone: string; text: (who: string) => string }> = {
  lock_user: { cat: "comptes", icon: Lock, tone: "bg-rose-50 text-rose-700", text: (w) => `a verrouillé le compte de ${w}` },
  unlock_user: { cat: "comptes", icon: LockOpen, tone: "bg-emerald-50 text-emerald-700", text: (w) => `a déverrouillé le compte de ${w}` },
  reset_password: { cat: "comptes", icon: KeyRound, tone: "bg-amber-50 text-amber-800", text: (w) => `a réinitialisé le mot de passe de ${w}` },
  force_password_change: { cat: "comptes", icon: KeyRound, tone: "bg-amber-50 text-amber-800", text: (w) => `a demandé à ${w} de changer de mot de passe` },
  recovery_link: { cat: "comptes", icon: KeyRound, tone: "bg-amber-50 text-amber-800", text: (w) => `a créé un lien de récupération pour ${w}` },
  create_user: { cat: "comptes", icon: UserPlus, tone: "bg-brand-50 text-brand-800", text: (w) => `a créé le compte de ${w}` },
  give_student_account: { cat: "comptes", icon: UserPlus, tone: "bg-brand-50 text-brand-800", text: (w) => `a donné un compte élève à ${w}` },
  make_student_family_managed: { cat: "comptes", icon: Users, tone: "bg-brand-50 text-brand-800", text: (w) => `a confié le compte de ${w} à sa famille` },
  student_exit: { cat: "eleves", icon: Users, tone: "bg-slate-100 text-slate-700", text: (w) => `a enregistré le départ de ${w}` },
  student_reinstate: { cat: "eleves", icon: Users, tone: "bg-emerald-50 text-emerald-700", text: (w) => `a réintégré ${w}` },
  family_accounts_level: { cat: "eleves", icon: Users, tone: "bg-slate-100 text-slate-700", text: (w) => `a changé le niveau des comptes famille de ${w}` },
  cancel_invite: { cat: "invitations", icon: Mail, tone: "bg-slate-100 text-slate-700", text: (w) => `a annulé l’invitation de ${w}` },
  remove_super_admin: { cat: "comptes", icon: ShieldCheck, tone: "bg-rose-50 text-rose-700", text: (w) => `a retiré l’accès super administrateur de ${w}` },
  restore_super_admin: { cat: "comptes", icon: ShieldCheck, tone: "bg-emerald-50 text-emerald-700", text: (w) => `a rendu l’accès super administrateur à ${w}` },
  update_billing: { cat: "ecoles", icon: School, tone: "bg-sky-50 text-sky-800", text: (w) => `a modifié l’abonnement de ${w}` },
  permission_modifiee: { cat: "ecoles", icon: ShieldCheck, tone: "bg-sky-50 text-sky-800", text: (w) => `a modifié les permissions de ${w}` },
  update_settings: { cat: "ecoles", icon: ShieldCheck, tone: "bg-sky-50 text-sky-800", text: () => "a modifié les paramètres de la plateforme" },
};
const UNKNOWN = { cat: "comptes" as Category, icon: ShieldCheck, tone: "bg-slate-100 text-slate-700", text: (w: string) => `action sur ${w}` };

const ROLE_FR: Record<string, string> = {
  super_admin: "Super admin",
  school_admin: "Administrateur d’école",
  teacher: "Enseignant",
  parent: "Parent",
  student: "Élève",
};
const MODULE_FR: Record<string, string> = { cahier_textes: "Cahier de textes" };
const LEVEL_FR: Record<string, string> = { consulter: "Consulter", modifier: "Modifier", aucun: "Aucun accès" };
const BILLING_FR: Record<string, string> = { trial: "Essai", active: "Actif", past_due: "Impayé", cancelled: "Annulé" };
const REASON_FR: Record<string, string> = { transfert: "Transfert", abandon: "Abandon", exclusion: "Exclusion" };

/** Readable label and value for each details key; school ids become school names. */
function detailRows(details: Record<string, unknown>, schools: Map<string, string>): [string, string][] {
  const out: [string, string][] = [];
  const dateFr = (v: unknown) => {
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  };
  for (const [k, v] of Object.entries(details)) {
    if (v === null || v === undefined || v === "") {
      if (k === "to") out.push(["Nouveau niveau", "aucun"]);
      continue;
    }
    const s = String(v);
    switch (k) {
      case "school_id":
        out.push(["École", schools.get(s) ?? "école inconnue"]);
        break;
      case "role":
        out.push(["Rôle", ROLE_FR[s] ?? s]);
        break;
      case "module":
        out.push(["Module", MODULE_FR[s] ?? s]);
        break;
      case "niveau":
        out.push(["Niveau", LEVEL_FR[s] ?? s]);
        break;
      case "plan":
        out.push(["Formule", s]);
        break;
      case "billing_status":
        out.push(["Statut", BILLING_FR[s] ?? s]);
        break;
      case "subscription_ends_at":
        out.push(["Fin d’abonnement", dateFr(v)]);
        break;
      case "left_at":
        out.push(["Date de départ", dateFr(v)]);
        break;
      case "reason":
        out.push(["Motif", REASON_FR[s] ?? s]);
        break;
      case "from":
        out.push(["Ancien niveau", s]);
        break;
      case "to":
        out.push(["Nouveau niveau", s]);
        break;
      case "restored_roles":
        out.push(["Rôles rétablis", s]);
        break;
      case "via":
        out.push(["Depuis", v === "gerer-identifiant" ? "Gestion des identifiants" : s]);
        break;
      case "app_name":
        out.push(["Nom de l’application", s]);
        break;
      case "support_email":
        out.push(["E-mail de support", s]);
        break;
      case "default_year_label":
        out.push(["Année scolaire par défaut", s]);
        break;
      case "updated_at":
        break;
      default:
        out.push([k, typeof v === "object" ? JSON.stringify(v) : s]);
    }
  }
  return out;
}

type Entry = AuditLogRow & {
  actorName: string;
  actorRole: string;
  target: string;
  schoolName: string | null;
  isTest: boolean;
};

const TEST_RE = /^test\b/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HIDE_KEY = "edufaso.admin.hideTests";

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Aujourd’hui";
  if (d.toDateString() === y.toDateString()) return "Hier";
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
const time = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export default function AdminAudit() {
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState<Category | "all">("all");
  const [actor, setActor] = useState("all");
  const [range, setRange] = useState<DateRange>({ from: "", to: "" });
  const [limit, setLimit] = useState(300);
  const [open, setOpen] = useState<Entry | null>(null);
  const [hideTests, setHideTests] = useState(() => localStorage.getItem(HIDE_KEY) !== "0");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-audit-logs", limit],
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      const logs = ((rows ?? []) as AuditLogRow[]).map((r) => ({ ...r, details: (r.details ?? {}) as Record<string, unknown> }));

      const userIds = new Set<string>();
      const inviteIds = new Set<string>();
      // one malformed id would make the database refuse the whole look-up, so only real ids are asked for
      const isId = (v: string | null): v is string => !!v && UUID_RE.test(v);
      for (const l of logs) {
        if (isId(l.actor_id)) userIds.add(l.actor_id);
        if (l.entity_type === "user" && isId(l.entity_id)) userIds.add(l.entity_id);
        if (l.entity_type === "invitation" && isId(l.entity_id)) inviteIds.add(l.entity_id);
      }
      const [{ data: people }, { data: roles }, { data: schools }, { data: invites }] = await Promise.all([
        userIds.size
          ? supabase.from("profils").select("id, first_name, last_name, email").in("id", [...userIds])
          : Promise.resolve({ data: [] }),
        userIds.size
          ? supabase.from("roles_utilisateurs").select("user_id, role, school_id").in("user_id", [...userIds]).eq("active", true)
          : Promise.resolve({ data: [] }),
        supabase.from("ecoles").select("id, name"),
        inviteIds.size
          ? supabase.from("invitations").select("id, email, first_name, last_name").in("id", [...inviteIds])
          : Promise.resolve({ data: [] }),
      ]);
      const personName = new Map(
        ((people ?? []) as { id: string; first_name: string | null; last_name: string | null; email: string | null }[]).map((p) => [
          p.id,
          fullName(p.first_name, p.last_name) || p.email || "compte supprimé",
        ]),
      );
      const schoolName = new Map(((schools ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name]));
      const roleOf = new Map<string, string>();
      for (const r of (roles ?? []) as { user_id: string; role: string; school_id: string | null }[]) {
        if (r.role === "super_admin") roleOf.set(r.user_id, "Super admin");
        else if (!roleOf.has(r.user_id) && r.role === "school_admin")
          roleOf.set(r.user_id, `Administration · ${schoolName.get(r.school_id ?? "") ?? "école"}`);
      }
      const inviteName = new Map(
        ((invites ?? []) as { id: string; email: string; first_name: string | null; last_name: string | null }[]).map((i) => [
          i.id,
          fullName(i.first_name, i.last_name) || i.email,
        ]),
      );

      const entries: Entry[] = logs.map((l) => {
        const sid = typeof l.details.school_id === "string" ? l.details.school_id : null;
        const isSchool = l.entity_type === "school" || l.entity_type === "ecole";
        const target =
          l.entity_type === "user"
            ? (personName.get(l.entity_id ?? "") ?? "quelqu’un (compte introuvable)")
            : l.entity_type === "invitation"
              ? (inviteName.get(l.entity_id ?? "") ?? "quelqu’un (invitation introuvable)")
              : isSchool
                ? (schoolName.get(l.entity_id ?? "") ?? "une école supprimée")
                : (l.entity_type ?? "—");
        const sName = isSchool ? (schoolName.get(l.entity_id ?? "") ?? null) : sid ? (schoolName.get(sid) ?? null) : null;
        return {
          ...l,
          actorName: l.actor_id ? (personName.get(l.actor_id) ?? "Compte introuvable") : "EduFaso (automatique)",
          actorRole: l.actor_id ? (roleOf.get(l.actor_id) ?? "") : "",
          target,
          schoolName: sName,
          isTest: TEST_RE.test(l.action) || l.entity_type === "test" || (sName ? TEST_RE.test(sName) : false),
        };
      });
      return { entries, schoolName };
    },
  });

  const entries = useMemo(() => data?.entries ?? [], [data]);
  const schoolNames = data?.schoolName ?? new Map<string, string>();
  const visible = useMemo(() => entries.filter((e) => !(hideTests && e.isTest)), [entries, hideTests]);

  const actors = useMemo(() => {
    const m = new Map<string, { name: string; role: string; n: number }>();
    for (const e of visible) {
      const k = e.actor_id ?? "system";
      const cur = m.get(k) ?? { name: e.actorName, role: e.actorRole, n: 0 };
      cur.n++;
      m.set(k, cur);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [visible]);

  const base = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visible.filter((e) => {
      if (actor !== "all" && (e.actor_id ?? "system") !== actor) return false;
      if (!inDateRange(range, e.created_at.slice(0, 10))) return false;
      if (!q) return true;
      const a = ACTIONS[e.action] ?? UNKNOWN;
      return [e.actorName, e.actorRole, e.target, e.schoolName ?? "", a.text(e.target), e.action].join(" ").toLowerCase().includes(q);
    });
  }, [visible, actor, range, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: base.length };
    for (const e of base) {
      const k = (ACTIONS[e.action] ?? UNKNOWN).cat;
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [base]);

  const shown = useMemo(() => (cat === "all" ? base : base.filter((e) => (ACTIONS[e.action] ?? UNKNOWN).cat === cat)), [base, cat]);

  const groups = useMemo(() => {
    const out: { day: string; items: Entry[] }[] = [];
    for (const e of shown) {
      const d = dayLabel(e.created_at);
      const last = out[out.length - 1];
      if (last && last.day === d) last.items.push(e);
      else out.push({ day: d, items: [e] });
    }
    return out;
  }, [shown]);

  const since = Date.now() - 7 * 86400_000;
  const week = visible.filter((e) => new Date(e.created_at).getTime() >= since).length;
  const today = visible.filter((e) => dayLabel(e.created_at) === "Aujourd’hui").length;

  const exportCsv = () => {
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      ["Date", "Heure", "Par", "Rôle", "Action", "Concerne", "École", "Détails"].map(cell).join(";"),
      ...shown.map((e) => {
        const a = ACTIONS[e.action] ?? UNKNOWN;
        return [
          new Date(e.created_at).toLocaleDateString("fr-FR"),
          time(e.created_at),
          e.actorName,
          e.actorRole,
          a.text(e.target),
          e.target,
          e.schoolName ?? "",
          detailRows(e.details, schoolNames)
            .map(([k, v]) => `${k} : ${v}`)
            .join(" · "),
        ]
          .map(cell)
          .join(";");
      }),
    ];
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `journal-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const tabs: (Category | "all")[] = ["all", "comptes", "eleves", "invitations", "ecoles"];

  return (
    <div>
      <PageBanner
        title="Journal d'audit"
        subtitle="Qui a fait quoi sur la plateforme : comptes, élèves, invitations, abonnements et permissions"
        stats={[
          { label: "Aujourd’hui", value: String(today) },
          { label: "7 derniers jours", value: String(week) },
          { label: "Personnes", value: String(actors.length), hint: "ayant agi" },
        ]}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setCat(t)}
              className={cn(
                "rounded px-3 py-1.5 text-sm font-medium transition",
                cat === t ? "bg-brand-700 text-white" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
              )}
            >
              {t === "all" ? "Tout" : CATEGORY_LABEL[t]}
              <span className={cn("ml-1.5 text-xs", cat === t ? "text-white/80" : "text-slate-400")}>{counts[t] ?? 0}</span>
            </button>
          ))}
        </div>
        <Button type="button" variant="outline" size="sm" className="ml-auto" disabled={!shown.length} onClick={exportCsv}>
          <Download className="mr-1.5 h-4 w-4" /> Exporter (CSV)
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField
          id="audit-search"
          value={search}
          onChange={setSearch}
          placeholder="Rechercher une personne, une école…"
          className="w-full sm:w-72"
        />
        <select
          aria-label="Par qui"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm dark:border-[var(--border)] dark:bg-[var(--surface)]"
        >
          <option value="all">Tout le monde</option>
          {actors.map(([id, a]) => (
            <option key={id} value={id}>
              {a.name}
              {a.role ? ` — ${a.role}` : ""} ({a.n})
            </option>
          ))}
        </select>
        <DateRangeFilter value={range} onChange={setRange} />
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={hideTests}
            onChange={(e) => {
              setHideTests(e.target.checked);
              localStorage.setItem(HIDE_KEY, e.target.checked ? "1" : "0");
            }}
          />
          Masquer les tests
        </label>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : shown.length === 0 ? (
        <EmptyState message="Aucune action pour ces filtres." />
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.day}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {g.day} <span className="font-normal text-slate-400">· {g.items.length}</span>
              </h2>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
                {g.items.map((e) => {
                  const a = ACTIONS[e.action] ?? UNKNOWN;
                  const Icon = a.icon;
                  const sub = [e.actorRole, e.schoolName && !e.actorRole.includes(e.schoolName) ? e.schoolName : null]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={e.id}>
                      <button
                        type="button"
                        onClick={() => setOpen(e)}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md", a.tone)}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm text-slate-800 dark:text-slate-100">
                            <span className="font-semibold">{e.actorName}</span> {a.text(e.target)}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500">{sub || CATEGORY_LABEL[a.cat]}</span>
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-slate-400">{time(e.created_at)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {entries.length >= limit ? (
            <div className="text-center">
              <Button type="button" variant="outline" onClick={() => setLimit((n) => n + 300)}>
                Charger plus ancien
              </Button>
            </div>
          ) : null}
        </div>
      )}

      {open ? (
        <Modal open title="Détail de l’action" onClose={() => setOpen(null)}>
          <div className="space-y-4 text-sm">
            <p className="text-slate-800 dark:text-slate-100">
              <span className="font-semibold">{open.actorName}</span> {(ACTIONS[open.action] ?? UNKNOWN).text(open.target)}.
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-md bg-slate-50 p-3 dark:bg-slate-900/40">
              <dt className="text-slate-500">Quand</dt>
              <dd>
                {new Date(open.created_at).toLocaleString("fr-FR", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </dd>
              <dt className="text-slate-500">Par</dt>
              <dd>
                {open.actorName}
                {open.actorRole ? <span className="text-slate-500"> · {open.actorRole}</span> : null}
              </dd>
              <dt className="text-slate-500">Concerne</dt>
              <dd>{open.target}</dd>
              {detailRows(open.details, schoolNames).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-slate-500">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <details className="text-xs text-slate-500">
              <summary className="cursor-pointer select-none">Données techniques</summary>
              <pre className="mt-2 overflow-x-auto rounded-md bg-slate-900 p-3 text-slate-100">
                {JSON.stringify(
                  { action: open.action, entity_type: open.entity_type, entity_id: open.entity_id, actor_id: open.actor_id, details: open.details },
                  null,
                  2,
                )}
              </pre>
            </details>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
