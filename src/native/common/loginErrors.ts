/**
 * What went wrong when signing in (iOS 62e2afa, web d8b37fb): only real bad credentials read
 * « Identifiant ou mot de passe incorrect »; a lost connection says « Pas de connexion internet »,
 * too many attempts « Trop de tentatives », a server error « momentanément indisponible ».
 */
export const WRONG_CREDENTIALS = "Identifiant ou mot de passe incorrect";

export function signInErrorText(err: unknown, wrongCredentials: string = WRONG_CREDENTIALS): string {
  const e = err as { message?: string; status?: number; code?: string; name?: string } | null;
  const msg = (e?.message ?? "").toLowerCase();
  if (
    (typeof navigator !== "undefined" && navigator.onLine === false) ||
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    e?.name === "AuthRetryableFetchError"
  ) {
    return "Pas de connexion internet. Vérifiez votre connexion puis réessayez.";
  }
  if (e?.status === 429 || msg.includes("rate limit") || e?.code === "over_request_rate_limit") {
    return "Trop de tentatives. Réessayez dans quelques minutes.";
  }
  if (e?.code === "invalid_credentials" || msg.includes("invalid login") || msg.includes("invalid credentials")) {
    return wrongCredentials;
  }
  if (e?.status && e.status >= 500) return "Le service est momentanément indisponible. Réessayez dans un instant.";
  return wrongCredentials;
}
