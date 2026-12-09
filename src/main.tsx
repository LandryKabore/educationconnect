import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/contexts/AuthProvider";
import { AppToaster } from "@/components/AppToaster";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import App from "@/App";
import { recordClientError } from "@/lib/errorBuffer";
import { applyQaNativeAndroidStub, isNativeApp } from "@/lib/platform";
import "@/i18n";
import "./index.css";

// Must run before isNativeApp()/Capacitor platform reads (cloud QA without KVM).
applyQaNativeAndroidStub();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: isNativeApp() ? 60_000 : 30_000,
      // keep screens cached for a while in the app: going back shows data instantly
      gcTime: isNativeApp() ? 30 * 60_000 : 5 * 60_000,
      retry: 1,
    },
  },
});

/** Catch async crashes that would otherwise leave a blank window. */
function installGlobalErrorHooks() {
  window.addEventListener("error", (event) => {
    console.error("[EduFaso] window error", event.error ?? event.message);
    recordClientError(event.error ?? event.message);
  });
  window.addEventListener("unhandledrejection", (event) => {
    console.error("[EduFaso] unhandled rejection", event.reason);
    recordClientError(event.reason);
  });
}

installGlobalErrorHooks();

/**
 * Android app: the web build registers a service worker that keeps serving an old bundle
 * from its cache, so an updated app would still show the previous screens. Drop it.
 */
if (isNativeApp() && "serviceWorker" in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then((regs) => Promise.all(regs.map((r) => r.unregister())))
    .then(() => ("caches" in window ? caches.keys() : []))
    .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    .catch(() => undefined);
}

const rootEl = document.getElementById("root");
if (!rootEl) {
  document.body.innerHTML =
    '<main style="font-family:system-ui;padding:2rem;max-width:28rem;margin:auto">' +
    "<h1>EduFaso</h1><p>Impossible de démarrer l’application (élément #root manquant).</p>" +
    '<button onclick="location.reload()">Recharger</button></main>';
} else {
  createRoot(rootEl).render(
    <StrictMode>
      <ErrorBoundary scope="root">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          storageKey="edufaso-theme"
        >
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <App />
              <AppToaster />
            </AuthProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
}
