import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { eduConfirm } from "@/native/common/EduFormSheet";

/** iOS openSupport: confirm sheet, then the app opens the school as its administration (amber banner « Quitter »). */
export function useOpenSupport() {
  const { enterSupportMode } = useAuth();
  const navigate = useNavigate();
  return async (schoolId: string) => {
    const ok = await eduConfirm({
      title: "Ouvrir le mode support ?",
      message: "Vous verrez l’école comme son administration. Toutes vos actions seront faites comme administrateur de l’école. Le bandeau en haut de l’écran permet de quitter le mode support.",
      confirm: "Ouvrir l’école",
      destructive: false,
    });
    if (!ok) return;
    await new Promise((r) => setTimeout(r, 350));
    enterSupportMode(schoolId);
    navigate("/ecole", { replace: true });
  };
}
