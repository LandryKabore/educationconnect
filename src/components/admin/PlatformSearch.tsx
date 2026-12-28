import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Building2, Mail, Search, UserRound, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { fetchAdminUsersPage } from "@/lib/scaleApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { cn, fromAuthEmail, fullName } from "@/lib/utils";
import { usePersonPanel } from "@/components/admin/PersonPanel";

const PER_GROUP = 4;
const MIN_CHARS = 2;

const PEOPLE: [string, string][] = [
  ["school_admin", "Administration"],
  ["teacher", "Enseignants"],
  ["student", "Élèves"],
  ["parent", "Parents"],
  ["super_admin", "Super admins"],
];

type Hit = { key: string; title: string; detail?: string; open: () => void };
type Group = { id: string; label: string; icon: React.ReactNode; total: number; hits: Hit[]; all?: () => void; failed?: boolean };

/** Search the whole platform (super admin): schools, people of every role, pending invitations. */
export function PlatformSearch({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const panel = usePersonPanel();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const q = useDebouncedValue(query, 250).trim();
  const searching = q.length >= MIN_CHARS;

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => setCursor(0), [q]);

  const { data, isFetching } = useQuery({
    queryKey: ["platform-search", q],
    enabled: searching,
    staleTime: 30_000,
    queryFn: async () => {
      // commas and parentheses would break the filter syntax of .or()
      const like = `%${q.replace(/[%_,()]/g, " ")}%`;
      const [schools, invites, ...people] = await Promise.allSettled([
        supabase.from("ecoles").select("id, name, city, code", { count: "exact" }).or(`name.ilike.${like},city.ilike.${like},code.ilike.${like}`).order("name").limit(PER_GROUP),
        supabase
          .from("invitations")
          .select("id, email, first_name, last_name, role, ecoles(name)", { count: "exact" })
          .is("accepted_at", null)
          .is("cancelled_at", null)
          .gt("expires_at", new Date().toISOString())
          .or(`email.ilike.${like},first_name.ilike.${like},last_name.ilike.${like}`)
          .order("created_at", { ascending: false })
          .limit(PER_GROUP),
        ...PEOPLE.map(([role]) => fetchAdminUsersPage({ role, search: q, limit: PER_GROUP })),
      ]);
      return { schools, invites, people };
    },
  });

  const go = (fn: () => void) => {
    onClose();
    fn();
  };

  const groups = useMemo<Group[]>(() => {
    if (!data) return [];
    const out: Group[] = [];
    if (data.schools.status === "fulfilled" && !data.schools.value.error) {
      const rows = (data.schools.value.data ?? []) as { id: string; name: string; city: string | null; code: string | null }[];
      if (rows.length)
        out.push({
          id: "ecoles",
          label: "Écoles",
          icon: <Building2 className="h-3.5 w-3.5" />,
          total: data.schools.value.count ?? rows.length,
          hits: rows.map((s) => ({ key: `e-${s.id}`, title: s.name, detail: [s.city, s.code].filter(Boolean).join(" · "), open: () => navigate(`/admin/ecoles/${s.id}`) })),
          all: () => navigate("/admin/ecoles"),
        });
    } else out.push({ id: "ecoles", label: "Écoles", icon: <Building2 className="h-3.5 w-3.5" />, total: 0, hits: [], failed: true });

    data.people.forEach((r, i) => {
      const [role, label] = PEOPLE[i];
      if (r.status === "rejected") {
        out.push({ id: role, label, icon: <UserRound className="h-3.5 w-3.5" />, total: 0, hits: [], failed: true });
        return;
      }
      const page = r.value;
      if (!page.rows.length) return;
      out.push({
        id: role,
        label,
        icon: <UserRound className="h-3.5 w-3.5" />,
        total: page.total,
        hits: page.rows.map((u) => ({
          key: `${role}-${u.id}`,
          title: fullName(u.first_name, u.last_name) || "Sans nom",
          detail: [u.schoolNames.join(", "), role === "student" ? u.className : null, u.email ? fromAuthEmail(u.email) : null].filter(Boolean).join(" · "),
          open: () => panel.open(u.id),
        })),
        all: () => navigate(`/admin/utilisateurs?role=${role}&q=${encodeURIComponent(q)}`),
      });
    });

    if (data.invites.status === "fulfilled" && !data.invites.value.error) {
      const rows = (data.invites.value.data ?? []) as unknown as { id: string; email: string; first_name: string; last_name: string; role: string; ecoles: { name: string } | null }[];
      if (rows.length)
        out.push({
          id: "invitations",
          label: "Invitations en attente",
          icon: <Mail className="h-3.5 w-3.5" />,
          total: data.invites.value.count ?? rows.length,
          hits: rows.map((v) => ({
            key: `i-${v.id}`,
            title: fullName(v.first_name, v.last_name) || v.email,
            detail: [v.email, v.ecoles?.name].filter(Boolean).join(" · "),
            open: () => navigate("/admin/invitations"),
          })),
          all: () => navigate("/admin/invitations"),
        });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, q]);

  const flat = useMemo(() => groups.flatMap((g) => g.hits), [groups]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flat.length) setCursor((c) => (c + 1) % flat.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flat.length) setCursor((c) => (c - 1 + flat.length) % flat.length);
    } else if (e.key === "Enter") {
      const hit = flat[cursor];
      if (hit) {
        e.preventDefault();
        go(hit.open);
      }
    }
  };

  const loading = searching && (isFetching || !data) && groups.length === 0;
  const empty = searching && !loading && groups.every((g) => g.hits.length === 0 && !g.failed);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-slate-900/50 p-3 pt-[8vh] backdrop-blur-sm sm:p-6 sm:pt-[10vh]"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Recherche sur la plateforme"
        onKeyDown={onKeyDown}
        className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl dark:border-[var(--border)] dark:bg-[var(--surface)]"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-[var(--border)]">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Chercher une école, une personne, une invitation…"
            aria-label="Rechercher sur la plateforme"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
          />
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-slate-400 hover:text-slate-700" aria-label="Fermer la recherche">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2" aria-live="polite">
          {!searching ? (
            <p className="px-3 py-6 text-center text-sm text-slate-500">Tapez au moins {MIN_CHARS} lettres : nom, e-mail, ville ou code d’école.</p>
          ) : loading ? (
            <p className="px-3 py-6 text-center text-sm text-slate-500">Recherche…</p>
          ) : empty ? (
            <p className="px-3 py-6 text-center text-sm text-slate-500">Aucun résultat pour « {q} ».</p>
          ) : (
            groups.map((g) => (
              <section key={g.id} className="mb-2 last:mb-0">
                <div className="flex items-center justify-between gap-2 px-2 pb-1 pt-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {g.icon}
                    {g.label}
                    {g.total > 0 ? ` (${g.total})` : ""}
                  </p>
                  {g.all && g.total > g.hits.length ? (
                    <button type="button" onClick={() => go(g.all!)} className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-300">
                      Voir tout →
                    </button>
                  ) : null}
                </div>
                {g.failed ? <p className="px-3 py-2 text-xs text-amber-700">Cette recherche a échoué. Réessayez dans un instant.</p> : null}
                <ul>
                  {g.hits.map((h) => {
                    const index = flat.indexOf(h);
                    return (
                      <li key={h.key}>
                        <button
                          type="button"
                          onMouseEnter={() => setCursor(index)}
                          onClick={() => go(h.open)}
                          className={cn(
                            "flex w-full flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3",
                            index === cursor ? "bg-brand-50 dark:bg-brand-900/30" : "hover:bg-slate-50 dark:hover:bg-[var(--surface-2)]",
                          )}
                        >
                          <span className="min-w-0 truncate font-medium text-slate-900 dark:text-slate-100">{h.title}</span>
                          {h.detail ? <span className="min-w-0 max-w-full truncate text-xs text-slate-500 sm:max-w-[60%]">{h.detail}</span> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>

        <p className="hidden border-t border-slate-100 px-3 py-2 text-[11px] text-slate-400 sm:block dark:border-[var(--border)]">
          ↑ ↓ pour choisir · Entrée pour ouvrir · Échap pour fermer
        </p>
      </div>
    </div>
  );
}
