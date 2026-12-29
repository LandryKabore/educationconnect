import {
  KeyRound,
  Lock,
  LockOpen,
  Mail,
  School,
  ShieldCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

/** How the Journal d'audit (and a school's « Activité ») words each recorded action. */
export type Category = "comptes" | "eleves" | "invitations" | "ecoles";

export const CATEGORY_LABEL: Record<Category, string> = {
  comptes: "Comptes",
  eleves: "Élèves",
  invitations: "Invitations",
  ecoles: "Écoles et abonnements",
};

/** How each recorded action reads. `who` is the target (a person, an invitation, a school). */
export const ACTIONS: Record<string, { cat: Category; icon: LucideIcon; tone: string; text: (who: string) => string }> = {
  lock_user: { cat: "comptes", icon: Lock, tone: "bg-rose-50 text-rose-700", text: (w) => `a verrouillé le compte de ${w}` },
  unlock_user: { cat: "comptes", icon: LockOpen, tone: "bg-emerald-50 text-emerald-700", text: (w) => `a déverrouillé le compte de ${w}` },
  reset_password: { cat: "comptes", icon: KeyRound, tone: "bg-amber-50 text-amber-800", text: (w) => `a réinitialisé le mot de passe de ${w}` },
  force_password_change: { cat: "comptes", icon: KeyRound, tone: "bg-amber-50 text-amber-800", text: (w) => `a demandé à ${w} de changer de mot de passe` },
  recovery_link: { cat: "comptes", icon: KeyRound, tone: "bg-amber-50 text-amber-800", text: (w) => `a créé un lien de récupération pour ${w}` },
  create_user: { cat: "comptes", icon: UserPlus, tone: "bg-brand-50 text-brand-800", text: (w) => `a créé le compte de ${w}` },
  give_student_account: { cat: "comptes", icon: UserPlus, tone: "bg-brand-50 text-brand-800", text: (w) => `a donné un compte élève à ${w}` },
  make_student_family_managed: { cat: "comptes", icon: Users, tone: "bg-brand-50 text-brand-800", text: (w) => `a confié le compte de ${w} à sa famille` },
  student_exit: { cat: "eleves", icon: Users, tone: "bg-slate-100 text-slate-700", text: (w) => `a enregistré le départ de ${w}` },
  year_prepared: { cat: "ecoles", icon: School, tone: "bg-sky-50 text-sky-800", text: (w) => `a préparé la rentrée de ${w}` },
  year_started: { cat: "ecoles", icon: School, tone: "bg-emerald-50 text-emerald-700", text: (w) => `a commencé la nouvelle année de ${w}` },
  student_reinstate: { cat: "eleves", icon: Users, tone: "bg-emerald-50 text-emerald-700", text: (w) => `a réintégré ${w}` },
  family_accounts_level: { cat: "eleves", icon: Users, tone: "bg-slate-100 text-slate-700", text: (w) => `a changé le niveau des comptes famille de ${w}` },
  cancel_invite: { cat: "invitations", icon: Mail, tone: "bg-slate-100 text-slate-700", text: (w) => `a annulé l’invitation de ${w}` },
  remove_super_admin: { cat: "comptes", icon: ShieldCheck, tone: "bg-rose-50 text-rose-700", text: (w) => `a retiré l’accès super administrateur de ${w}` },
  restore_super_admin: { cat: "comptes", icon: ShieldCheck, tone: "bg-emerald-50 text-emerald-700", text: (w) => `a rendu l’accès super administrateur à ${w}` },
  update_billing: { cat: "ecoles", icon: School, tone: "bg-sky-50 text-sky-800", text: (w) => `a modifié l’abonnement de ${w}` },
  permission_modifiee: { cat: "ecoles", icon: ShieldCheck, tone: "bg-sky-50 text-sky-800", text: (w) => `a modifié les permissions de ${w}` },
  update_settings: { cat: "ecoles", icon: ShieldCheck, tone: "bg-sky-50 text-sky-800", text: () => "a modifié les paramètres de la plateforme" },
};
export const UNKNOWN = { cat: "comptes" as Category, icon: ShieldCheck, tone: "bg-slate-100 text-slate-700", text: (w: string) => `action sur ${w}` };

