import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { usePresencePendingChanges } from "@/hooks/usePresenceRealtime";
import { AttendanceOverview } from "@/components/AttendanceOverview";
import { AttendanceBoard } from "@/components/AttendanceBoard";
import { PageHeader } from "@/components/ui";
import { isNativeApp } from "@/lib/platform";

export default function MesPresences() {
  const { user } = useAuth();
  const { markSeen } = usePresencePendingChanges();

  useEffect(() => {
    markSeen();
  }, [markSeen]);

  // Android: the iOS Présences (web AttendanceBoard + guided tour + « Écrire à l’école »)
  if (isNativeApp()) {
    return (
      <div className="pb-8">
        <AttendanceBoard studentId={user?.id} keyRoot="mes-presences" audience="student" title="Mes présences" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      {isNativeApp() ? null : (
        <PageHeader
          title="Mes présences"
          subtitle="Ton taux de présence, tes absences et tes retards"
        />
      )}
      <AttendanceOverview keyRoot="mes-presences" studentId={user?.id} audience="student" />
    </div>
  );
}
