import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { APP_PUBLIC_URL, WEBSITE_URL } from "@/lib/config";
import { toAuthEmail } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, Card, Input, Label } from "@/components/ui";
import { ThemeToggle } from "@/components/ThemeToggle";

function recoveryRedirectUrl() {
  const base =
    (APP_PUBLIC_URL || WEBSITE_URL || window.location.origin).replace(/\/$/, "");
  return `${base}/reinitialiser-mot-de-passe`;
}

export default function MotDePasseOublie() {
  const [identifiant, setIdentifiant] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = identifiant.trim();
    if (!raw) return;

    const email = toAuthEmail(raw);
    const isLocalAuth = email.endsWith("@edufaso.local");

    setSubmitting(true);
    try {
      if (isLocalAuth) {
        // School-issued IDs have no deliverable mailbox — don't call Auth.
        setSent(true);
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: recoveryRedirectUrl(),
      });
      if (error) throw error;
      setSent(true);
    } catch {
      toast.error("Impossible d’envoyer le lien. Réessayez ou contactez l’établissement.");
    } finally {
      setSubmitting(false);
    }
  };

  const email = toAuthEmail(identifiant.trim());
  const isLocalAuth = email.endsWith("@edufaso.local");

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 to-slate-100 px-4 pb-[max(4rem,env(safe-area-inset-bottom))] pt-[max(4rem,env(safe-area-inset-top))] dark:from-[#243044] dark:to-[#1a2030]">
      <div className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))]">
        <ThemeToggle className="min-h-11 min-w-11 justify-center" />
      </div>
      <Card className="w-full max-w-sm border-t-4 border-t-navy-700 p-6 shadow-xl sm:p-8">
        <Link
          to="/connexion"
          className="-ml-1 mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-navy-700 hover:text-navy-800 hover:underline dark:text-slate-100 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Retour à la connexion
        </Link>

        <div className="mb-5 text-center">
          <BrandLogo
            file="edufaso-logo-tight.png"
            className="mx-auto h-24 w-auto max-w-[11rem] dark:rounded-2xl dark:px-4 dark:py-2"
          />
        </div>

        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Mot de passe oublié
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Indiquez l’identifiant ou l’e-mail de votre compte EduFaso.
        </p>

        {sent ? (
          <div className="mt-6 space-y-4">
            {isLocalAuth ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                <p className="font-medium">Identifiant scolaire</p>
                <p className="mt-1">
                  Les comptes créés par l’établissement (sans e-mail personnel)
                  ne peuvent pas recevoir de lien de réinitialisation. Contactez
                  l’administration de votre école pour obtenir un nouveau mot de
                  passe.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
                <p className="font-medium">Vérifiez votre boîte mail</p>
                <p className="mt-1">
                  Si un compte existe pour{" "}
                  <span className="font-medium">{identifiant.trim()}</span>, un
                  lien de réinitialisation vient d’être envoyé. Le lien expire
                  après quelques minutes.
                </p>
              </div>
            )}
            <Link
              to="/connexion"
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 text-sm font-semibold text-navy-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Retour à la connexion
            </Link>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mt-6 space-y-4"
          >
            <div>
              <Label htmlFor="identifiant" className="font-semibold text-slate-900">
                Identifiant ou e-mail
              </Label>
              <Input
                id="identifiant"
                value={identifiant}
                onChange={(e) => setIdentifiant(e.target.value)}
                autoComplete="username"
                className="h-12 border-slate-400 focus:border-navy-700 focus:ring-navy-700/20"
                required
              />
            </div>
            <p className="text-xs text-slate-500">
              Si vous vous connectez avec un identifiant scolaire (sans @),
              adressez-vous à votre établissement. Seuls les comptes liés à un
              vrai e-mail peuvent recevoir un lien de réinitialisation.
            </p>
            <Button
              type="submit"
              size="lg"
              className="w-full bg-navy-700 font-bold! hover:bg-navy-800"
              disabled={submitting}
            >
              {submitting ? "Envoi…" : "Envoyer le lien"}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
