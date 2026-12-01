import { isNativeApp } from "@/lib/platform";
import { eduConfirm } from "@/native/common/EduFormSheet";

/**
 * Android: the EduFaso confirmation sheet (iOS `.eduConfirm`); web: the unchanged `window.confirm(web)`.
 * Resolves true when the user confirms.
 */
export function askConfirm(web: string, sheet: { title: string; message?: string; confirm: string; destructive?: boolean }): Promise<boolean> {
  if (!isNativeApp()) return Promise.resolve(window.confirm(web));
  return eduConfirm({ title: sheet.title, message: sheet.message, confirm: sheet.confirm, destructive: sheet.destructive ?? true });
}
