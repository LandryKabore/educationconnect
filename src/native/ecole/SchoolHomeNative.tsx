import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Bell, Calendar, CheckCircle2, CircleCheck, CircleHelp, FileText, GraduationCap, Mail, Settings } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getTimeGreeting } from "@/lib/greeting";
import { relativeFr } from "@/lib/portalHomeFormat";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { capitalize, frDate, frTime } from "@/native/eleve/kit";
import { loadSchoolHome, type ExamLine } from "./data";
import {
  AMBER_ROW,
  BannerStat,
  Chip,
  EmptyRow,
  ErrorRetry,
  HOME_CARD,
  INK,
  Loading,
  MUTED,
  OutlineLink,
  PrimaryLink,
  SKY_ROW,
  SOFT_ROW,
  SUBTLE,
  SchoolBanner,
  SchoolPanel,
  SectionLabel,
  SmallTag,
  plural,
} from "./ui";

/**
 * Android « Mon école » = iOS SchoolHomeView: teal banner (greeting, year, school, « Administration 👋 »,
 * classes / élèves / enseignants, « À traiter »), today's attendance, exams to confirm and coming,
 * students without a class, timetable coverage, announcements and messages. Tour « mon-ecole » in « vous ».
 */
const STEPS: CoachMarkStep[] = [
  { id: "ecole.stats", icon: <BarChart3 />, title: "Votre école", message: "Les classes, les élèves inscrits et les enseignants. Touchez un chiffre pour ouvrir la liste." },
  { id: "ecole.todo", icon: <CheckCircle2 />, title: "À traiter", message: "Ce qui attend une action : examens à confirmer, élèves sans classe, classes sans emploi du temps." },
  { id: "ecole.presences", icon: <CircleCheck />, title: "Présences du jour", message: "Les absences, retards et justifiés saisis aujourd’hui par les enseignants." },
  { id: "ecole.exams", icon: <FileText />, title: "Examens", message: "Les examens proposés par les enseignants à confirmer, et ceux qui arrivent." },
  { id: "ecole.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

/** « 6e A · Maths · lundi 8 décembre · 7h – 9h » (iOS examLine, hours « 7h » / « 7h30 »). */
export function examLine(e: ExamLine, longDate: boolean) {
  const date = e.date ? frDate(e.date.slice(0, 10), longDate ? "EEEE d MMMM" : "d MMM") : null;
  const slot = e.start ? (e.end ? `${frTime(e.start)} – ${frTime(e.end)}` : frTime(e.start)) : null;
  return [e.className, e.subjectName, date, slot].filter(Boolean).join(" · ");
}

export default function SchoolHomeNative() {
  const { schoolId, schools, user } = useAuth();
  const school = schools.find((s) => s.id === schoolId) ?? schools[0];
  const { data: d, isLoading, refetch } = useQuery({
    queryKey: ["ecole-home-ios", schoolId, user?.id],
    enabled: !!schoolId && !!user?.id,
    queryFn: () => loadSchoolHome(schoolId!, user!.id),
  });
  const tour = useTabTour("mon-ecole", STEPS);
  useEffect(() => {
    if (d) tour.autoStartOnce();
  }, [d, tour]);

  if (isLoading || !d) return schoolId ? <Loading /> : <EmptyRow text="Aucune école associée à votre compte." />;

  const active = Math.max(0, d.students - d.departed);
  const todo: { key: string; text: string; to: string }[] = [];
  if (d.pendingExamCount > 0) todo.push({ key: "exams", text: `${plural(d.pendingExamCount, "examen")} à confirmer`, to: "/devoirs-ecole" });
  if (d.withoutClass > 0) todo.push({ key: "sans-classe", text: `${plural(d.withoutClass, "élève")} sans classe`, to: "/eleves?classe=__none__" });
  const noEdt = d.stats?.classesWithoutEdt?.length ?? 0;
  if (noEdt > 0) todo.push({ key: "edt", text: `${plural(noEdt, "classe")} sans emploi du temps`, to: "/emplois-du-temps" });

  const s = d.stats;
  const total = (s?.absent ?? 0) + (s?.late ?? 0) + (s?.excused ?? 0);
  const sample = s?.studentsWithoutClass?.sample ?? [];

  return (
    <div className="space-y-4 pb-8">
      <SchoolBanner
        eyebrow={[getTimeGreeting(), d.yearLabel ? `Année ${d.yearLabel}` : null].filter(Boolean).join(" · ")}
        title={school?.name ?? "Mon école"}
        subtitle="Administration 👋"
        onHelp={tour.start}
        helpCoach="ecole.help"
      >
        <div className="flex gap-2" {...coachTarget("ecole.stats")}>
          <BannerStat label="Classes" value={d.classes} hint="sections actives" to="/classes" />
          <BannerStat label="Élèves" value={active} hint={d.departed > 0 ? `${d.departed} sorti${d.departed > 1 ? "s" : ""} cette année` : "inscrits"} to="/eleves" />
          <BannerStat label="Enseignants" value={d.teachers} hint={plural(d.subjects, "matière")} to="/enseignants" />
        </div>
        <div className="space-y-2.5 rounded-[6px] bg-white p-4 dark:bg-[var(--surface)]" {...coachTarget("ecole.todo")}>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#e0f2fe] px-2 py-1 text-[11px] font-bold uppercase tracking-[0.6px] text-[#075985] dark:bg-sky-500/15 dark:text-sky-300">
              <CircleCheck className="h-3.5 w-3.5" /> À traiter
            </span>
            <span className={cn("text-[12px] font-bold", todo.length === 0 ? "text-[#059669] dark:text-emerald-300" : "text-[#be123c] dark:text-rose-300")}>
              {todo.length === 0 ? "Tout est à jour" : plural(todo.length, "point")}
            </span>
          </div>
          {todo.length === 0 ? (
            <p className={cn("text-[17px] font-semibold", INK)}>Rien en attente aujourd’hui.</p>
          ) : (
            <ul className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
              {todo.map((t) => (
                <li key={t.key}>
                  <Link to={t.to} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                    <span className={cn("text-[15px] font-semibold", INK)}>{t.text}</span>
                    <span className="rounded-[6px] bg-[#0f766e] px-2.5 py-1 text-[12px] font-semibold text-white">Voir</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Link
          to="/ecole/parametres"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] border border-white/20 bg-white/10 px-3 text-[12px] font-semibold text-white"
        >
          <Settings className="h-3.5 w-3.5" /> Paramètres de l’école
        </Link>
      </SchoolBanner>

      {d.statsError ? <ErrorRetry text={d.statsError} onRetry={() => void refetch()} /> : null}

      <SchoolPanel
        icon={<CircleCheck />}
        title="Présences du jour"
        subtitle={capitalize(frDate(new Date().toISOString().slice(0, 10), "EEEE d MMMM"))}
        coach="ecole.presences"
        footer={<PrimaryLink to="/presences-ecole">Voir les présences</PrimaryLink>}
      >
        {total === 0 ? (
          <EmptyRow text="Aucune absence ni retard saisi aujourd’hui." />
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {s?.absent ? <Chip tone="rose">{plural(s.absent, "absent")}</Chip> : null}
              {s?.late ? <Chip tone="amber">{plural(s.late, "retard")}</Chip> : null}
              {s?.excused ? <Chip tone="sky">{plural(s.excused, "justifié")}</Chip> : null}
            </div>
            {d.presenceAlerts.map((p) => (
              <div key={p.id} className={cn(SOFT_ROW, "flex items-start justify-between gap-2 p-2.5")}>
                <div className="min-w-0">
                  <p className={cn("truncate text-[15px] font-semibold", INK)}>{p.studentName}</p>
                  <p className={cn("text-[12px]", MUTED)}>{[p.className, p.subjectName].filter(Boolean).join(" · ")}</p>
                </div>
                {p.status === "absent" ? <Chip tone="rose">Absent</Chip> : p.status === "late" ? <Chip tone="amber">Retard</Chip> : <Chip tone="sky">Justifié</Chip>}
              </div>
            ))}
          </div>
        )}
      </SchoolPanel>

      <SchoolPanel
        icon={<FileText />}
        title="Examens"
        subtitle="À confirmer et prochainement"
        coach="ecole.exams"
        footer={
          <PrimaryLink to="/devoirs-ecole" badge={d.pendingExamCount}>
            Gérer les examens
          </PrimaryLink>
        }
      >
        {d.pendingExams.length === 0 && d.upcomingExams.length === 0 ? (
          <EmptyRow text="Aucun examen en attente ni à venir." />
        ) : (
          <div className="space-y-3">
            {d.pendingExams.length > 0 ? (
              <div className="space-y-2">
                <SectionLabel tone="amber">À confirmer</SectionLabel>
                {d.pendingExams.map((e) => (
                  <ExamRowView key={e.id} e={e} cls={AMBER_ROW} long={false} />
                ))}
              </div>
            ) : null}
            {d.upcomingExams.length > 0 ? (
              <div className="space-y-2">
                <SectionLabel>Confirmés à venir</SectionLabel>
                {d.upcomingExams.map((e) => (
                  <ExamRowView key={e.id} e={e} cls={SKY_ROW} long />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </SchoolPanel>

      <SchoolPanel
        icon={<GraduationCap />}
        title="Élèves sans classe"
        subtitle="À affecter à une section"
        footer={
          <PrimaryLink to="/eleves?classe=__none__" badge={d.withoutClass}>
            Gérer les élèves
          </PrimaryLink>
        }
      >
        {sample.length === 0 && d.withoutClass === 0 ? (
          <EmptyRow text="Tous les élèves sont affectés à une classe." />
        ) : (
          <div className="space-y-2">
            {sample.map((st) => (
              <div key={st.id} className={cn(AMBER_ROW, "flex items-center justify-between gap-2 p-2.5")}>
                <span className={cn("truncate text-[15px] font-semibold", INK)}>{st.name}</span>
                <span className="text-[12px] font-medium text-[#b45309] dark:text-amber-300">Sans classe</span>
              </div>
            ))}
            {d.withoutClass > sample.length ? (
              <p className={cn("text-[12px]", MUTED)}>
                +{d.withoutClass - sample.length} autre{d.withoutClass - sample.length > 1 ? "s" : ""}
              </p>
            ) : null}
          </div>
        )}
      </SchoolPanel>

      <SchoolPanel icon={<Calendar />} title="Emplois du temps" subtitle="Couverture des classes" footer={<PrimaryLink to="/emplois-du-temps">Voir les emplois du temps</PrimaryLink>}>
        {d.classes === 0 ? (
          <EmptyRow text="Aucune classe à planifier." />
        ) : (
          <div className="space-y-2.5">
            <div className="flex gap-2">
              <Coverage label="Avec emploi du temps" value={s?.classesWithEdt ?? 0} suffix={`/${d.classes}`} color="text-[#0f766e] dark:text-teal-300" />
              <Coverage label="Créneaux aujourd’hui" value={s?.todaySlotCount ?? 0} color="text-[#075985] dark:text-sky-300" />
            </div>
            {noEdt > 0 ? (
              <>
                <SectionLabel tone="amber">Sans emploi du temps</SectionLabel>
                {s!.classesWithoutEdt.map((c) => (
                  <p key={c.id} className={cn(AMBER_ROW, "p-2.5 text-[15px] font-semibold", INK)}>
                    {c.name}
                  </p>
                ))}
              </>
            ) : (
              <p className="text-[15px] text-[#059669] dark:text-emerald-300">Toutes les classes ont un emploi du temps.</p>
            )}
          </div>
        )}
      </SchoolPanel>

      <SchoolPanel
        icon={<Bell />}
        title="Annonces & messages"
        subtitle="Communications de l’école"
        footer={
          <div className="flex gap-2">
            <OutlineLink to="/annonces">
              <Bell /> Annonces
            </OutlineLink>
            <div className="flex-1">
              <PrimaryLink to="/messages" badge={d.unreadMessages} badgeTone="rose">
                Messages
              </PrimaryLink>
            </div>
          </div>
        }
      >
        {d.announcements.length === 0 && d.messages.length === 0 ? (
          <EmptyRow text="Aucune communication récente." />
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              <SectionLabel>Annonces</SectionLabel>
              {d.announcements.length === 0 ? <p className={cn("text-[15px]", MUTED)}>Aucune annonce.</p> : null}
              {d.announcements.map((m) => (
                <div key={m.id} className={cn(SOFT_ROW, "space-y-0.5 p-2.5")}>
                  <div className="flex items-start justify-between gap-2">
                    <p className={cn("truncate text-[15px] font-semibold", INK)}>{m.subject?.trim() || "Annonce"}</p>
                    <span className={cn("shrink-0 text-[11px]", SUBTLE)}>{relativeFr(m.createdAt)}</span>
                  </div>
                  <p className={cn("line-clamp-2 text-[12px]", MUTED)}>{m.body ?? ""}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <SectionLabel>Messages récents</SectionLabel>
              {d.messages.length === 0 ? <p className={cn("text-[15px]", MUTED)}>Aucun message.</p> : null}
              {d.messages.map((m) => (
                <Link
                  key={m.id}
                  to="/messages"
                  className={cn("block space-y-0.5 rounded-[6px] p-2.5", m.unread ? "bg-[#f0fdfa] dark:bg-teal-500/10" : SOFT_ROW)}
                >
                  <div className="flex items-start gap-2">
                    <p className={cn("min-w-0 flex-1 truncate text-[15px] font-semibold", INK)}>
                      {m.sender || "Expéditeur"}
                      {m.unread ? <span className="ml-1.5 inline-block h-[7px] w-[7px] rounded-full bg-[#0f766e] align-middle" aria-label="Non lu" /> : null}
                    </p>
                    <span className={cn("shrink-0 text-[11px]", SUBTLE)}>{relativeFr(m.createdAt)}</span>
                  </div>
                  {m.subject ? <p className={cn("truncate text-[15px] opacity-80", INK)}>{m.subject}</p> : null}
                  <p className={cn("truncate text-[12px]", MUTED)}>{m.body ?? ""}</p>
                </Link>
              ))}
            </div>
          </div>
        )}
      </SchoolPanel>
      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Raccourcis">
        {[
          { to: "/statistiques", label: "Statistiques", icon: <BarChart3 className="h-4 w-4" /> },
          { to: "/bulletins", label: "Bulletins", icon: <FileText className="h-4 w-4" /> },
          { to: "/messages", label: "Messages", icon: <Mail className="h-4 w-4" /> },
        ].map((q) => (
          <Link key={q.to} to={q.to} className={cn(HOME_CARD, "flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-[13px] font-semibold", INK)}>
            {q.icon}
            {q.label}
          </Link>
        ))}
      </div>
      {tour.overlay}
    </div>
  );
}

function ExamRowView({ e, cls, long }: { e: ExamLine; cls: string; long: boolean }) {
  return (
    <div className={cn(cls, "space-y-0.5 p-2.5")}>
      <p className={cn("truncate text-[15px] font-semibold", INK)}>{e.title || "Examen"}</p>
      <p className={cn("line-clamp-2 text-[12px]", MUTED)}>{examLine(e, long)}</p>
    </div>
  );
}

function Coverage({ label, value, suffix, color }: { label: string; value: number; suffix?: string; color: string }) {
  return (
    <div className={cn(SOFT_ROW, "flex flex-1 flex-col items-center gap-1 p-3 text-center")}>
      <p className={cn("line-clamp-2 text-[10px] font-semibold uppercase tracking-[0.4px]", MUTED)}>{label}</p>
      <p className="flex items-baseline gap-px">
        <span className={cn("text-[20px] font-bold tabular-nums", color)}>{value}</span>
        {suffix ? <span className={cn("text-[15px]", SUBTLE)}>{suffix}</span> : null}
      </p>
    </div>
  );
}

export { SmallTag };
