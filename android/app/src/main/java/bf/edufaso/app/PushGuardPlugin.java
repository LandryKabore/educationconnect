package bf.edufaso.app;

import android.content.Context;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

/**
 * Exposes Firebase readiness and system bar theming so JS can:
 * - skip PushNotifications.register() when FirebaseApp is absent;
 * - keep Android status & navigation bars in sync with the .dark class.
 */
@CapacitorPlugin(name = "PushGuard")
public class PushGuardPlugin extends Plugin {
    @PluginMethod
    public void isFirebaseConfigured(PluginCall call) {
        boolean configured = false;
        try {
            Context context = getContext();
            int resId = context.getResources().getIdentifier(
                "google_app_id",
                "string",
                context.getPackageName()
            );
            if (resId != 0) {
                Class<?> cls = Class.forName("com.google.firebase.FirebaseApp");
                List<?> apps = (List<?>) cls.getMethod("getApps", Context.class).invoke(null, context);
                configured = apps != null && !apps.isEmpty();
            }
        } catch (Throwable ignored) {
            configured = false;
        }
        JSObject ret = new JSObject();
        ret.put("configured", configured);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncSystemBars(PluginCall call) {
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                window.setStatusBarColor(dark ? 0xFF242B3D : 0xFFFFFFFF);
                window.setNavigationBarColor(dark ? 0xFF1A2030 : 0xFFFFFFFF);
                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(window, window.getDecorView());
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!dark);
                    controller.setAppearanceLightNavigationBars(!dark);
                }
            } catch (Throwable ignored) {
            }
            call.resolve();
        });
    }
}
