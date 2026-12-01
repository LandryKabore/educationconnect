/* Harness only (not shipped): the Android super admin screens on fake data, for screenshots. */
import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Menu } from "lucide-react";
import "@/index.css";
import { supabase } from "@/lib/supabase";
import { AuthContext, type AuthState } from "@/contexts/AuthContext";
import { EduSheetHost } from "@/native/common";
import { installFake, TABLES, RPCS } from "./fake";
import PlatformHomeIOS from "@/native/superadmin/PlatformHomeIOS";
import PlatformSchoolsIOS from "@/native/superadmin/PlatformSchoolsIOS";
import PlatformSchoolDetailIOS from "@/native/superadmin/PlatformSchoolDetailIOS";
import PlatformUsersIOS from "@/native/superadmin/PlatformUsersIOS";
import PlatformInvitesIOS from "@/native/superadmin/PlatformInvitesIOS";
import PlatformReportsIOS from "@/native/superadmin/PlatformReportsIOS";
import PlatformBillingIOS from "@/native/superadmin/PlatformBillingIOS";
import PlatformSettingsIOS from "@/native/superadmin/PlatformSettingsIOS";
import PlatformAuditIOS from "@/native/superadmin/PlatformAuditIOS";
import PlatformSuperAdminsIOS from "@/native/superadmin/PlatformSuperAdminsIOS";

installFake(supabase as unknown as Record<string, unknown>);
document.documentElement.classList.add("native-app");
const q = new URLSearchParams(location.search);
const path = q.get("path") ?? "/admin";
const tour = q.get("tour");
const realGet = Storage.prototype.getItem;
Storage.prototype.getItem = function (k: string) {
  const m = /^edufaso\.tour\.(.+)\.v\d+$/.exec(k);
  if (m) return m[1] === tour ? null : "1";
  return realGet.call(this, k);
};
const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
const inDays = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

