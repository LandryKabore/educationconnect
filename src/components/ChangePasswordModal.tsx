import { useState } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { PASSWORD_RULES, isPasswordStrong } from "@/lib/passwordRules";
import { cn } from "@/lib/utils";
import { Button, Label, PasswordInput } from "@/components/ui";

/** Change your own password from Profil: the current one first, then the new one twice. */
export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const { user, completePasswordChange } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const strong = isPasswordStrong(next);
  const same = next.length > 0 && next === confirm;
  const canSubmit = !!current && strong && same && next !== current && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email || !canSubmit) return;
    setBusy(true);
    setError("");
    const { error: authError } = await supabase.auth.signInWithPassword({ email: user.email, password: current });
    if (authError) {
      setBusy(false);
      setError("Mot de passe actuel incorrect.");
      return;
    }
    try {
      await completePasswordChange(next);
      toast.success("Mot de passe changé");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de changer le mot de passe.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title="Changer le mot de passe" onClose={() => (busy ? undefined : onClose())}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <div>
          <Label htmlFor="pw-current">Mot de passe actuel</Label>
          <PasswordInput id="pw-current" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="pw-next">Nouveau mot de passe</Label>
          <PasswordInput id="pw-next" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(next);
              return (
                <li key={r.id} className={cn("flex items-center gap-1.5", ok ? "text-emerald-700" : "text-slate-500")}>
                  {ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                  {r.label}
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <Label htmlFor="pw-confirm">Confirmer le nouveau mot de passe</Label>
          <PasswordInput id="pw-confirm" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {confirm && !same ? <p className="mt-1 text-xs text-rose-700">Les deux mots de passe ne correspondent pas.</p> : null}
          {next && current && next === current ? <p className="mt-1 text-xs text-rose-700">Choisissez un mot de passe différent de l’actuel.</p> : null}
        </div>
        {error ? <p className="text-sm text-rose-700" aria-live="polite">{error}</p> : null}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            {busy ? "Vérification…" : "Changer le mot de passe"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
