import { Headphones } from "lucide-react";

/** iOS RoleShellView.supportBanner: amber strip « Mode support », the school, « Quitter » (white button, amber text). 48 px high. */
export function NativeSupportBanner({ schoolName, onQuit }: { schoolName?: string | null; onQuit: () => void }) {
  return (
    <div className="fixed inset-x-0 top-0 z-[60] flex h-12 items-center gap-2.5 bg-[#b45309] px-4 text-white" role="status">
      <Headphones className="h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="text-[12px] font-bold">Mode support</p>
        <p className="line-clamp-2 text-[11px]">Vous consultez « {schoolName ?? "l’école"} » comme administrateur.</p>
      </div>
      <button type="button" aria-label="Quitter le mode support" onClick={onQuit} className="flex min-h-[44px] items-center">
        <span className="flex min-h-[30px] items-center rounded-[6px] px-2.5 text-[12px] font-bold" style={{ background: "#ffffff", color: "#b45309" }}>
          Quitter
        </span>
      </button>
    </div>
  );
}
