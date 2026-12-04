import { lazy, Suspense } from "react";
import {
  createBrowserRouter,
  createHashRouter,
  Navigate,
  Route,
  RouterProvider,
  Routes,
} from "react-router-dom";
import { RequireAuth } from "@/components/RequireAuth";
import { AppShell } from "@/components/AppShell";
import { NativeAppEffects } from "@/components/NativeAppEffects";
import { EduSheetHost } from "@/native/common/EduFormSheet";
import { NativeReleaseCheck } from "@/native/common/ReleaseCheck";
import { OpeningScreen } from "@/components/OpeningScreen";
import { ScreenSkeleton } from "@/components/Skeleton";
import { isNativeApp } from "@/lib/platform";
import { SchoolScreen } from "@/native/ecole/SchoolScreen";
import Connexion from "@/pages/Connexion";
import PremiereConnexion from "@/pages/PremiereConnexion";
import CompleterProfil from "@/pages/CompleterProfil";
import Profil from "@/pages/Profil";
import Telecharger from "@/pages/Telecharger";
const EcolesList = lazy(() => import("@/pages/admin/EcolesList"));
const EcoleDetail = lazy(() => import("@/pages/admin/EcoleDetail"));
const AdminDashboard = lazy(() => import("@/pages/admin/AdminDashboard"));
const AdminUsers = lazy(() => import("@/pages/admin/AdminUsers"));
const AdminInvites = lazy(() => import("@/pages/admin/AdminInvites"));
const AdminSettings = lazy(() => import("@/pages/admin/AdminSettings"));
const AdminReports = lazy(() => import("@/pages/admin/AdminReports"));
import Signalements from "@/pages/Signalements";
const AdminAudit = lazy(() => import("@/pages/admin/AdminAudit"));
const AdminBilling = lazy(() => import("@/pages/admin/AdminBilling"));
const AdminSuperAdmins = lazy(() => import("@/pages/admin/AdminSuperAdmins"));
import EcoleOverview from "@/pages/ecole/EcoleOverview";
import ConfigurationEcole from "@/pages/ecole/ConfigurationEcole";
import ParametresEcole from "@/pages/ecole/ParametresEcole";
import Annees from "@/pages/ecole/Annees";
import Periodes from "@/pages/ecole/Periodes";
import Classes from "@/pages/ecole/Classes";
import ProgrammeClasses from "@/pages/ecole/ProgrammeClasses";
import Matieres from "@/pages/ecole/Matieres";
const Eleves = lazy(() => import("@/pages/ecole/Eleves"));
const EleveDetail = lazy(() => import("@/pages/ecole/EleveDetail"));
const Enseignants = lazy(() => import("@/pages/ecole/Enseignants"));
const Parents = lazy(() => import("@/pages/ecole/Parents"));
const EmploisDuTemps = lazy(() => import("@/pages/ecole/EmploisDuTemps"));
// loaded on demand: pulls in the PDF / ZIP tools, and keeps the main bundle under the PWA cache limit
const VerifierDocument = lazy(() => import("@/pages/VerifierDocument"));
const Bulletins = lazy(() => import("@/pages/ecole/Bulletins"));
const PresencesEcole = lazy(() => import("@/pages/ecole/PresencesEcole"));
// nov3: cahier de textes (#31) and annual statistics (#32), loaded on demand
const CahierTextes = lazy(() => import("@/pages/enseignant/CahierTextes"));
const CahierEcole = lazy(() => import("@/pages/ecole/CahierEcole"));
const Statistiques = lazy(() => import("@/pages/ecole/Statistiques"));
const MonCahier = lazy(() => import("@/pages/eleve/MonCahier"));
const EnfantCahier = lazy(() => import("@/pages/parent/EnfantCahier"));
import ExamensEcole from "@/pages/ecole/ExamensEcole";
import CompositionsEcole from "@/pages/ecole/CompositionsEcole";
import SaisieEnseignant from "@/pages/ecole/SaisieEnseignant";
import Dashboard from "@/pages/Dashboard";
import ClassDetail from "@/pages/enseignant/ClassDetail";
const Presences = lazy(() => import("@/pages/enseignant/Presences"));
import Notes from "@/pages/enseignant/Notes";
import NotesSaisie from "@/pages/enseignant/NotesSaisie";
import MesDevoirsProf from "@/pages/enseignant/MesDevoirsProf";
import MesClasses from "@/pages/enseignant/MesClasses";
import MesEleves from "@/pages/enseignant/MesEleves";
import MesPresencesProf from "@/pages/enseignant/MesPresencesProf";
import { MessagesRoute } from "@/pages/eleve/MesMessages";
import { AnnoncesRoute } from "@/pages/eleve/MesAnnonces";
import MesNotes from "@/pages/eleve/MesNotes";
import {
  MesExamensPage,
  MesExercicesPage,
} from "@/pages/eleve/MesDevoirs";
const MesPresences = lazy(() => import("@/pages/eleve/MesPresences"));
const EspaceClasse = lazy(() => import("@/pages/eleve/EspaceClasse"));
import MesCompositions from "@/pages/eleve/MesCompositions";
import MesProfs from "@/pages/eleve/MesProfs";
const MonEmploiDuTempsPage = lazy(() => import("@/pages/MonEmploiDuTempsPage"));
const MonBulletin = lazy(() => import("@/pages/eleve/MonBulletin"));
import Enfants from "@/pages/parent/Enfants";
import EnfantNotes from "@/pages/parent/EnfantNotes";
const EnfantPresences = lazy(() => import("@/pages/parent/EnfantPresences"));
const ParentTodoDetail = lazy(() => import("@/native/parent/ParentTodoDetail"));
const PlatformHomeNative = lazy(() => import("@/native/superadmin/PlatformHomeNative"));
const PlatformSchoolsNative = lazy(() => import("@/native/superadmin/PlatformSchoolsNative"));
const PlatformSchoolDetailNative = lazy(() => import("@/native/superadmin/PlatformSchoolDetailNative"));
const PlatformUsersNative = lazy(() => import("@/native/superadmin/PlatformUsersNative"));
const PlatformInvitesNative = lazy(() => import("@/native/superadmin/PlatformInvitesNative"));
const PlatformSettingsNative = lazy(() => import("@/native/superadmin/PlatformSettingsNative"));
const PlatformReportsNative = lazy(() => import("@/native/superadmin/PlatformReportsNative"));
const PlatformAuditNative = lazy(() => import("@/native/superadmin/PlatformAuditNative"));
const PlatformBillingNative = lazy(() => import("@/native/superadmin/PlatformBillingNative"));
const PlatformSuperAdminsNative = lazy(() => import("@/native/superadmin/PlatformSuperAdminsNative"));
const SchoolHomeNative = lazy(() => import("@/native/ecole/SchoolHomeNative"));
const SchoolConfigNative = lazy(() => import("@/native/ecole/SchoolConfigNative"));
const SchoolCahierNative = lazy(() => import("@/native/ecole/SchoolCahierNative"));
const SchoolClassSpaceNative = lazy(() => import("@/native/ecole/SchoolClassSpaceNative"));
const SchoolExamsNative = lazy(() => import("@/native/ecole/SchoolExamsNative"));
const SchoolAttendanceNative = lazy(() => import("@/native/ecole/SchoolAttendanceNative"));
const SchoolStudentsNative = lazy(() => import("@/native/ecole/SchoolStudentsNative"));
const SchoolTeachersNative = lazy(() => import("@/native/ecole/SchoolTeachersNative"));
const SchoolClassesNative = lazy(() => import("@/native/ecole/SchoolClassesNative"));
const SchoolTimetableNative = lazy(() => import("@/native/ecole/SchoolTimetableNative"));
const SchoolBulletinsNative = lazy(() => import("@/native/ecole/SchoolBulletinsNative"));
const SchoolStatisticsNative = lazy(() => import("@/native/ecole/SchoolStatisticsNative"));
const SchoolSignalsNative = lazy(() => import("@/native/ecole/SchoolSignalsNative"));
const SchoolYearsNative = lazy(() => import("@/native/ecole/SchoolYearsNative"));
const SchoolPeriodsNative = lazy(() => import("@/native/ecole/SchoolPeriodsNative"));
const SchoolParentsNative = lazy(() => import("@/native/ecole/SchoolParentsNative"));
const SchoolSubjectsNative = lazy(() => import("@/native/ecole/SchoolSubjectsNative"));
const SchoolSettingsNative = lazy(() => import("@/native/ecole/SchoolSettingsNative"));
const SchoolTeacherEntryNative = lazy(() => import("@/native/ecole/SchoolTeacherEntryNative"));
const SchoolProgrammesNative = lazy(() => import("@/native/ecole/SchoolProgrammesNative"));
const SchoolCompositionsNative = lazy(() => import("@/native/ecole/SchoolCompositionsNative"));
const TeacherTodoNative = lazy(() => import("@/native/enseignant/TeacherTodoNative"));
const TeacherLessonNative = lazy(() => import("@/native/enseignant/TeacherLessonNative"));
const TeacherExercisesNative = lazy(() => import("@/native/enseignant/TeacherExercisesNative").then((m) => ({ default: m.TeacherExercisesNative })));
const TeacherStudentProfileNative = lazy(() => import("@/native/enseignant/TeacherStudentsNative").then((m) => ({ default: m.TeacherStudentProfileNative })));
const EnfantBulletin = lazy(() => import("@/pages/parent/EnfantBulletin"));
const EnfantEmploiDuTemps = lazy(() => import("@/pages/parent/EnfantEmploiDuTemps"));
import {
  EnfantExamensPage,
  EnfantExercicesPage,
} from "@/pages/parent/EnfantDevoirs";
import EnfantCompositions from "@/pages/parent/EnfantCompositions";
import MotDePasseOublie from "@/pages/MotDePasseOublie";
import ReinitialiserMotDePasse from "@/pages/ReinitialiserMotDePasse";
import { useAuth } from "@/contexts/AuthContext";