const S = (id: string, name: string, code: string, school_type: string, city: string, region: string, o: Record<string, unknown> = {}) => ({
  id, name, code, school_type, city, region, address: "Secteur 15", phone: "+226 25 30 00 00", email: `contact@${code.toLowerCase()}.bf`, active: true, plan: "standard", billing_status: "active", subscription_ends_at: inDays(200), created_at: ago(90), ...o,
});
TABLES.ecoles = [
  S("sc1", "Lycée Philippe Zinda Kaboré", "LPZK", "secondaire", "Ouagadougou", "Centre", { created_at: ago(3) }),
  S("sc2", "École primaire Wend-Panga", "EP-WP", "primaire", "Koudougou", "Centre-Ouest", { billing_status: "trial", plan: "essai", subscription_ends_at: inDays(12), created_at: ago(8) }),
  S("sc3", "Complexe scolaire Saint-Joseph", "CS-SJ", "mixte", "Bobo-Dioulasso", "Hauts-Bassins", { billing_status: "past_due", created_at: ago(20) }),
  S("sc4", "Lycée technique de Ouahigouya", "LT-OHG", "technique", "Ouahigouya", "Nord", { plan: "premium", created_at: ago(45) }),
  S("sc5", "Collège Notre-Dame de Kologh-Naba", "CNDK", "secondaire", "Ouagadougou", "Centre", { active: false, billing_status: "cancelled", subscription_ends_at: null, created_at: ago(120) }),
  S("sc6", "École Les Bambins de Fada", "ELB-FADA", "primaire", "Fada N’Gourma", "Est", { billing_status: "trial", plan: "essai", subscription_ends_at: null, created_at: ago(2) }),
];
const P = (first_name: string, last_name: string, email: string, active = true) => ({ first_name, last_name, email, active });
TABLES.roles_utilisateurs = [
  { id: "ra1", user_id: "u1", role: "school_admin", school_id: "sc1", active: true, profils: P("Aminata", "Ouédraogo", "a.ouedraogo@lpzk.bf") },
  { id: "ra2", user_id: "u2", role: "school_admin", school_id: "sc1", active: true, profils: P("Issa", "Compaoré", "i.compaore@lpzk.bf") },
  { id: "ra3", user_id: "u3", role: "school_admin", school_id: "sc3", active: true, profils: P("Joseph", "Sawadogo", "direction@cs-sj.bf") },
  { id: "ra4", user_id: "u4", role: "school_admin", school_id: "sc4", active: true, profils: P("Mariam", "Traoré", "m.traore@lt-ohg.bf") },
  { id: "rs1", user_id: "k1", role: "super_admin", school_id: null, active: true, profils: P("Kalam", "Largouet", "kalam@lmk-softwares.com") },
  { id: "rs2", user_id: "k2", role: "super_admin", school_id: null, active: true, profils: P("Landry", "Kaboré", "landry@edufaso.bf") },
];
const I = (id: string, first_name: string, last_name: string, email: string, role: string, school_id: string | null, school: string | null, o: Record<string, unknown> = {}) => ({
  id, first_name, last_name, email, role, school_id, ecoles: school ? { name: school } : null, token: `tok-${id}`, expires_at: inDays(6), created_at: ago(1), accepted_at: null, cancelled_at: null, ...o,
});
TABLES.invitations = [
  I("i1", "Salif", "Zongo", "direction@ep-wp.bf", "school_admin", "sc2", "École primaire Wend-Panga", { expires_at: inDays(1) }),
  I("i2", "Aïcha", "Nikiéma", "a.nikiema@lpzk.bf", "school_admin", "sc1", "Lycée Philippe Zinda Kaboré"),
  I("i3", "Rasmané", "Ilboudo", "r.ilboudo@edufaso.bf", "super_admin", null, null, { expires_at: inDays(5) }),
  I("i4", "Fatou", "Kiemtoré", "f.kiemtore@cs-sj.bf", "school_admin", "sc3", "Complexe scolaire Saint-Joseph", { accepted_at: ago(4) }),
  I("i5", "Hamado", "Sankara", "h.sankara@lt-ohg.bf", "school_admin", "sc4", "Lycée technique de Ouahigouya", { accepted_at: ago(11) }),
];
TABLES.ecole_modules = [
  { school_id: "sc1", module_key: "statistiques", enabled: false, settings: {} },
  { school_id: "sc1", module_key: "saisie_secretariat", enabled: false, settings: {} },
  { school_id: "sc2", module_key: "espace_classe", enabled: false, settings: {} },
];
TABLES.ecole_role_permissions = [
  { school_id: "sc1", module_key: "notes", role: "teacher", level: "consulter" },
  { school_id: "sc1", module_key: "messages", role: "student", level: "consulter" },
];
TABLES.platform_settings = [{ id: 1, invite_site_url: "https://edufaso.bf", app_name: "EduFaso", support_email: "support@edufaso.bf", default_year_label: "2026-2027" }];
const A = (id: string, h: number, action: string, entity_type: string, entity_id: string, details: Record<string, unknown>, actor_id = "k1") => ({ id, created_at: new Date(Date.now() - h * 3600000).toISOString(), actor_id, action, entity_type, entity_id, details });
TABLES.audit_logs = [
  A("l1", 2, "module_desactive", "ecole", "sc1", { module: "statistiques", aussi: [] }),
  A("l2", 5, "permission_modifiee", "ecole", "sc1", { module: "notes", role: "teacher", niveau: "consulter" }),
  A("l3", 26, "update_billing", "school", "sc3", { plan: "standard", billing_status: "past_due", subscription_ends_at: null }, "k2"),
  A("l4", 50, "update_settings", "platform_settings", "1", { app_name: "EduFaso", invite_site_url: "https://edufaso.bf" }),
  A("l5", 75, "module_active", "ecole", "sc4", { module: "compositions", aussi: ["Notes"] }, "k2"),
];
TABLES.profils = [{ id: "k1", first_name: "Kalam", last_name: "Largouet" }, { id: "k2", first_name: "Landry", last_name: "Kaboré" }];
const U = (id: string, first_name: string, last_name: string, email: string, roles: { role: string; school_id: string | null }[], schoolNames: string[], o: Record<string, unknown> = {}) => ({
  id, first_name, last_name, email, active: true, must_change_password: false, roles: roles.map((r, i) => ({ id: `${id}-r${i}`, user_id: id, active: true, ...r })), schoolNames, schoolIds: roles.map((r) => r.school_id), classId: null, className: null, classSchoolId: null, ...o,
});
RPCS.ef_admin_users_page = {
  total: 57,
  rows: [
    U("u1", "Aminata", "Ouédraogo", "a.ouedraogo@lpzk.bf", [{ role: "school_admin", school_id: "sc1" }], ["Lycée Philippe Zinda Kaboré"]),
    U("u2", "Issa", "Compaoré", "i.compaore@lpzk.bf", [{ role: "school_admin", school_id: "sc1" }, { role: "teacher", school_id: "sc1" }], ["Lycée Philippe Zinda Kaboré"], { must_change_password: true }),
    U("u3", "Joseph", "Sawadogo", "direction@cs-sj.bf", [{ role: "school_admin", school_id: "sc3" }], ["Complexe scolaire Saint-Joseph"], { active: false }),
    U("u4", "Mariam", "Traoré", "m.traore@lt-ohg.bf", [{ role: "school_admin", school_id: "sc4" }], ["Lycée technique de Ouahigouya"]),
  ],
};
RPCS.ef_admin_users_facets = {
  roleCounts: { super_admin: 2, school_admin: 57, teacher: 412, student: 6890, parent: 5120, none: 14 },
  schools: TABLES.ecoles.map((s, i) => ({ id: s.id, name: s.name, count: [18, 9, 12, 8, 6, 4][i] })),
  classes: [],
  noClass: 0,
};

