import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { isNativeApp } from "@/lib/platform";
import { writeSelectedChild } from "@/lib/parentHome";
import { eduNotice } from "./EduFormSheet";
import {
  initPushListeners,
  onForegroundPush,
  requestAndRegisterPush,
  resolvePendingOpen,
  setPushFocus,
  takePendingOpen,
  usePushState,
} from "./push";

const PUSH_ROLES = new Set(["student", "parent", "teacher", "school_admin"]);

/**
 * Mount once inside the signed-in shell (AppShell). Android only:
 * registers the phone after sign-in, opens the screen of a tapped notification once the portal
 * is ready, says « Notification d’un autre compte » when it was sent to another account, and shows
 * notifications received while the app is open as an in-app banner.
 */
export function PushBridge() {
  const native = isNativeApp();
  const navigate = useNavigate();
  const { user, role, loading } = useAuth();
  const { pending } = usePushState();
  const registeredFor = useRef<string | null>(null);

  useEffect(() => {
    if (!native) return;
    void initPushListeners();
  }, [native]);

  // ask once per signed-in account
  useEffect(() => {
    if (!native || !user?.id || !role || !PUSH_ROLES.has(role)) return;
    if (registeredFor.current === user.id) return;
    registeredFor.current = user.id;
    void requestAndRegisterPush();
  }, [native, user?.id, role]);

  // a tapped notification
  useEffect(() => {
    if (!native || !pending || loading || !user?.id || !role) return;
    const p = takePendingOpen();
    if (!p) return;
    const r = resolvePendingOpen(p, { userId: user.id, role });
    if (!r) return;
    if ("otherAccount" in r) {
      void eduNotice("Notification d’un autre compte", r.otherAccount);
      return;
    }
    if (r.child) writeSelectedChild(r.child);
    setPushFocus(r.focus);
    navigate(r.route);
  }, [native, pending, loading, user?.id, role, navigate]);

  // app open: still show it (Android does not draw a banner for the app in front)
  useEffect(() => {
    if (!native) return;
    onForegroundPush((title, body, data) => {
      toast(title, {
        description: body,
        duration: 6000,
        action: {
          label: "Ouvrir",
          onClick: () => {
            // same path as a tap on the system notification
            void import("./push").then((m) => m.simulateTap(data));
          },
        },
      });
    });
    return () => onForegroundPush(null);
  }, [native]);

  return null;
}
