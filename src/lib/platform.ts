import { Capacitor } from "@capacitor/core";

/** QA-only: force Capacitor native Android UI outside a real device/emulator. */
function qaForceNativeAndroid(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem("edufaso.qa.forceNativeAndroid") === "1") return true;
    return new URLSearchParams(window.location.search).get("nativeAndroid") === "1";
  } catch {
    return false;
  }
}

/** Apply Capacitor stubs so getPlatform()/isNativePlatform() match Android. Call once at boot. */
export function applyQaNativeAndroidStub(): void {
  if (!qaForceNativeAndroid()) return;
  const cap = Capacitor as unknown as {
    isNativePlatform: () => boolean;
    getPlatform: () => string;
  };
  cap.isNativePlatform = () => true;
  cap.getPlatform = () => "android";
}

/** True when running inside the packaged Electron desktop app. */
export function isDesktopApp() {
  if (typeof window === "undefined") return false;
  if (window.location.protocol === "file:") return true;
  return Boolean(
    (window as Window & { edufasoDesktop?: unknown }).edufasoDesktop,
  );
}

/**
 * True when running inside the Capacitor native shell (Android app).
 * False on the web, in the PWA and in Electron. Use it to gate native-only behavior.
 */
export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  if (qaForceNativeAndroid()) return true;
  return Capacitor.isNativePlatform();
}

/** Installing / downloading the app makes no sense inside the app itself. */
export function canShowInstallLinks(): boolean {
  return !isDesktopApp() && !isNativeApp();
}
