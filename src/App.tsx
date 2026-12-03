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
const PlatformHomeIOS = lazy(() => import("@/native/superadmin/PlatformHomeIOS"));
const PlatformSchoolsIOS = lazy(() => import("@/native/superadmin/PlatformSchoolsIOS"));
const PlatformSchoolDetailIOS = lazy(() => import("@/native/superadmin/PlatformSchoolDetailIOS"));
const PlatformUsersIOS = lazy(() => import("@/native/superadmin/PlatformUsersIOS"));
const PlatformInvitesIOS = lazy(() => import("@/native/superadmin/PlatformInvitesIOS"));
const PlatformSettingsIOS = lazy(() => import("@/native/superadmin/PlatformSettingsIOS"));
const PlatformReportsIOS = lazy(() => import("@/native/superadmin/PlatformReportsIOS"));
const PlatformAuditIOS = lazy(() => import("@/native/superadmin/PlatformAuditIOS"));
const PlatformBillingIOS = lazy(() => import("@/native/superadmin/PlatformBillingIOS"));
const PlatformSuperAdminsIOS = lazy(() => import("@/native/superadmin/PlatformSuperAdminsIOS"));
const SchoolHomeIOS = lazy(() => import("@/native/ecole/SchoolHomeIOS"));
const SchoolConfigIOS = lazy(() => import("@/native/ecole/SchoolConfigIOS"));
const SchoolCahierIOS = lazy(() => import("@/native/ecole/SchoolCahierIOS"));
const SchoolClassSpaceIOS = lazy(() => import("@/native/ecole/SchoolClassSpaceIOS"));
const SchoolExamsIOS = lazy(() => import("@/native/ecole/SchoolExamsIOS"));
const SchoolAttendanceIOS = lazy(() => import("@/native/ecole/SchoolAttendanceIOS"));
const SchoolStudentsIOS = lazy(() => import("@/native/ecole/SchoolStudentsIOS"));
const SchoolTeachersIOS = lazy(() => import("@/native/ecole/SchoolTeachersIOS"));
const SchoolClassesIOS = lazy(() => import("@/native/ecole/SchoolClassesIOS"));
const SchoolTimetableIOS = lazy(() => import("@/native/ecole/SchoolTimetableIOS"));
const SchoolBulletinsIOS = lazy(() => import("@/native/ecole/SchoolBulletinsIOS"));
const SchoolStatisticsIOS = lazy(() => import("@/native/ecole/SchoolStatisticsIOS"));
const SchoolSignalsIOS = lazy(() => import("@/native/ecole/SchoolSignalsIOS"));
const SchoolYearsIOS = lazy(() => import("@/native/ecole/SchoolYearsIOS"));
const SchoolPeriodsIOS = lazy(() => import("@/native/ecole/SchoolPeriodsIOS"));
const SchoolParentsIOS = lazy(() => import("@/native/ecole/SchoolParentsIOS"));
const SchoolSubjectsIOS = lazy(() => import("@/native/ecole/SchoolSubjectsIOS"));
const SchoolSettingsIOS = lazy(() => import("@/native/ecole/SchoolSettingsIOS"));
const SchoolTeacherEntryIOS = lazy(() => import("@/native/ecole/SchoolTeacherEntryIOS"));
const SchoolProgrammesIOS = lazy(() => import("@/native/ecole/SchoolProgrammesIOS"));
const SchoolCompositionsIOS = lazy(() => import("@/native/ecole/SchoolCompositionsIOS"));
const TeacherTodoIOS = lazy(() => import("@/native/enseignant/TeacherTodoIOS"));
const TeacherLessonIOS = lazy(() => import("@/native/enseignant/TeacherLessonIOS"));
const TeacherExercisesIOS = lazy(() => import("@/native/enseignant/TeacherExercisesIOS").then((m) => ({ default: m.TeacherExercisesIOS })));
const TeacherStudentProfileIOS = lazy(() => import("@/native/enseignant/TeacherStudentsIOS").then((m) => ({ default: m.TeacherStudentProfileIOS })));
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
                {isNativeApp() ? <PlatformHomeIOS /> : <AdminDashboard />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/ecoles"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformSchoolsIOS /> : <EcolesList />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/ecoles/:id"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformSchoolDetailIOS /> : <EcoleDetail />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/utilisateurs"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformUsersIOS /> : <AdminUsers />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/invitations"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformInvitesIOS /> : <AdminInvites />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/parametres"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformSettingsIOS /> : <AdminSettings />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/rapports"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformReportsIOS /> : <AdminReports />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/audit"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformAuditIOS /> : <AdminAudit />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/abonnements"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformBillingIOS /> : <AdminBilling />}
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/admin/super-admins"
          element={
            <RequireAuth roles={["super_admin"]}>
              <Suspense fallback={isNativeApp() ? null : <ScreenSkeleton />}>
                {isNativeApp() ? <PlatformSuperAdminsIOS /> : <AdminSuperAdmins />}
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
                  <SchoolHomeIOS />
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
                  <SchoolConfigIOS />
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
                  <SchoolClassSpaceIOS />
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
              <SchoolScreen id="parametres" native={SchoolSettingsIOS}>
              <ParametresEcole />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/annees"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="annees" native={SchoolYearsIOS}>
              <Annees />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/signalements"
          element={
            <RequireAuth roles={["school_admin", "super_admin"]}>
              <SchoolScreen id="signalements" native={SchoolSignalsIOS}>
              <Signalements />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/periodes"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="periodes" native={SchoolPeriodsIOS}>
              <Periodes />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/classes"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="classes" native={SchoolClassesIOS}>
              <Classes />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/programmes"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="programmes" native={SchoolProgrammesIOS}>
              <ProgrammeClasses />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/matieres"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="matieres" native={SchoolSubjectsIOS}>
              <Matieres />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/eleves"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="eleves" native={SchoolStudentsIOS}>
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
              <SchoolScreen id="enseignants" native={SchoolTeachersIOS}>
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
              <SchoolScreen id="parents" native={SchoolParentsIOS}>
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
              <SchoolScreen id="edt" native={SchoolTimetableIOS}>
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
              <SchoolScreen id="bulletins" native={SchoolBulletinsIOS}>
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
                  <SchoolCahierIOS />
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
              <SchoolScreen id="statistiques" native={SchoolStatisticsIOS}>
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
              <SchoolScreen id="presences" native={SchoolAttendanceIOS}>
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
              <SchoolScreen id="examens" native={SchoolExamsIOS}>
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
              <SchoolScreen id="compositions" native={SchoolCompositionsIOS}>
              <CompositionsEcole />
              </SchoolScreen>
            </RequireAuth>
          }
        />
        <Route
          path="/saisie-enseignant"
          element={
            <RequireAuth roles={["school_admin"]}>
              <SchoolScreen id="saisie" native={SchoolTeacherEntryIOS}>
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
                  <TeacherExercisesIOS />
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
                  <TeacherTodoIOS />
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
                  <TeacherLessonIOS />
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
                  <TeacherStudentProfileIOS />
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
