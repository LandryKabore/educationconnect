import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { NotesPeriodTables } from "@/components/NotesPeriodTables";
import { NotesBoard } from "@/native/eleve/NotesBoard";
import { ScreenSkeleton } from "@/components/Skeleton";
import { QueryError } from "@/components/QueryError";
import { isNativeApp } from "@/lib/platform";
import { ParentChildScreen, useChildView } from "@/native/parent/child";
import { EmptyState, PageHeader } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useNotesPendingChanges } from "@/hooks/useNotesRealtime";
import { programmeToCoefMap } from "@/lib/averages";
import type { EvaluationType, GradeRow, Subject } from "@/lib/types";
import { fullName } from "@/lib/utils";
import { supabase } from "@/lib/supabase";

function EnfantNotesWeb() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { markSeen } = useNotesPendingChanges();

  useEffect(() => {
    if (id) markSeen(id);
  }, [id, markSeen]);

  const { data: link } = useQuery({
    queryKey: ["parent-link", user?.id, id],
    enabled: !!user?.id && !!id,
    queryFn: async () => {
      const { data } = await supabase
        .from("liens_parent_eleve")
        .select("*, profils:profils!liens_parent_eleve_student_id_fkey(*)")
        .eq("parent_id", user!.id)
        .eq("student_id", id!)
        .maybeSingle();
      return data;
    },
  });

  const child = (
    link as { profils?: { first_name: string; last_name: string } } | null
  )?.profils;

  const { data: enrollment } = useQuery({
    queryKey: ["enfant-inscription", id],
    enabled: !!id && !!link,
    queryFn: async () => {
      const { data } = await supabase
        .from("inscriptions")
        .select("class_section_id")
        .eq("student_id", id!)
        .eq("status", "active")
        .maybeSingle();
      return data as { class_section_id: string } | null;
    },
  });

  const { data: coefMap = {} } = useQuery({
    queryKey: ["programme-coefs", enrollment?.class_section_id],
    enabled: !!enrollment?.class_section_id,
    queryFn: async () => {
      const { data } = await supabase
        .from("programme_classe")
        .select("subject_id, coefficient")
        .eq("class_section_id", enrollment!.class_section_id);
      return programmeToCoefMap(data ?? []);
    },
  });

  const { data: grades = [], isLoading } = useQuery({
    queryKey: ["enfant-notes", id],
    enabled: !!id && !!link,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notes")
        .select("*, matieres(*), evaluations(type, title, eval_date)")
        .eq("student_id", id!)
        .order("period_label");
      if (error) throw error;
      return data as (GradeRow & {
        matieres: Subject;
        evaluations: {
          type: EvaluationType;
          title: string;
          eval_date: string | null;
        } | null;
      })[];
    },
  });

  if (!link && !isLoading) {
    return <EmptyState message="Accès non autorisé à cet élève." />;
  }

  return (
    <div>
      <Link
        to="/enfants"
        className="mb-4 inline-flex items-center gap-1 text-sm text-brand-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Retour aux enfants
      </Link>

      <PageHeader
        title={
          child
            ? `Notes — ${fullName(child.first_name, child.last_name)}`
            : "Notes"
        }
      />

      {isLoading ? (
        <p className="text-slate-500">Chargement…</p>
      ) : grades.length === 0 ? (
        <EmptyState message="Aucune note disponible." />
      ) : (
        <NotesPeriodTables
          grades={grades}
          coefficientBySubject={coefMap}
          showEvaluation
        />
      )}
    </div>
  );
}

/** Android: the iOS StudentGradesView for the chosen child (sticky child bar, « vous » tour). */
function EnfantNotesNative() {
  const child = useChildView()!;
  const id = child.id;
  const { markSeen } = useNotesPendingChanges();
  useEffect(() => {
    markSeen(id);
  }, [id, markSeen]);
  const { data: enrollment } = useQuery({
    queryKey: ["enfant-inscription-notes", id],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data } = await supabase
        .from("inscriptions")
        .select("class_section_id")
        .eq("student_id", id)
        .eq("status", "active")
        .maybeSingle();
      return data as { class_section_id: string } | null;
    },
  });
  const { data: coefMap = {} } = useQuery({
    queryKey: ["programme-coefs", enrollment?.class_section_id],
    enabled: !!enrollment?.class_section_id,
    queryFn: async () => {
      const { data } = await supabase
        .from("programme_classe")
        .select("subject_id, coefficient")
        .eq("class_section_id", enrollment!.class_section_id);
      return programmeToCoefMap(data ?? []);
    },
  });
  const { data: grades = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["enfant-notes", id],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notes")
        .select("*, matieres(*), evaluations(type, title, eval_date)")
        .eq("student_id", id)
        .order("period_label");
      if (error) throw error;
      return data as (GradeRow & {
        matieres: Subject;
        evaluations: { type: EvaluationType; title: string; eval_date: string | null } | null;
      })[];
    },
  });
  if (isLoading) return <ScreenSkeleton variant="cards" label="Chargement des notes…" />;
  if (isError) return <QueryError message="Impossible de charger les notes." onRetry={() => void refetch()} />;
  return <NotesBoard grades={grades} coefficientBySubject={coefMap} />;
}

export default function EnfantNotes() {
  return isNativeApp() ? (
    <ParentChildScreen page="notes">
      <EnfantNotesNative />
    </ParentChildScreen>
  ) : (
    <EnfantNotesWeb />
  );
}
