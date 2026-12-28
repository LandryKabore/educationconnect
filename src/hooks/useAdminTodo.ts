import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { School } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export type PendingInvite = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  role: string;
  school_id: string | null;
  expires_at: string;
  created_at: string;
  ecoles: { name: string } | null;
};

export type NewReport = {
  id: string;
  created_at: string;
  role: string | null;
  route: string | null;
  message: string | null;
  school_id: string | null;
};

/** Schools created for tests: their name starts with « TEST ». */
export const isTestSchool = (x: { name: string }) => /^test\b/i.test(x.name.trim());

const HIDE_KEY = "edufaso.admin.hideTests";

/**
 * What the platform needs from a super admin today: unpaid or ending subscriptions,
 * schools with no administration, invitations about to expire, new signalements.
 * Shared by the « Aujourd'hui » page and the sidebar badge (same query keys, one fetch).
 */
export function useAdminTodo(enabled = true) {
  const [hideTests, setHideTestsState] = useState(() => localStorage.getItem(HIDE_KEY) !== "0");
  const setHideTests = (v: boolean) => {
    localStorage.setItem(HIDE_KEY, v ? "1" : "0");
    setHideTestsState(v);
  };

  const schoolsQ = useQuery({
    queryKey: ["ecoles"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("ecoles").select("*").order("name");
      if (error) throw error;
      return data as School[];
    },
  });

  const adminsQ = useQuery({
    queryKey: ["admin-dashboard-school-admins"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roles_utilisateurs")
        .select("school_id")
        .eq("role", "school_admin")
        .eq("active", true);
      if (error) throw error;
      return (data ?? []) as { school_id: string | null }[];
    },
  });

  const invitesQ = useQuery({
    queryKey: ["admin-dashboard-pending-invites"],
    enabled,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invitations")
        .select("id, email, first_name, last_name, role, school_id, expires_at, created_at, ecoles(name)")
        .is("accepted_at", null)
        .is("cancelled_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("expires_at", { ascending: true })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as PendingInvite[];
    },
  });

  const reportsQ = useQuery({
    queryKey: ["admin-today-new-reports"],
    enabled,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("signalements")
        .select("id, created_at, role, route, message, school_id")
        .eq("status", "nouveau")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as NewReport[];
    },
  });

  const allSchools = schoolsQ.data ?? [];
  const testIds = useMemo(() => new Set(allSchools.filter(isTestSchool).map((x) => x.id)), [allSchools]);
  const keep = (schoolId: string | null) => !hideTests || !schoolId || !testIds.has(schoolId);

  const data = useMemo(() => {
    const now = Date.now();
    const schools = allSchools.filter((x) => keep(x.id));
    const active = schools.filter((x) => x.active);
    const withAdmin = new Set((adminsQ.data ?? []).map((r) => r.school_id).filter(Boolean) as string[]);
    const invites = (invitesQ.data ?? []).filter((i) => keep(i.school_id));
    const reports = (reportsQ.data ?? []).filter((r) => keep(r.school_id));

    const pastDue = active.filter((x) => x.billing_status === "past_due");
    const endingSoon = active.filter((x) => {
      if (!x.subscription_ends_at || x.billing_status === "cancelled") return false;
      const left = new Date(x.subscription_ends_at).getTime() - now;
      return left >= 0 && left < 30 * DAY_MS;
    });
    const withoutAdmin = active.filter((x) => !withAdmin.has(x.id));
    const expiring = invites.filter((i) => new Date(i.expires_at).getTime() - now < 2 * DAY_MS);

    return {
      schools,
      active,
      withAdmin,
      invites,
      reports,
      pastDue,
      endingSoon,
      withoutAdmin,
      expiring,
      count: pastDue.length + endingSoon.length + withoutAdmin.length + expiring.length + reports.length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSchools, adminsQ.data, invitesQ.data, reportsQ.data, hideTests, testIds]);

  return {
    ...data,
    testCount: testIds.size,
    hideTests,
    setHideTests,
    loading: schoolsQ.isLoading || adminsQ.isLoading || invitesQ.isLoading || reportsQ.isLoading,
  };
}
