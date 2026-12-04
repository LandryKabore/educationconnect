import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleHelp, KeyRound, UserPlus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { copyToClipboard } from "@/lib/clipboard";
import { useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { Loading } from "@/native/ecole/ui";
import { BannerWideButton, INK, Notices, PChip, PEmpty, PPanel, PRow, PlatformBanner, RED, errText, invoke, nameOf, sheetField } from "./kit";

/** Android « Super admins » = iOS PlatformSuperAdminsView (web AdminSuperAdmins). */
const STEPS: CoachMarkStep[] = [
  { id: "sa.list", icon: <KeyRound />, title: "Comptes actifs", message: "Les personnes qui ont accès à toute la plateforme EduFaso." },
  { id: "sa.invite", icon: <UserPlus />, title: "Inviter", message: "Envoyez une invitation par e-mail ; vous pouvez aussi copier le message." },
  { id: "sa.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type Row = { id: string; profils: { first_name: string | null; last_name: string | null; email: string | null; active: boolean | null } | null };

export default function PlatformSuperAdminsNative() {
  const [inviting, setInviting] = useState(false);
  const [f, setF] = useState({ first: "", last: "", email: "" });
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string | null; emailSent: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin-super-admins-ios"],
    queryFn: async () => {
      const { data, error } = await supabase.from("roles_utilisateurs").select("id, profils(first_name, last_name, email, active)").eq("role", "super_admin").eq("active", true);
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });
  const tour = useTabTour("admin-super-admins", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  if (!ready) return <Loading />;
  const admins = q.data ?? [];
  const invite = async () => {
    setSending(true);
    try {
      const res = await invoke<{ error?: string; emailMessage?: string; emailSent?: boolean }>("inviter-admin", { role: "super_admin", firstName: f.first.trim(), lastName: f.last.trim(), email: f.email.trim().toLowerCase() });
      setInviting(false);
      setResult({ message: res.emailMessage ?? null, emailSent: res.emailSent === true });
      void q.refetch();
    } catch (e) {
      setFormError(errText(e, "Invitation impossible"));
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title="Super administrateurs" subtitle="Comptes avec accès à la plateforme EduFaso." onHelp={tour.start} helpId="sa.help">
        <BannerWideButton icon={<UserPlus />} coach="sa.invite" onClick={() => { setF({ first: "", last: "", email: "" }); setFormError(null); setInviting(true); }}>
          Inviter un super administrateur
        </BannerWideButton>
      </PlatformBanner>
      <Notices notice={notice} error={q.error ? "Impossible de charger les super administrateurs." : null} />
      <PPanel icon={<KeyRound />} title="Comptes actifs" count={admins.length} coach="sa.list">
        {admins.length === 0 ? (
          <PEmpty text="Aucun super administrateur actif." />
        ) : (
          <div className="space-y-2">
            {admins.map((a) => (
              <PRow key={a.id} chevron={false} title={nameOf(a.profils) || "Sans nom"} subtitle={a.profils?.email} trailing={a.profils?.active === false ? <PChip tone="rose">Inactif</PChip> : <PChip tone="emerald">Actif</PChip>} />
            ))}
          </div>
        )}
      </PPanel>
      <EduFormSheet
        open={inviting}
        title="Inviter un super administrateur"
        subtitle="Il aura accès à toute la plateforme."
        primary={sending ? "Envoi…" : "Envoyer l’invitation"}
        primaryDisabled={!f.first.trim() || !f.last.trim() || !f.email.trim()}
        busy={sending}
        onPrimary={() => void invite()}
        onClose={() => setInviting(false)}
      >
        <EduSheetSection title="Super administrateur">
          <input className={sheetField} placeholder="Prénom" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} aria-label="Prénom" />
          <input className={sheetField} placeholder="Nom" value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} aria-label="Nom" />
          <input className={sheetField} type="email" autoCapitalize="none" placeholder="E-mail" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-label="E-mail" />
        </EduSheetSection>
        {formError ? <p className={cn("mt-3 px-1 text-[13px] font-semibold", RED)}>{formError}</p> : null}
      </EduFormSheet>
      <EduFormSheet
        open={!!result}
        title={result?.emailSent ? "Invitation envoyée" : "Invitation créée"}
        subtitle={result?.emailSent ? "L’e-mail est parti." : "E-mail non envoyé : copiez le message pour le partager."}
        primary="Copier le message"
        primaryDisabled={!result?.message}
        onPrimary={async () => {
          await copyToClipboard(result?.message ?? "");
          setResult(null);
          setNotice("Message copié.");
        }}
        onClose={() => setResult(null)}
      >
        <EduSheetSection title="Message d’invitation">
          <p className={cn("select-text whitespace-pre-wrap text-[12px]", INK)}>{result?.message ?? "—"}</p>
        </EduSheetSection>
      </EduFormSheet>
      {tour.overlay}
    </div>
  );
}