function HomeRedirect() {
  const { homePath, loading } = useAuth();
  if (loading) {
    if (isNativeApp()) return <OpeningScreen />;
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        Chargement…
      </div>
    );
  }
  return <Navigate to={homePath} replace />;
}

function AppRoutes() {
  return (
    <>
    <NativeAppEffects />
    <EduSheetHost />
    <NativeReleaseCheck />
    <Routes>
      <Route path="/connexion" element={<Connexion />} />
      <Route path="/mot-de-passe-oublie" element={<MotDePasseOublie />} />
      <Route
        path="/reinitialiser-mot-de-passe"
        element={<ReinitialiserMotDePasse />}
      />
      <Route
        path="/premiere-connexion"
        element={
          <RequireAuth>
            <PremiereConnexion />
          </RequireAuth>
        }
      />
      <Route
        path="/completer-profil"
        element={
          <RequireAuth>
            <CompleterProfil />
          </RequireAuth>
        }
      />
      <Route path="/telecharger" element={<Telecharger />} />
      {/* public: opened by the QR code on bulletins, no login */}
      <Route
        path="/verifier"
        element={
          <Suspense fallback={null}>
            <VerifierDocument />
          </Suspense>
        }
      />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<HomeRedirect />} />
        <Route path="/profil" element={<Profil />} />

        <Route
          path="/admin"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformHomeNative /> : <AdminDashboard />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/ecoles"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformSchoolsNative /> : <EcolesList />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/ecoles/:id"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformSchoolDetailNative /> : <EcoleDetail />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/utilisateurs"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformUsersNative /> : <AdminUsers />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/invitations"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformInvitesNative /> : <AdminInvites />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/parametres"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformSettingsNative /> : <AdminSettings />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/rapports"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformReportsNative /> : <AdminReports />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/audit"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformAuditNative /> : <AdminAudit />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/abonnements"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformBillingNative /> : <AdminBilling />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/super-admins"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformSuperAdminsNative /> : <AdminSuperAdmins />}
              </Suspense>
            </RequireAuth>
          }
        />

        <Route
          path="/ecole"
          element={
            <RequireAuth roles={["school_admin"]}>
              {isNativeApp() ? (
                <Suspense fallback={<ScreenSkeleton />}>
                  <SchoolHomeNative />
                </Suspense>
              ) : (
              <EcoleOverview />
              )}
            </RequireAuth>
          }
        />
        <Route
          path="/ecole/configuration"
          element={
            <RequireAuth roles={["school_admin"]}>
              {isNativeApp() ? (
                <Suspense fallback={<ScreenSkeleton />}>
                  <SchoolConfigNative />
                </Suspense>
              ) : (
              <ConfigurationEcole />
              )}
            </RequireAuth>
          }
        />
        <Route
          path="/espace-classe-ecole"
          element={
            isNativeApp() ? (
              <RequireAuth roles={["school_admin"]}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <SchoolClassSpaceNative />
                </Suspense>
              </RequireAuth>
            ) : (
              <Navigate to="/ecole" replace />
            )
          }
        />
        <Route
          path="/ecole/parametres"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="parametres" native={SchoolSettingsNative}>
              <ParametresEcole />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/annees"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="annees" native={SchoolYearsNative}>
              <Annees />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/signalements"
          element={
            <RequireAuth roles={["school_admin", "super_admin"]}>
              <SchoolScreen id="signalements" native={SchoolSignalsNative}>
              <Signalements />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/periodes"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="periodes" native={SchoolPeriodsNative}>
              <Periodes />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/classes"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="classes" native={SchoolClassesNative}>
              <Classes />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/programmes"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="programmes" native={SchoolProgrammesNative}>
              <ProgrammeClasses />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/matieres"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="matieres" native={SchoolSubjectsNative}>
              <Matieres />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/eleves"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="eleves" native={SchoolStudentsNative}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <Eleves />
                </Suspense>
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/eleves/:id"
          element={
            <RequireAuth roles={["school_admin"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <EleveDetail />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/enseignants"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="enseignants" native={SchoolTeachersNative}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <Enseignants />
                </Suspense>
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/parents"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="parents" native={SchoolParentsNative}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <Parents />
                </Suspense>
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/emplois-du-temps"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="edt" native={SchoolTimetableNative}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <EmploisDuTemps />
                </Suspense>
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/bulletins"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="bulletins" native={SchoolBulletinsNative}>
              <Suspense fallback={<ScreenSkeleton />}>
                <Bulletins />
              </Suspense>
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/cahier-ecole"
          element={
            <RequireAuth roles={["school_admin"]}>
              {isNativeApp() ? (
                <Suspense fallback={<ScreenSkeleton />}>
                  <SchoolCahierNative />
                </Suspense>
              ) : (
              <Suspense fallback={<ScreenSkeleton />}>
                <CahierEcole />
              </Suspense>
              )}
            </RequireAuth>
          }
        />
        <Route
          path="/statistiques"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="statistiques" native={SchoolStatisticsNative}>
              <Suspense fallback={<ScreenSkeleton />}>
                <Statistiques />
              </Suspense>
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/cahier-de-textes"
          element={
            <RequireAuth roles={["teacher"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <CahierTextes />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/mon-cahier"
          element={
            <RequireAuth roles={["student"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <MonCahier />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/enfants/:id/cahier"
          element={
            <RequireAuth roles={["parent"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <EnfantCahier />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/presences-ecole"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="presences" native={SchoolAttendanceNative}>
              <Suspense fallback={<ScreenSkeleton />}>
                <PresencesEcole />
              </Suspense>
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/devoirs-ecole"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="examens" native={SchoolExamsNative}>
              <ExamensEcole />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/examens-ecole"
          element={<Navigate to="/devoirs-ecole" replace />}
        />
        <Route
          path="/compositions-ecole"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="compositions" native={SchoolCompositionsNative}>
              <CompositionsEcole />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/saisie-enseignant"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="saisie" native={SchoolTeacherEntryNative}>
              <SaisieEnseignant />
              </SchoolScreen>
            </RequireAuth>
          }
        />

        <Route path="/tableau-de-bord" element={<Dashboard />} />

        <Route
          path="/classes/:id"
          element={
            <RequireAuth roles={["teacher", "school_admin"]}>
              <ClassDetail />
            </RequireAuth>
          }
        />
        <Route
          path="/classes/:id/presences"
          element={
            <RequireAuth roles={["teacher", "school_admin"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <Presences />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/classes/:id/notes"
          element={
            <RequireAuth roles={["teacher", "school_admin"]}>
              <Notes />
            </RequireAuth>
          }
        />
        <Route
          path="/classes/:id/notes/:evalId"
          element={
            <RequireAuth roles={["teacher", "school_admin"]}>
              <NotesSaisie />
            </RequireAuth>
          }
        />

        <Route
          path="/exercices-maison"
          element={
            isNativeApp() ? (
              <RequireAuth roles={["teacher"]}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <TeacherExercisesNative />
                </Suspense>
              </RequireAuth>
            ) : (
              <Navigate to="/devoirs" replace />
            )
          }
        />
        {/* Android only (iOS teacher portal): À faire, lesson sheet, student record */}
        <Route
          path="/a-faire"
          element={
            isNativeApp() ? (
              <RequireAuth roles={["teacher"]}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <TeacherTodoNative />
                </Suspense>
              </RequireAuth>
            ) : (
              <Navigate to="/tableau-de-bord" replace />
            )
          }
        />
        <Route
          path="/cours/:slotId"
          element={
            isNativeApp() ? (
              <RequireAuth roles={["teacher"]}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <TeacherLessonNative />
                </Suspense>
              </RequireAuth>
            ) : (
              <Navigate to="/mon-emploi-du-temps" replace />
            )
          }
        />
        <Route
          path="/mes-eleves/fiche/:studentId"
          element={
            isNativeApp() ? (
              <RequireAuth roles={["teacher"]}>
                <Suspense fallback={<ScreenSkeleton />}>
                  <TeacherStudentProfileNative />
                </Suspense>
              </RequireAuth>
            ) : (
              <Navigate to="/mes-eleves" replace />
            )
          }
        />
        <Route
          path="/examens"
          element={<Navigate to="/devoirs" replace />}
        />
        <Route
          path="/devoirs"
          element={
            <RequireAuth roles={["teacher"]}>
              <MesDevoirsProf />
            </RequireAuth>
          }
        />
        <Route
          path="/mes-classes"
          element={
            <RequireAuth roles={["teacher"]}>
              <MesClasses />
            </RequireAuth>
          }
        />
        <Route
          path="/mes-eleves"
          element={
            <RequireAuth roles={["teacher"]}>
              <MesEleves />
            </RequireAuth>
          }
        />
        <Route
          path="/presences"
          element={
            <RequireAuth roles={["teacher"]}>
              <MesPresencesProf />
            </RequireAuth>
          }
        />
        <Route
          path="/mon-emploi-du-temps"
          element={
            <RequireAuth roles={["student", "teacher"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <MonEmploiDuTempsPage />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route path="/messages" element={<MessagesRoute />} />
        <Route path="/annonces" element={<AnnoncesRoute />} />

        <Route
          path="/mes-notes"
          element={
            <RequireAuth roles={["student"]}>
              <MesNotes />
            </RequireAuth>
          }
        />
        <Route
          path="/mes-exercices"
          element={
            <RequireAuth roles={["student"]}>
              <MesExercicesPage />
            </RequireAuth>
          }
        />
        <Route
          path="/mes-devoirs"
          element={
            <RequireAuth roles={["student"]}>
              <MesExamensPage />
            </RequireAuth>
          }
        />
        <Route
          path="/mes-examens"
          element={<Navigate to="/mes-devoirs" replace />}
        />
        <Route
          path="/mes-compositions"
          element={
            <RequireAuth roles={["student"]}>
              <MesCompositions />
            </RequireAuth>
          }
        />
        <Route
          path="/mes-profs"
          element={
            <RequireAuth roles={["student"]}>
              <MesProfs />
            </RequireAuth>
          }
        />
        <Route
          path="/espace-classe"
          element={
            <RequireAuth roles={["student"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <EspaceClasse />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/mes-presences"
          element={
            <RequireAuth roles={["student"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <MesPresences />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/mon-bulletin"
          element={
            <RequireAuth roles={["student"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <MonBulletin />
              </Suspense>
            </RequireAuth>
          }
        />

        <Route
          path="/enfants"
          element={
            <RequireAuth roles={["parent"]}>
              <Enfants />
            </RequireAuth>
          }
        />
        <Route
          path="/enfants/:id/notes"
          element={
            <RequireAuth roles={["parent"]}>
              <EnfantNotes />
            </RequireAuth>
          }
        />
        <Route
          path="/enfants/:id/presences"
          element={
            <RequireAuth roles={["parent"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <EnfantPresences />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/enfants/:id/bulletin"
          element={
            <RequireAuth roles={["parent"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <EnfantBulletin />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/enfants/:id/emploi-du-temps"
          element={
            <RequireAuth roles={["parent"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <EnfantEmploiDuTemps />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/enfants/:id/devoirs"
          element={
            <RequireAuth roles={["parent"]}>
              <EnfantExamensPage />
            </RequireAuth>
          }
        />
        <Route
          path="/enfants/:id/exercices"
          element={
            <RequireAuth roles={["parent"]}>
              <EnfantExercicesPage />
            </RequireAuth>
          }
        />
        {/* Android: « Voir » of the parent home « À faire » (iOS ParentTodoDetailView) */}
        <Route
          path="/enfants/:id/a-faire/:kind"
          element={
            <RequireAuth roles={["parent"]}>
              <Suspense fallback={<ScreenSkeleton />}>
                <ParentTodoDetail />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/enfants/:id/compositions"
          element={
            <RequireAuth roles={["parent"]}>
              <EnfantCompositions />
            </RequireAuth>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}

// A data router (instead of <BrowserRouter>) is required for useBlocker, used to warn
// about unsaved work (roll call). All the routes stay in <AppRoutes/> under a catch-all.
// Electron (file://) needs the hash router; the web uses the browser router.
const isDesktopFile =
  typeof window !== "undefined" && window.location.protocol === "file:";
const basename = import.meta.env.BASE_URL.replace(/\/$/, "") || undefined;
const routes = [{ path: "*", element: <AppRoutes /> }];
const router = isDesktopFile
  ? createHashRouter(routes)
  : createBrowserRouter(routes, { basename });

export default function App() {
  return <RouterProvider router={router} />;
}
