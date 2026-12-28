import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ROLE_LABELS, type AppRole } from "@/lib/types";

type Lookup = {
  existing: boolean;
  locked?: boolean;
  roles?: { role: AppRole; schoolId: string | null; schoolName: string | null }[];
};

/** Under an invite form's e-mail: says when this address already has an EduFaso account, and what happens then. */
export function ExistingAccountNote({ email, role, schoolId }: { email: string; role: AppRole; schoolId: string | null }) {
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTyped(email.trim().toLowerCase()), 500);
    return () => clearTimeout(t);
  }, [email]);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed);

  const { data } = useQuery({
    queryKey: ["invite-lookup", typed],
    enabled: valid,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data: res, error } = await supabase.functions.invoke("inviter-admin", { body: { lookup: true, email: typed } });
      if (error) return { existing: false } as Lookup;
      return res as Lookup;
    },
  });
  if (!valid || !data?.existing) return null;

  const roles = data.roles ?? [];
  const already = roles.some((r) => r.role === role && (r.schoolId ?? null) === schoolId);
  const list = roles
    .map((r) => (r.schoolName && r.role !== "super_admin" ? `${ROLE_LABELS[r.role]} à ${r.schoolName}` : ROLE_LABELS[r.role]))
    .join(", ");

  const tone = already || data.locked ? "border-amber-300 bg-amber-50 text-amber-900" : "border-brand-200 bg-brand-50 text-brand-900";
  return (
    <div className={`mt-2 flex gap-2 rounded-md border px-3 py-2 text-xs ${tone}`}>
      <UserCheck className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        <span className="font-semibold">Compte EduFaso existant</span>
        {list ? ` : ${list}.` : "."}{" "}
        {data.locked
          ? "Ce compte est verrouillé : déverrouillez-le d’abord dans Utilisateurs."
          : already
            ? "Cette personne a déjà ce rôle ici."
            : "Le nouveau rôle s’ajoutera aux autres. Pas d’e-mail : l’invitation apparaît dans son application EduFaso, à accepter avec son mot de passe habituel."}
      </p>
    </div>
  );
}