const TITLES: [RegExp, string][] = [[/^\/admin$/, "Tableau de bord"], [/^\/admin\/ecoles\/.+/, "Lycée Philippe Zinda Kaboré"], [/^\/admin\/ecoles$/, "Écoles"], [/^\/admin\/utilisateurs/, "Utilisateurs"], [/^\/admin\/invitations/, "Invitations"], [/^\/admin\/rapports/, "Rapports"], [/^\/admin\/abonnements/, "Abonnements"], [/^\/admin\/parametres/, "Paramètres"], [/^\/admin\/audit/, "Journal d’audit"], [/^\/admin\/super-admins/, "Super admins"]];
const auth = {
  user: { id: "k1", email: "kalam@lmk-softwares.com" }, role: "super_admin", realRole: "super_admin", roles: [{ role: "super_admin", school_id: null, active: true }], loading: false, session: { user: { id: "k1" } },
  profile: { id: "k1", first_name: "Kalam", last_name: "Largouet", role: "super_admin" }, schoolId: null, schools: [], refreshProfile: async () => {}, supportSchoolId: null, homePath: "/admin",
  enterSupportMode: () => {}, exitSupportMode: () => {},
} as unknown as AuthState;

function Shell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-[#eef2f6] dark:bg-[var(--bg)]">
      <header className="sticky top-0 z-30 flex h-[52px] items-center gap-3 border-b border-slate-200/70 bg-white/95 px-4 backdrop-blur dark:border-[var(--border)] dark:bg-[var(--surface)]/95">
        <Menu className="h-6 w-6 text-slate-900 dark:text-slate-100" />
        <span className="flex-1 truncate text-center text-[17px] font-semibold text-slate-900 dark:text-slate-50">{pathname === "/admin" ? <img src="/edufaso-logo-tight.png" alt="EduFaso" className="mx-auto h-7" /> : TITLES.find(([r]) => r.test(pathname))?.[1] ?? "EduFaso"}</span>
        <span className="w-6" />
      </header>
      <main className="px-4 pb-8 pt-3">{children}</main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[path]}>
          <Shell>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/admin" element={<PlatformHomeIOS />} />
                <Route path="/admin/ecoles" element={<PlatformSchoolsIOS />} />
                <Route path="/admin/ecoles/:id" element={<PlatformSchoolDetailIOS />} />
                <Route path="/admin/utilisateurs" element={<PlatformUsersIOS />} />
                <Route path="/admin/invitations" element={<PlatformInvitesIOS />} />
                <Route path="/admin/rapports" element={<PlatformReportsIOS />} />
                <Route path="/admin/abonnements" element={<PlatformBillingIOS />} />
                <Route path="/admin/parametres" element={<PlatformSettingsIOS />} />
                <Route path="/admin/audit" element={<PlatformAuditIOS />} />
                <Route path="/admin/super-admins" element={<PlatformSuperAdminsIOS />} />
              </Routes>
            </Suspense>
          </Shell>
          <EduSheetHost />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  </StrictMode>,
);
