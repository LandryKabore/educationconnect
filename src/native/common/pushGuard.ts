import { registerPlugin } from "@capacitor/core";

export interface PushGuardPlugin {
  isFirebaseConfigured(): Promise<{ configured: boolean }>;
  syncSystemBars(opts: { dark: boolean }): Promise<void>;
}

export const PushGuard = registerPlugin<PushGuardPlugin>("PushGuard");
