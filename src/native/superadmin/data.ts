import { supabase } from "@/lib/supabase";

/** A school as the super admin sees it (table ecoles), like iOS PlatformSchool. */
export type PSchool = {
  id: string;
  name: string;
  code?: string | null;
  school_type?: string | null;
  region?: string | null;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  active?: boolean | null;
  billing_status?: string | null;
  plan?: string | null;
  subscription_ends_at?: string | null;
  created_at?: string | null;
};
export const isActive = (s: { active?: boolean | null }) => s.active !== false;
export const placeOf = (s: PSchool) => [s.city, s.region].filter((x) => !!x).join(" · ");

export type PInvite = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  role: string;
  school_id: string | null;
  expires_at: string;
  accepted_at?: string | null;
  created_at?: string | null;
  token?: string;
  ecoles?: { name: string | null } | null;
};
export const inviteName = (i: { first_name?: string | null; last_name?: string | null }) => `${i.first_name ?? ""} ${i.last_name ?? ""}`.trim();

export async function fetchSchools(cols = "*") {
  const { data, error } = await supabase.from("ecoles").select(cols).order("name");
  if (error) throw error;
  return (data ?? []) as unknown as PSchool[];
}

/** school_id of every active school admin role (one entry per admin). */
export async function fetchAdminSchoolIds() {
  const { data, error } = await supabase.from("roles_utilisateurs").select("school_id").eq("role", "school_admin").eq("active", true);
  if (error) throw error;
  return ((data ?? []) as { school_id: string | null }[]).map((r) => r.school_id);
}

export function pendingInvites(cols: string) {
  return supabase.from("invitations").select(cols).is("accepted_at", null).is("cancelled_at", null).gt("expires_at", new Date().toISOString());
}

export const ROLE_LABEL: Record<string, string> = {
  super_admin: "Super admin",
  school_admin: "Administration",
  teacher: "Enseignant",
  student: "Élève",
  parent: "Parent",
  none: "Sans rôle actif",
};
export const roleLabel = (r: string) => ROLE_LABEL[r] ?? r;
