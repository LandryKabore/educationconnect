import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui";
import { findTimetableConflicts, type SlotLike } from "@/lib/timetableConflicts";
import { levelLabel, levelOrder, parseClass } from "@/lib/programmeGrid";
import { cn } from "@/lib/utils";

type Slot = SlotLike & { subject_id: string };
type Assignment = { teacher_id: string; class_section_id: string; subject_id: string };
type NewSlot = {
  class_section_id: string;
  subject_id: string;
  teacher_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: null;
};

/**
 * Copy one class's week to other classes: same subjects at the same times, each with the
 * teacher the target class has for that subject. A course whose teacher is busy at that time,
 * or that has no teacher in the target class, is left out and counted, to place by hand.
 */
export function CopyTimetableModal(props: {
  source: { id: string; name: string };
  classes: { id: string; name: string; grade_level?: string | null }[];
  slots: Slot[];
  assignments: Assignment[];
  subjectName: (id: string) => string;
  onClose: () => void;
  onCopy: (rows: NewSlot[]) => Promise<void>;
}) {
  const { source, classes, slots, assignments } = props;
  const sourceSlots = useMemo(() => slots.filter((s) => s.class_section_id === source.id), [slots, source.id]);
  const withSlots = useMemo(() => new Set(slots.map((s) => s.class_section_id)), [slots]);
  const levelOf = (c: { name: string; grade_level?: string | null }) => parseClass(c.name, c.grade_level ?? null)?.level ?? null;
  const sourceLevel = levelOf(classes.find((c) => c.id === source.id) ?? source);

  const groups = useMemo(() => {
    const out: { label: string; items: typeof classes }[] = [];
    const sorted = classes
      .filter((c) => c.id !== source.id)
      .map((c) => ({ c, level: levelOf(c) }))
      .sort((a, b) => levelOrder(a.level) - levelOrder(b.level) || a.c.name.localeCompare(b.c.name, "fr", { numeric: true }));
    for (const { c, level } of sorted) {
      const label = level ? levelLabel(level) : "Autres";
      if (out.length && out[out.length - 1].label === label) out[out.length - 1].items.push(c);
      else out.push({ label, items: [c] });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes, source.id]);

  // by default: the classes of the same level that have no timetable yet
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(classes.filter((c) => c.id !== source.id && !withSlots.has(c.id) && sourceLevel && levelOf(c) === sourceLevel).map((c) => c.id)),
  );
  const [saving, setSaving] = useState(false);

  const plan = useMemo(() => {
    const rows: NewSlot[] = [];
    const per = new Map<string, { copied: number; busy: string[]; noTeacher: Set<string> }>();
    const placed: SlotLike[] = [];
    for (const target of classes.filter((c) => picked.has(c.id))) {
      const r = { copied: 0, busy: [] as string[], noTeacher: new Set<string>() };
      for (const s of sourceSlots) {
        const teacher = assignments.find((a) => a.class_section_id === target.id && a.subject_id === s.subject_id)?.teacher_id;
        if (!teacher) {
          r.noTeacher.add(props.subjectName(s.subject_id));
          continue;
        }
        const candidate: SlotLike = {
          class_section_id: target.id,
          teacher_id: teacher,
          room: null,
          day_of_week: s.day_of_week,
          start_time: s.start_time.slice(0, 5),
          end_time: s.end_time.slice(0, 5),
        };
        if (findTimetableConflicts(candidate, [...slots, ...placed]).length) {
          r.busy.push(props.subjectName(s.subject_id));
          continue;
        }
        placed.push(candidate);
        rows.push({ ...candidate, subject_id: s.subject_id, teacher_id: teacher, room: null });
        r.copied += 1;
      }
      per.set(target.id, r);
    }
    return { rows, per };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, sourceSlots, slots, assignments, classes]);

  const toggle = (ids: string[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      for (const id of ids) (on ? next.add(id) : next.delete(id));
      return next;
    });

  const left = [...plan.per.values()].reduce((n, r) => n + r.busy.length + [...r.noTeacher].length, 0);

  return (
    <Modal open size="lg" title={`Copier l’emploi du temps de ${source.name}`} onClose={saving ? () => {} : props.onClose}>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
        Les {sourceSlots.length} cours de {source.name} sont recopiés aux mêmes heures, chacun avec l’enseignant de la classe
        pour cette matière (voir « Qui enseigne quoi »). Les classes qui ont déjà un emploi du temps ne sont pas modifiées.
      </p>

      <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border border-slate-200 p-2 dark:border-[var(--border)]">
        {groups.map((g) => {
          const free = g.items.filter((c) => !withSlots.has(c.id)).map((c) => c.id);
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
                const has = withSlots.has(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={has}
                    title={has ? "A déjà un emploi du temps" : undefined}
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
      <p className="mt-1 text-xs text-slate-500">Touchez un niveau pour le cocher en entier · barrées : ont déjà un emploi du temps</p>

      {picked.size > 0 ? (
        <div className="mt-4 rounded-md border border-slate-200 dark:border-[var(--border)]">
          <p className="border-b border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800 dark:border-[var(--border)] dark:text-slate-100">
            {plan.rows.length} cours copiés{left ? ` · ${left} à placer à la main` : ""}
          </p>
          <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto text-sm dark:divide-[var(--border)]">
            {classes
              .filter((c) => picked.has(c.id))
              .map((c) => {
                const r = plan.per.get(c.id);
                if (!r) return null;
                return (
                  <li key={c.id} className="px-3 py-1.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-50">{c.name}</span>
                    <span className="text-slate-600 dark:text-slate-300"> · {r.copied} cours</span>
                    {r.busy.length ? (
                      <span className="block text-xs text-amber-700">
                        Enseignant déjà pris à cette heure : {r.busy.join(", ")}
                      </span>
                    ) : null}
                    {r.noTeacher.size ? (
                      <span className="block text-xs text-amber-700">Pas d’enseignant dans cette classe pour : {[...r.noTeacher].join(", ")}</span>
                    ) : null}
                  </li>
                );
              })}
          </ul>
        </div>
      ) : null}

      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={props.onClose}>
          Annuler
        </Button>
        <Button
          type="button"
          disabled={saving || plan.rows.length === 0}
          onClick={async () => {
            setSaving(true);
            try {
              await props.onCopy(plan.rows);
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Copier {plan.rows.length} cours
        </Button>
      </div>
    </Modal>
  );
}
