import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { TimetableNative } from "@/components/TimetableNative";
import type { TimetableGridSlot } from "@/components/TimetableGrid";
import type { TimetableSlot } from "@/lib/types";
import { usePushFocus } from "@/native/common/push";
import { fetchCompositionSessions, isoDateOfWeekday } from "@/native/eleve/data";
import { compositionOf } from "./data";
import { EmptyNote, Spinner, go } from "./ui";

type SlotRow = TimetableSlot & { matieres: { name: string } | null; classes: { name: string } | null };

/**
 * Android « Emploi du temps » of the teacher = iOS TimetableView(mode: .teacher): lessons named and
 * coloured by class, weekly figures, tap on a lesson = lesson sheet, compositions replace the lessons
 * of the class that composes, PDF coloured by class. Notifications « edt » / « matin » open the day.
 */
export function TeacherTimetableNative({ slots, loading, onPdf, exporting }: { slots: SlotRow[]; loading: boolean; onPdf: () => void; exporting: boolean }) {
  const navigate = useNavigate();
  const classIds = useMemo(() => [...new Set(slots.map((s) => s.class_section_id))].sort(), [slots]);
  const { data: compositions = {} } = useQuery({
    queryKey: ["enseignant", "edt-compos", classIds.join(",")],
    enabled: classIds.length > 0,
    queryFn: async () => Object.fromEntries(await Promise.all(classIds.map(async (c) => [c, await fetchCompositionSessions(c).catch(() => [])] as const))),
  });
  const [changed, setChanged] = useState<string[]>([]);
  const [focusDay, setFocusDay] = useState<number | null>(null);
  usePushFocus(["edt", "matin"], !loading, (f) => {
    const ids = f.refs.map((r) => /^edt-t(?:-new)?:(.+)$/.exec(r)?.[1]).filter((x): x is string => !!x);
    if (ids.length > 0) setChanged(ids);
    const slot = slots.find((s) => ids.includes(s.id));
    if (slot) setFocusDay(slot.day_of_week);
    return null;
  });

  const grid: TimetableGridSlot[] = useMemo(() => {
    const out: TimetableGridSlot[] = [];
    for (const s of slots) {
      // this week: a class that composes has its papers instead of its lessons
      if (compositionOf(s.class_section_id, isoDateOfWeekday(s.day_of_week), compositions)) continue;
      out.push({ id: s.id, day_of_week: s.day_of_week, start_time: s.start_time, end_time: s.end_time, subjectName: s.classes?.name ?? "Classe", teacherName: s.matieres?.name ?? "Cours", room: null });
    }
    for (const [classId, sessions] of Object.entries(compositions)) {
      const className = slots.find((s) => s.class_section_id === classId)?.classes?.name ?? "Classe";
      for (let day = 1; day <= 6; day++) {
        const iso = isoDateOfWeekday(day);
        const session = compositionOf(classId, iso, compositions);
        if (!session) continue;
        for (const p of session.papers) {
          if ((p.eval_date ?? "").slice(0, 10) !== iso || !p.start_time || !p.end_time) continue;
          out.push({ id: `compo-${classId}-${p.id}`, day_of_week: day, start_time: p.start_time, end_time: p.end_time, subjectName: p.matieres?.name ?? "Épreuve", teacherName: `Composition · ${className}`, room: null });
        }
      }
      void sessions;
    }
    return out;
  }, [slots, compositions]);

  if (loading) return <Spinner />;
  if (slots.length === 0) return <EmptyNote text="Aucun créneau planifié pour vous. L’administration peut vous affecter des cours dans l’emploi du temps." />;
  return (
    <TimetableNative
      slots={grid}
      changedIds={changed}
      onPdf={onPdf}
      exporting={exporting}
      teacher={{
        focusDay,
        onOpen: (slotId, iso) => {
          if (!slotId.startsWith("compo-")) navigate(go.lesson(slotId, iso));
        },
      }}
    />
  );
}
