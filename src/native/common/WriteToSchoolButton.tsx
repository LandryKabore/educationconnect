import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, PenSquare } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { EduFormSheet, EduSheetSection } from "./EduFormSheet";
import { EDU, T } from "./theme";

/** The school's active administrators (one recipient « Administration »). */
export async function fetchSchoolAdminIds(schoolId: string, exclude?: string): Promise<string[]> {
  const { data } = await supabase
    .from("roles_utilisateurs")
    .select("user_id")
    .eq("school_id", schoolId)
    .eq("role", "school_admin")
    .eq("active", true);
  return [...new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id))].filter((id) => id !== exclude);
}

/**
 * Sends one message to « Administration »: one row per administrator, same thread_id, so every
 * administrator sees it and the sender sees a single discussion « Administration ».
 */
export async function sendToAdministration(opts: { schoolId: string; senderId: string; subject: string | null; body: string }) {
  const admins = await fetchSchoolAdminIds(opts.schoolId, opts.senderId);
  if (admins.length === 0) throw new Error("Aucun administrateur dans cette école.");
  const thread = crypto.randomUUID();
  const { error } = await supabase.from("messages").insert(
    admins.map((id) => ({
      school_id: opts.schoolId,
      sender_id: opts.senderId,
      recipient_id: id,
      subject: opts.subject,
      body: opts.body,
      allow_replies: true,
      is_announcement: false,
      is_cc: false,
      thread_id: thread,
    })),
  );
  if (error) throw error;
}

/**
 * « Écrire à l’école » (iOS WriteToSchoolButton): opens a message to the administration with the
 * subject and text already written (e.g. an absence to justify); « Message envoyé » once sent.
 */
export function WriteToSchoolButton({
  title = "Écrire à l’école",
  subject,
  message,
  className,
}: {
  title?: string;
  subject: string;
  message: string;
  className?: string;
}) {
  const { user, schoolId, role } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [subj, setSubj] = useState(subject);
  const [body, setBody] = useState(message);
  const tu = role === "student";

  const send = async () => {
    if (!user || !schoolId || !body.trim()) return;
    setBusy(true);
    try {
      await sendToAdministration({ schoolId, senderId: user.id, subject: subj.trim() || null, body: body.trim() });
      setOpen(false);
      setSent(true);
      void qc.invalidateQueries({ queryKey: ["messages-sent"] });
      void qc.invalidateQueries({ queryKey: ["messages-inbox"] });
      toast.success("Message envoyé à l’administration");
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Envoi impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSubj(subject);
          setBody(message);
          setOpen(true);
        }}
        className={cn("flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] text-[15px] font-semibold text-white", className)}
        style={{ backgroundColor: EDU.teal }}
      >
        {sent ? <Check className="h-4 w-4" strokeWidth={3} /> : <PenSquare className="h-4 w-4" />}
        {sent ? "Message envoyé" : title}
      </button>
      <EduFormSheet
        open={open}
        title="Nouveau message"
        subtitle="À : Administration"
        primary="Envoyer"
        busy={busy}
        primaryDisabled={!body.trim()}
        onClose={() => setOpen(false)}
        onPrimary={() => void send()}
        size="large"
      >
        <EduSheetSection title="Objet">
          <input
            value={subj}
            onChange={(e) => setSubj(e.target.value)}
            placeholder="Objet (facultatif)"
            className={cn("min-h-[26px] w-full bg-transparent text-[17px] outline-none", T.ink)}
          />
        </EduSheetSection>
        <EduSheetSection title="Message">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={7}
            placeholder={tu ? "Écris ton message…" : "Écrivez votre message…"}
            className={cn("w-full resize-none bg-transparent text-[17px] outline-none", T.ink)}
          />
        </EduSheetSection>
      </EduFormSheet>
    </>
  );
}
