import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { BookText, CircleHelp, ClipboardList, Plus, Trash2 } from "lucide-react";
import { CompositionSessionModal } from "@/components/CompositionSessionModal";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { useAuth } from "@/contexts/AuthContext";
import { initialGradingPeriod } from "@/lib/gradingPeriod";
import { supabase } from "@/lib/supabase";
import type { Profile, Subject } from "@/lib/types";
import { cn, joinProfile } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { BannerButton, classColor, invalidateSchool, useSchoolAssignments, useSchoolClasses } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SUBTLE, SchoolBanner } from "./ui";

/** Android « Compositions » = iOS SchoolCompositionsView. Requêtes et formulaire = page web CompositionsEcole (CompositionSessionModal). */
const STEPS: CoachMarkStep[] = [
  { id: "co.new", icon: <Plus />, title: "Nouvelle composition", message: "Une session sur 2–3 jours pour une classe : chaque matière du programme devient une épreuve, avec son enseignant, sa date et son horaire." },
  { id: "co.list", icon: <BookText />, title: "Les sessions", message: "Par classe : la période, les dates et les épreuves. Pendant ces jours, les cours de la classe sont suspendus." },
  { id: "co.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const PERIODS = ["Trimestre 1", "Trimestre 2", "Trimestre 3"] as const;
type Paper = { id: string; session_id: string; eval_date: string | null; start_time: string | null; end_time: string | null; matieres: { name: string } | null };
type Session = { id: string; title: string; period_label: string; starts_on: string; ends_on: string; class_section_id: string; classes: { id: string; name: string } | null; papers: Paper[] };
const d = (iso: string | null, p: string) => {
  if (!iso) return "";
  try {
    return format(parseISO(iso.slice(0, 10)), p, { locale: fr });
  } catch {
    return iso;
  }
};
const hm = (t: string) => {
  const [h, m] = t.slice(0, 5).split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
};

export default function SchoolCompositionsNative() {
  const { schoolId, user } = useAuth();
  const qc = useQueryClient();
  const classesQ = useSchoolClasses();
  const classes = useMemo(() => classesQ.data ?? [], [classesQ.data]);
  const classIds = useMemo(() => classes.map((c) => c.id), [classes]);
  const assignmentsQ = useSchoolAssignments();
  const [classId, setClassId] = useState("");
  const [formClassId, setFormClassId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Session | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const subjects = useQuery({
    queryKey: ["matieres", schoolId],
    enabled: !!schoolId,
    queryFn: async () => ((await supabase.from("matieres").select("*").eq("school_id", schoolId!).order("name")).data ?? []) as Subject[],
  });
  const teachers = useQuery({
    queryKey: ["enseignants-profils", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data } = await supabase.from("roles_utilisateurs").select("user_id, profils(*)").eq("school_id", schoolId!).eq("role", "teacher").eq("active", true);
      return (data ?? []).map((r) => joinProfile<Profile>((r as { profils: unknown }).profils)).filter((p): p is Profile => !!p?.id);
    },
  });
  const sessionsQ = useQuery({
    queryKey: ["ecole-compositions", schoolId, classId, "ios"],
    enabled: !!schoolId && classIds.length > 0,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("composition_sessions").select("id, title, period_label, starts_on, ends_on, class_section_id, classes(id, name)").in("class_section_id", classId ? [classId] : classIds).order("starts_on", { ascending: false });
      if (e) throw e;
      const list = (data ?? []) as unknown as Omit<Session, "papers">[];
      if (!list.length) return [] as Session[];
      const { data: papers } = await supabase.from("evaluations").select("id, session_id, eval_date, start_time, end_time, matieres(name)").in("session_id", list.map((s) => s.id)).eq("type", "composition").order("eval_date", { ascending: true });
      const by = new Map<string, Paper[]>();
      for (const p of (papers ?? []) as unknown as Paper[]) by.set(p.session_id, [...(by.get(p.session_id) ?? []), p]);
      return list.map((s) => ({ ...s, papers: by.get(s.id) ?? [] }));
    },
  });
  const groups = useMemo(() => {
    const by = new Map<string, Session[]>();
    for (const s of sessionsQ.data ?? []) by.set(s.class_section_id, [...(by.get(s.class_section_id) ?? []), s]);
    const order = [...classIds.filter((id) => by.has(id)), ...[...by.keys()].filter((id) => !classIds.includes(id))];
    return order.map((id) => {
      const list = by.get(id)!.sort((a, b) => a.starts_on.localeCompare(b.starts_on));
      return { id, name: list[0]?.classes?.name ?? classes.find((c) => c.id === id)?.name ?? "Classe", sessions: list };
    });
  }, [sessionsQ.data, classIds, classes]);
  const ready = !classesQ.isLoading && (!classIds.length || !sessionsQ.isLoading);
  const tour = useTabTour("compositions-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const invalidate = () => invalidateSchool(qc, "ecole-compositions", "evaluations", "teacher-mes-devoirs", "teacher-home");
  const remove = async (s: Session) => {
    setBusyId(s.id);
    const { error: e1 } = await supabase.from("evaluations").delete().eq("session_id", s.id);
    const { error: e2 } = e1 ? { error: e1 } : await supabase.from("composition_sessions").delete().eq("id", s.id);
    setBusyId(null);
    setError(e2 ? e2.message || "Suppression impossible" : null);
    invalidate();
  };
  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Compositions" subtitle="Sessions multi-matières sur 2–3 jours — planifiées par l’administration." onHelp={tour.start} helpCoach="co.help">
        <BannerButton coach="co.new" icon={<Plus />} disabled={!classes.length} onClick={() => setFormClassId(classId || classes[0]?.id || null)}>
            Nouvelle composition
          </BannerButton>
      </SchoolBanner>
      <section className={cn(HOME_CARD, "flex items-center justify-between gap-3 px-4 py-2")}>
        <span className={cn("text-[15px]", INK)}>Classe</span>
        <select aria-label="Classe" value={classId} onChange={(e) => setClassId(e.target.value)} className="min-h-10 bg-transparent text-right text-[15px] font-semibold text-[#0f766e] dark:text-teal-300">
          <option value="">Toutes les classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </section>
      {error ? <p className="text-[15px] text-[#d4372e]">{error}</p> : null}
      {!groups.length ? (
        <p className={cn("py-6 text-center text-[15px]", MUTED)} {...coachTarget("co.list")}>
          Aucune composition pour cette sélection. Créez-en une pour une classe.
        </p>
      ) : (
        <div className="space-y-[18px]" {...coachTarget("co.list")}>
          {groups.map((g) => (
            <div key={g.id} className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ background: classColor(g.name) }} />
                <span className={cn("text-[17px] font-semibold", INK)}>{g.name}</span>
                <span className={cn("text-[12px]", MUTED)}>
                  {g.sessions.length} composition{g.sessions.length > 1 ? "s" : ""}
                </span>
              </div>
              {g.sessions.map((s) => (
                <section key={s.id} className={cn(HOME_CARD, "space-y-2 p-4")}>
                  <div className="flex items-center gap-1.5">
                    <span className={cn("min-w-0 flex-1 truncate text-[15px] font-semibold", INK)}>{s.title}</span>
                    <span className="text-[12px] font-bold text-[#047857] dark:text-emerald-300">Planifiée</span>
                  </div>
                  <p className={cn("text-[12px]", MUTED)}>
                    {s.period_label} · {d(s.starts_on, "d MMM")} – {d(s.ends_on, "d MMM yyyy")} · {s.papers.length} épreuve{s.papers.length !== 1 ? "s" : ""}
                  </p>
                  {s.papers.length ? (
                    <ul className="space-y-1">
                      {s.papers.map((p) => (
                        <li key={p.id} className="flex items-start gap-2 text-[12px]">
                          <ClipboardList className={cn("mt-0.5 h-3 w-3 shrink-0", SUBTLE)} />
                          <span>
                            <span className={cn("font-medium", INK)}>{p.matieres?.name ?? "Matière"}</span>
                            <span className={MUTED}>
                              {p.eval_date ? ` · ${d(p.eval_date, "EEE d MMM")}` : ""}
                              {p.start_time ? ` · ${hm(p.start_time)}${p.end_time ? ` – ${hm(p.end_time)}` : ""}` : ""}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <button type="button" disabled={busyId === s.id} onClick={() => setDeleting(s)} className="inline-flex min-h-9 items-center gap-1.5 text-[12px] font-semibold text-[#d4372e] disabled:opacity-50">
                    <Trash2 className="h-3.5 w-3.5" /> Supprimer
                  </button>
                </section>
              ))}
            </div>
          ))}
        </div>
      )}
      {formClassId && user && schoolId ? (
        <CompositionSessionModal
          open
          classId={formClassId}
          className={classes.find((c) => c.id === formClassId)?.name ?? "classe"}
          classes={classes.map((c) => ({ id: c.id, name: c.name }))}
          onClassIdChange={setFormClassId}
          schoolId={schoolId}
          userId={user.id}
          teachers={teachers.data ?? []}
          assignments={assignmentsQ.data ?? []}
          subjects={subjects.data ?? []}
          defaultPeriod={initialGradingPeriod(PERIODS)}
          onClose={() => setFormClassId(null)}
          onSaved={invalidate}
        />
      ) : null}
      <ConfirmPasswordDialog
        open={!!deleting}
        title={`Supprimer « ${deleting?.title ?? ""} » ?`}
        description="Cette composition et toutes ses épreuves seront définitivement retirées. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Supprimer la composition"
        onCancel={() => setDeleting(null)}
        onVerified={async () => {
          const s = deleting;
          setDeleting(null);
          if (s) await remove(s);
        }}
      />
      {tour.overlay}
    </div>
  );
}
