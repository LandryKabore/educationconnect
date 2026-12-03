import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { fetchCurrentTrimester } from "@/native/eleve/data";
import { PERIODS, fetchUnreadMessages, loadSnapshot } from "./data";

/** TimelineView(.everyMinute): the current time, refreshed every minute. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** TeacherLessons.load, shared by Ma journée, À faire and Appel. */
export function useTeacherSnapshot() {
  const { user, schoolId } = useAuth();
  return useQuery({
    queryKey: ["enseignant", "snapshot", user?.id, schoolId],
    enabled: !!user?.id,
    queryFn: () => loadSnapshot(user!.id, schoolId),
    refetchOnWindowFocus: true,
  });
}

export function useUnreadMessages() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["enseignant", "unread", user?.id],
    enabled: !!user?.id,
    queryFn: () => fetchUnreadMessages(user!.id),
  }).data ?? 0;
}

export function useDefaultPeriod() {
  const { data } = useQuery({
    queryKey: ["eleve", "trimestre-courant"],
    queryFn: fetchCurrentTrimester,
    staleTime: 3600_000,
  });
  return data && PERIODS.includes(data) ? data : "Trimestre 1";
}
