import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, CheckSquare, CircleHelp, List, ListFilter, Square, X } from "lucide-react";
import { format, subDays } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { JUSTIFICATION_REASONS } from "@/lib/attendance";
import { supabase } from "@/lib/supabase";
import { cn, personName } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { InputRow, Tag, useSchoolClasses, useSchoolSubjects, type Opt } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner, plural } from "./ui";

/** Android « Présences » = iOS SchoolAttendanceView: période, classe, matière, statut; KPI; justifier (en lot). */
const STEPS: CoachMarkStep[] = [
  { id: "pe.filters", icon: <ListFilter />, title: "Filtres", message: "Choisissez la période, la classe, la matière et le statut. Par défaut : les absences à justifier des 30 derniers jours." },
  { id: "pe.kpi", icon: <BarChart3 />, title: "Sur la période", message: "Le taux de présence, les absences à justifier, les retards et les absences déjà justifiées." },
  { id: "pe.list", icon: <List />, title: "Justifier", message: "« Justifier » une absence avec son motif, ou « Sélectionner » pour en justifier plusieurs d’un coup." },
  { id: "pe.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type Status = "absent" | "late" | "excused" | "exceptions" | "all";
const STATUSES: { value: Status; label: string }[] = [
  { value: "absent", label: "À justifier" },
  { value: "late", label: "Retards" },
  { value: "excused", label: "Justifiées" },
  { value: "exceptions", label: "Toutes les absences et retards" },
  { value: "all", label: "Tout, présents compris" },
];
type Row = { id: string; date: string; status: string; note: string | null; profils: { first_name: string | null; last_name: string | null } | null; classes: { name: string } | null; matieres: { name: string } | null };
const SELECT = "id, date, status, note, profils:profils!presences_student_id_fkey(first_name, last_name), classes:classes!presences_class_section_id_fkey!inner(id, name, school_id), matieres(name)";
const PAGE = 50;
const iso = (raw: string | null, fb: string) => (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : fb);
const fmtDay = (d: string) => d.slice(0, 10).split("-").reverse().join("/");

export default function SchoolAttendanceNative() {
  const { schoolId, user } = useAuth();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [from, setFrom] = useState(() => iso(params.get("du"), format(subDays(new Date(), 29), "yyyy-MM-dd")));
  const [to, setTo] = useState(() => iso(params.get("au"), format(new Date(), "yyyy-MM-dd")));
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [studentId, setStudentId] = useState(params.get("eleve") ?? "");
  const [status, setStatus] = useState<Status>(() => (STATUSES.some((s) => s.value === params.get("statut")) ? (params.get("statut") as Status) : "absent"));
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<{ kind: "justify" | "undo"; rows: Row[] } | null>(null);
  const { data: classes = [] } = useSchoolClasses();
  const { data: subjects = [] } = useSchoolSubjects();
  const { data: pinned } = useQuery({
    queryKey: ["presence-pin-student", studentId],
    enabled: !!studentId,
    queryFn: async () => (await supabase.from("profils").select("id, first_name, last_name").eq("id", studentId).maybeSingle()).data as { first_name: string; last_name: string } | null,
  });
  const valid = from <= to;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtered = (q: any, withStatus: boolean, st?: string) => {
    let r = q.eq("classes.school_id", schoolId).gte("date", from).lte("date", to);
    if (classId) r = r.eq("class_section_id", classId);
    if (subjectId) r = r.eq("subject_id", subjectId);
    if (studentId) r = r.eq("student_id", studentId);
    if (st) r = r.eq("status", st);
    if (withStatus) r = status === "exceptions" ? r.neq("status", "present") : status === "all" ? r : r.eq("status", status);
    return r;
  };
  const key = [schoolId, from, to, classId, subjectId, studentId, status];
  const totalsQ = useQuery({
    queryKey: ["presences-ecole", "ios", "totals", ...key],
    enabled: !!schoolId && valid,
    queryFn: async () => {
      const head = () => supabase.from("presences").select("id, classes:classes!presences_class_section_id_fkey!inner(school_id)", { count: "exact", head: true });
      const [t, a, l, e] = await Promise.all([undefined, "absent", "late", "excused"].map((s) => filtered(head(), false, s)));
      return { total: t.count ?? 0, absent: a.count ?? 0, late: l.count ?? 0, excused: e.count ?? 0 };
    },
  });
  const listQ = useInfiniteQuery({
    queryKey: ["presences-ecole", "ios", "list", ...key],
    enabled: !!schoolId && valid,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, count, error } = await filtered(supabase.from("presences").select(SELECT, { count: "exact" }), true)
        .order("date", { ascending: false })
        .order("id")
        .range(pageParam * PAGE, pageParam * PAGE + PAGE - 1);
      if (error) throw error;
      return { rows: (data ?? []) as Row[], total: (count as number | null) ?? 0 };
    },
    getNextPageParam: (last, all) => (all.length * PAGE < last.total ? all.length : undefined),
  });
  const rows = listQ.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = listQ.data?.pages[0]?.total ?? 0;
  const t = totalsQ.data ?? { total: 0, absent: 0, late: 0, excused: 0 };
  const rate = t.total === 0 ? null : Math.round(((t.total - t.absent) / t.total) * 1000) / 10;
  const ready = !listQ.isLoading;
  const tour = useTabTour("presences-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const refresh = () => {
    setSelected(new Set());
    setSelecting(false);
    void qc.invalidateQueries({ queryKey: ["presences-ecole"] });
    void qc.invalidateQueries({ queryKey: ["ecole-home-ios"] });
  };
  const sel = rows.filter((r) => selected.has(r.id));
  const absentSel = sel.filter((r) => r.status === "absent");
  const excusedSel = sel.filter((r) => r.status === "excused");
  const toggle = (id: string) => setSelected((s) => (s.has(id) ? (s.delete(id), new Set(s)) : new Set(s.add(id))));
  const opts = (all: string, list: { id: string; name: string }[]): Opt[] => [{ value: "", label: all }, ...list.map((x) => ({ value: x.id, label: x.name }))];
  const SEL = "min-h-11 max-w-[62%] truncate bg-transparent text-right text-[15px] font-medium text-[#0f766e] outline-none dark:text-teal-300";

  return (
    <div className={cn("space-y-3.5", selecting && selected.size > 0 ? "pb-36" : "pb-8")}>
      <SchoolBanner title="Présences" subtitle="Passez en revue les absences et justifiez-les en lot." onHelp={tour.start} helpCoach="pe.help" />
      <section className={cn(HOME_CARD, "divide-y divide-[#e2e8f0] px-4 py-0.5 dark:divide-[var(--border)]")} {...coachTarget("pe.filters")}>
        {[
          { l: "Du", v: from, s: setFrom },
          { l: "Au", v: to, s: setTo },
        ].map((d) => (
          <label key={d.l} className="flex min-h-11 items-center justify-between gap-3 py-1">
            <span className={cn("text-[15px]", INK)}>{d.l}</span>
            <input type="date" value={d.v} onChange={(e) => d.s(e.target.value)} className="min-h-9 rounded-[6px] bg-[#f1f5f9] px-2 text-[15px] text-[#0f172a] outline-none dark:bg-white/[0.08] dark:text-slate-100" />
          </label>
        ))}
        {[
          { l: "Classe", v: classId, s: setClassId, o: opts("Toutes les classes", classes) },
          { l: "Matière", v: subjectId, s: setSubjectId, o: opts("Toutes les matières", subjects) },
          { l: "Statut", v: status, s: (v: string) => setStatus(v as Status), o: STATUSES },
        ].map((r) => (
          <label key={r.l} className="flex items-center justify-between gap-3">
            <span className={cn("text-[15px]", INK)}>{r.l}</span>
            <select className={SEL} value={r.v} onChange={(e) => r.s(e.target.value)} aria-label={r.l}>
              {r.o.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {studentId ? (
          <div className="flex min-h-11 items-center justify-between gap-3">
            <span className={cn("text-[15px]", INK)}>Élève : {pinned ? personName(pinned.first_name, pinned.last_name) : "…"}</span>
            <button type="button" aria-label="Retirer le filtre élève" className="flex h-11 w-11 items-center justify-center text-[#64748b]" onClick={() => setStudentId("")}>
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </section>
      {!valid ? (
        <p className="text-[15px] text-[#d4372e]">Choisissez une période valide (la date de début doit précéder la date de fin).</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5" {...coachTarget("pe.kpi")}>
            <Kpi label="Présence" value={rate == null ? "—" : `${String(rate).replace(".", ",")} %`} hint={`${t.total} cours`} color="text-[#059669] dark:text-emerald-300" />
            <Kpi label="À justifier" value={t.absent} hint="absences non justifiées" color="text-[#be123c] dark:text-rose-300" />
            <Kpi label="Retards" value={t.late} hint="sur la période" color="text-[#b45309] dark:text-amber-300" />
            <Kpi label="Justifiées" value={t.excused} hint="ne comptent pas comme absences" color="text-[#075985] dark:text-sky-300" />
          </div>
          {listQ.error ? <p className="text-[15px] text-[#d4372e]">{(listQ.error as Error).message}</p> : null}
          <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("pe.list")}>
            <div className="flex items-center justify-between px-4 pt-2">
              <p className={cn("text-[15px] font-semibold", INK)}>{plural(total, "ligne")}</p>
              {total > 0 ? (
                <button type="button" className="min-h-11 text-[15px] font-semibold text-[#0f766e] dark:text-teal-300" onClick={() => (setSelecting(!selecting), setSelected(new Set()))}>
                  {selecting ? "Terminer" : "Sélectionner"}
                </button>
              ) : null}
            </div>
            {selecting ? (
              <button type="button" className="min-h-11 px-4 text-[13px] font-semibold text-[#0f766e] dark:text-teal-300" onClick={() => setSelected(selected.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)))}>
                {selected.size === rows.length ? "Tout désélectionner" : `Tout sélectionner (${rows.length})`}
              </button>
            ) : null}
            {!ready ? (
              <Loading />
            ) : rows.length === 0 ? (
              <p className={cn("px-4 pb-4 pt-1 text-[15px]", MUTED)}>{status === "absent" ? "Aucune absence à justifier sur cette période." : "Aucune ligne pour ces filtres."}</p>
            ) : (
              <ul className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
                {rows.map((r) => {
                  const on = selected.has(r.id);
                  return (
                    <li key={r.id} className="flex items-start gap-2.5 px-4 py-2.5" onClick={selecting ? () => toggle(r.id) : undefined}>
                      {selecting ? on ? <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-[#0f766e]" /> : <Square className="mt-0.5 h-5 w-5 shrink-0 text-[#94a3b8]" /> : null}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className={cn("text-[15px] font-semibold", INK)}>{personName(r.profils?.first_name, r.profils?.last_name) || "Élève"}</p>
                        <p className={cn("text-[12px]", MUTED)}>{[fmtDay(r.date), r.classes?.name, r.matieres?.name].filter(Boolean).join(" · ")}</p>
                        {r.note ? <p className={cn("truncate text-[12px]", MUTED)}>{r.note}</p> : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        {r.status === "absent" ? <Tag tone="rose">À justifier</Tag> : r.status === "late" ? <Tag tone="amber">Retard</Tag> : r.status === "excused" ? <Tag tone="sky">Justifiée</Tag> : <Tag tone="emerald">Présent</Tag>}
                        {!selecting && (r.status === "absent" || r.status === "excused") ? (
                          <button
                            type="button"
                            className={cn("min-h-9 rounded-[6px] border border-[#cbd5e1] px-3 text-[12px] font-semibold dark:border-[var(--border)]", INK)}
                            onClick={() => setDialog({ kind: r.status === "absent" ? "justify" : "undo", rows: [r] })}
                          >
                            {r.status === "absent" ? "Justifier" : "Retirer"}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {listQ.hasNextPage ? (
              <button type="button" disabled={listQ.isFetchingNextPage} onClick={() => void listQ.fetchNextPage()} className="min-h-11 w-full border-t border-[#e2e8f0] text-[15px] font-semibold text-[#0f766e] dark:border-[var(--border)] dark:text-teal-300">
                {listQ.isFetchingNextPage ? "Chargement…" : `Afficher plus (${total - rows.length} restantes)`}
              </button>
            ) : null}
          </section>
        </>
      )}
      {selecting && selected.size > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 space-y-2 border-t border-[#e2e8f0] bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur dark:border-[var(--border)] dark:bg-[var(--surface)]/95">
          <p className={cn("text-center text-[12px]", MUTED)}>
            {plural(selected.size, "ligne")} sélectionnée{selected.size > 1 ? "s" : ""}
            {selected.size - absentSel.length - excusedSel.length > 0 ? ` · ${selected.size - absentSel.length - excusedSel.length} retard(s) ou présence(s) ignoré(s)` : ""}
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={!absentSel.length} onClick={() => setDialog({ kind: "justify", rows: absentSel })} className="min-h-11 flex-1 rounded-[6px] bg-[#0f766e] text-[15px] font-semibold text-white disabled:opacity-50">
              Justifier ({absentSel.length})
            </button>
            {excusedSel.length ? (
              <button type="button" onClick={() => setDialog({ kind: "undo", rows: excusedSel })} className={cn("min-h-11 rounded-[6px] border border-[#cbd5e1] px-3 text-[12px] font-semibold dark:border-[var(--border)]", INK)}>
                Retirer la justification ({excusedSel.length})
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {dialog && user ? <JustifySheet dialog={dialog} userId={user.id} onClose={() => setDialog(null)} onDone={refresh} /> : null}
      {tour.overlay}
    </div>
  );
}

function Kpi({ label, value, hint, color }: { label: string; value: string | number; hint: string; color: string }) {
  return (
    <div className={cn(HOME_CARD, "space-y-1 p-3")}>
      <p className={cn("text-[10px] font-semibold uppercase tracking-[0.6px]", MUTED)}>{label}</p>
      <p className={cn("text-[22px] font-bold tabular-nums", color)}>{value}</p>
      <p className={cn("line-clamp-2 text-[11px]", MUTED)}>{hint}</p>
    </div>
  );
}

function JustifySheet({ dialog, userId, onClose, onDone }: { dialog: { kind: "justify" | "undo"; rows: Row[] }; userId: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<string>(JUSTIFICATION_REASONS[0]);
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const justify = dialog.kind === "justify";
  const ids = dialog.rows.filter((r) => r.status === (justify ? "absent" : "excused")).map((r) => r.id);
  const apply = async () => {
    setBusy(true);
    const note = justify ? [reason, extra.trim().slice(0, 200)].filter(Boolean).join(" — ") : null;
    try {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await supabase.from("presences").update({ status: justify ? "excused" : "absent", note, recorded_by: userId }).in("id", ids.slice(i, i + 100));
        if (error) throw error;
      }
      toast.success(justify ? "Absences justifiées" : "Justification retirée");
      onDone();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };
  return (
    <EduFormSheet
      open
      title={justify ? "Justifier les absences" : "Retirer la justification"}
      primary={busy ? "Enregistrement…" : justify ? "Justifier" : "Retirer"}
      primaryDisabled={busy || ids.length === 0}
      busy={busy}
      onPrimary={() => void apply()}
      onClose={onClose}
      size={justify ? "large" : "medium"}
    >
      <div className="space-y-5">
        <EduSheetSection>
          <p className={cn("text-[15px]", INK)}>
            {justify
              ? `${plural(ids.length, "absence")} à justifier.`
              : `${plural(ids.length, "justification")} à retirer : ${ids.length > 1 ? "elles redeviendront" : "elle redeviendra"} des absences à justifier.`}
          </p>
        </EduSheetSection>
        {justify ? (
          <>
            <EduSheetSection title="Motif">
              {JUSTIFICATION_REASONS.map((r) => (
                <button key={r} type="button" onClick={() => setReason(r)} className={cn("flex min-h-11 w-full items-center justify-between text-left text-[17px]", INK)}>
                  {r}
                  {reason === r ? <span className="text-[#0f766e]">✓</span> : null}
                </button>
              ))}
            </EduSheetSection>
            <EduSheetSection title="Précision (facultatif)">
              <InputRow placeholder="Ex. : certificat reçu le 3 novembre" value={extra} onChange={setExtra} />
            </EduSheetSection>
          </>
        ) : null}
        {err ? <p className="px-1 text-[15px] text-[#d4372e]">{err}</p> : null}
      </div>
    </EduFormSheet>
  );
}
