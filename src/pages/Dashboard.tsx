import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_LABELS } from "@/lib/types";
import { Card, PageHeader } from "@/components/ui";
import { PortalGreeting } from "@/components/PortalGreeting";

const StudentHome = lazy(() => import("@/pages/eleve/StudentHome"));
const TeacherHome = lazy(() => import("@/pages/enseignant/TeacherHome"));
const ParentHome = lazy(() => import("@/pages/parent/ParentHome"));

export default function Dashboard() {
  const { role, schoolId } = useAuth();

  if (role === "student") {
    return (
      <Suspense fallback={<p className="text-slate-500">Chargement…</p>}>
        <StudentHome />
      </Suspense>
    );
  }
  if (role === "teacher") {
    return (
      <Suspense fallback={<p className="text-slate-500">Chargement…</p>}>
        <TeacherHome />
      </Suspense>
    );
  }
  if (role === "parent") {
    return (
      <Suspense fallback={<p className="text-slate-500">Chargement…</p>}>
        <ParentHome />
      </Suspense>
    );
  }

  return (
    <div>
      <PortalGreeting />
      <PageHeader
        title="Tableau de bord"
        subtitle={role ? ROLE_LABELS[role] : undefined}
      />

      {role === "school_admin" ? (
        <Card>
          <p className="text-sm text-slate-600">
            La vue d’ensemble de l’établissement se trouve dans{" "}
            <Link to="/ecole" className="font-medium text-brand-700 underline">
              Mon école
            </Link>
            .
          </p>
        </Card>
      ) : null}

      {!role && schoolId ? (
        <p className="mt-4 text-sm text-slate-500">Aucun rôle actif détecté.</p>
      ) : null}
    </div>
  );
}
