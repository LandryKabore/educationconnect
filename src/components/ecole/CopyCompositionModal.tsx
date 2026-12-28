import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui";
import { levelLabel, levelOrder, parseClass } from "@/lib/programmeGrid";
import { cn } from "@/lib/utils";

type Session = { id: string; title: string; period_label: string; starts_on: string; ends_on: string; class_section_id: string };
type Paper = { subject_id: string; eval_date: string | null; start_time: string | null; end_time: string | null; max_score: number | null; matieres: { name: string } | null };
type Assignment = { teacher_id: string; class_section_id: string; subject_id: string };

/**
 * Copy one class's composition to other classes: same title, Trimestre, days and times for each
 * subject the target class has in its programme, with the target class's own teacher. A paper whose
 * subject is not in the class's programme, or has no teacher there, is left out and listed.
 * Classes that already have a composition with this title and Trimestre are not touched.
 */
export function CopyCompositionModal(props: {
  session: Session;
  sourceName: string;
  classes: { id: string; name: string; grade_level?: string | null }[];
  assignments: Assignment[];
  userId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { session, classes, assignments } = props;
  const levelOf = (c: { name: string; grade_level?: string | null }) => parseClass(c.name, c.grade_level ?? null)?.level ?? null;
  const sourceLevel = levelOf(classes.find((c) => c.id === session.class_section_id) ?? { name: props.sourceName });
  // classes that already have this composition (read here: the page may be filtered on one class)
  const { data: takenRows = [], isLoading: loadingTaken } = useQuery({
    queryKey: ["compo-copy-taken", session.title, session.period_label, classes.map((c) => c.id).join(",")],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("composition_sessions")
        .select("class_section_id")
        .eq("title", session.title)
        .eq("period_label", session.period_label)
        .in("class_section_id", classes.map((c) => c.id));
      if (error) throw error;
      return (data ?? []) as { class_section_id: string }[];
    },
  });
  const taken = useMemo(() => new Set(takenRows.map((r) => r.class_section_id)), [takenRows]);

  const { data: papers = [], isLoading: loadingPapers } = useQuery({
    queryKey: ["compo-copy-papers", session.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("evaluations")
        .select("subject_id, eval_date, start_time, end_time, max_score, matieres(name)")
        .eq("session_id", session.id);
      if (error) throw error;
      return (data ?? []) as unknown as Paper[];
    },
  });
  const targetIds = classes.filter((c) => !taken.has(c.id)).map((c) => c.id);
  const { data: programme = [] } = useQuery({
    queryKey: ["compo-copy-programme", targetIds.join(",")],
    enabled: targetIds.length > 0,
    queryFn: async () => {
      const out: { class_section_id: string; subject_id: string }[] = [];
      for (let f = 0; ; f += 1000) {
        const { data, error } = await supabase
          .from("programme_classe")
          .select("class_section_id, subject_id")
          .in("class_section_id", targetIds)
          .order("id")
          .range(f, f + 999);
        if (error) throw error;
        out.push(...((data ?? []) as { class_section_id: string; subject_id: string }[]));
        if (!data || data.length < 1000) return out;
      }
    },
  });
  const inProgramme = useMemo(() => new Set(programme.map((p) => `${p.class_section_id}|${p.subject_id}`)), [programme]);

  const groups = useMemo(() => {
    const out: { label: string; items: typeof classes }[] = [];
    const sorted = classes
      .filter((c) => c.id !== session.class_section_id)
      .map((c) => ({ c, level: levelOf(c) }))
      .sort((a, b) => levelOrder(a.level) - levelOrder(b.level) || a.c.name.localeCompare(b.c.name, "fr", { numeric: true }));
    for (const { c, level } of sorted) {
      const label = level ? levelLabel(level) : "Autres";
      if (out.length && out[out.length - 1].label === label) out[out.length - 1].items.push(c);
      else out.push({ label, items: [c] });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes, session.class_section_id]);

  const [pickedRaw, setPicked] = useState<Set<string> | null>(null);
  // by default: the same level, without this composition yet
  const picked = useMemo(
    () =>
      pickedRaw ??
      new Set(classes.filter((c) => c.id !== session.class_section_id && !taken.has(c.id) && sourceLevel && levelOf(c) === sourceLevel).map((c) => c.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pickedRaw, classes, taken, session.class_section_id, sourceLevel],
  );
  const [saving, setSaving] = useState(false);

  const plan = useMemo(() => {
    return classes
      .filter((c) => picked.has(c.id))
      .map((c) => {
        const rows: (Paper & { teacher_id: string })[] = [];
        const notTaught: string[] = [];
        const noTeacher: string[] = [];
        for (const p of papers) {
          const name = p.matieres?.name ?? "Matière";
          if (!inProgramme.has(`${c.id}|${p.subject_id}`)) {
            notTaught.push(name);
            continue;
          }
          const t = assignments.find((a) => a.class_section_id === c.id && a.subject_id === p.subject_id)?.teacher_id;
          if (!t) {
            noTeacher.push(name);
            continue;
          }
          rows.push({ ...p, teacher_id: t });
        }
        return { c, rows, notTaught, noTeacher };
      });
  }, [classes, picked, papers, inProgramme, assignments]);
  const total = plan.reduce((n, p) => n + p.rows.length, 0);

  const toggle = (ids: string[], on: boolean) =>
    setPicked(() => {
      const next = new Set(picked);
      for (const id of ids) (on ? next.add(id) : next.delete(id));
      return next;
    });

  const copy = async () => {
    setSaving(true);
    const now = new Date().toISOString();
    let made = 0;
    try {
      for (const p of plan) {
        if (!p.rows.length) continue;
        const { data: s, error } = await supabase
          .from("composition_sessions")
          .insert({
            class_section_id: p.c.id,
            period_label: session.period_label,
            title: session.title,
            starts_on: session.starts_on,
            ends_on: session.ends_on,
            created_by: props.userId,
          })
          .select("id")
          .single();
        if (error || !s) throw error ?? new Error("Création impossible");
        const { error: e2 } = await supabase.from("evaluations").insert(
          p.rows.map((r) => ({
            class_section_id: p.c.id,
            subject_id: r.subject_id,
            teacher_id: r.teacher_id,
            period_label: session.period_label,
            type: "composition" as const,
            title: `${session.title} — ${r.matieres?.name ?? "Matière"}`,
            max_score: r.max_score ?? 20,
            eval_date: r.eval_date,
            start_time: r.start_time,
            end_time: r.end_time,
            admin_confirmed: true,
            confirmed_at: now,
            confirmed_by: props.userId,
            session_id: s.id as string,
          })),
        );
        if (e2) {
          await supabase.from("composition_sessions").delete().eq("id", s.id);
          throw e2;
        }
        made += 1;
      }
      toast.success(`Composition copiée dans ${made} classe${made > 1 ? "s" : ""}`);
      props.onDone();
    } catch (err) {
      toast.error(`${made ? `${made} classe(s) faites, puis : ` : ""}${err instanceof Error ? err.message : "Copie impossible"}`);
      if (made) props.onDone();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open size="lg" title={`Copier « ${session.title} » de ${props.sourceName}`} onClose={saving ? () => {} : props.onClose}>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
        Mêmes jours et mêmes heures pour chaque matière, avec l’enseignant de chaque classe. Les classes qui ont déjà cette composition sont barrées.
      </p>
      {loadingPapers || loadingTaken ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : (
        <>
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border border-slate-200 p-2 dark:border-[var(--border)]">
            {groups.map((g) => {
              const free = g.items.filter((c) => !taken.has(c.id)).map((c) => c.id);
              const all = free.length > 0 && free.every((id) => picked.has(id));
              return (
                <div key={g.label} className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!free.length}
                    onClick={() => toggle(free, !all)}
                    className="w-20 shrink-0 text-left text-xs font-semibold uppercase text-slate-500 hover:text-brand-700 disabled:opacity-40"
                  >
                    {g.label}
                  </button>
                  {g.items.map((c) => {
                    const has = taken.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={has}
                        title={has ? "A déjà cette composition" : undefined}
                        onClick={() => toggle([c.id], !picked.has(c.id))}
                        className={cn(
                          "rounded border px-2 py-0.5 text-xs font-semibold",
                          has
                            ? "cursor-not-allowed border-slate-200 text-slate-300 line-through dark:border-[var(--border)]"
                            : picked.has(c.id)
                              ? "border-brand-700 bg-brand-700 text-white"
                              : "border-slate-300 text-slate-600 hover:border-brand-400 dark:text-slate-300",
                        )}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-slate-500">Touchez un niveau pour le cocher en entier</p>

          {plan.length > 0 ? (
            <div className="mt-4 rounded-md border border-slate-200 dark:border-[var(--border)]">
              <p className="border-b border-slate-200 px-3 py-2 text-sm font-semibold dark:border-[var(--border)]">
                {plan.length} classe{plan.length > 1 ? "s" : ""} · {total} épreuve{total > 1 ? "s" : ""}
              </p>
              <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto text-sm dark:divide-[var(--border)]">
                {plan.map((p) => (
                  <li key={p.c.id} className="px-3 py-1.5">
                    <span className="font-semibold">{p.c.name}</span>
                    <span className="text-slate-600 dark:text-slate-300"> · {p.rows.length} épreuve{p.rows.length > 1 ? "s" : ""}</span>
                    {p.noTeacher.length ? <span className="block text-xs text-amber-700">Pas d’enseignant pour : {p.noTeacher.join(", ")}</span> : null}
                    {p.notTaught.length ? <span className="block text-xs text-slate-500">Pas au programme : {p.notTaught.join(", ")}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={props.onClose}>
          Annuler
        </Button>
        <Button type="button" disabled={saving || total === 0} onClick={() => void copy()}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Copier dans {plan.filter((p) => p.rows.length).length} classe{plan.filter((p) => p.rows.length).length > 1 ? "s" : ""}
        </Button>
      </div>
    </Modal>
  );
}
