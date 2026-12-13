import { useEffect, useState } from "react";
import { Bell, Mic, Camera, Fingerprint } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { pushStatus } from "@/lib/notifications";
import { t } from "@/lib/i18n";

/** What the browser says about a permission today ("unknown" = it can't tell; it will ask). */
type PermState = "granted" | "denied" | "prompt" | "unknown";

async function queryPermission(name: "camera" | "microphone"): Promise<PermState> {
  try {
    const s = await navigator.permissions?.query({ name: name as PermissionName });
    return (s?.state as PermState) ?? "unknown";
  } catch {
    return "unknown"; // Firefox and older Safari can't query camera / microphone
  }
}

function stateLabel(s: PermState): string {
  if (s === "granted") return t("Allowed");
  if (s === "denied") return t("Blocked");
  return t("Asks when needed");
}

/**
 * Settings > Privacy > Data & Privacy > App permissions: every permission the app can ask for,
 * why, when it is asked, and whether this device allows it now. Nothing here asks for a
 * permission by itself (the founder's rule from Chat B: only a real tap on the feature asks).
 */
export function AppPermissions() {
  const navigate = useNavigate();
  const [mic, setMic] = useState<PermState>("unknown");
  const [cam, setCam] = useState<PermState>("unknown");
  const native = Capacitor.isNativePlatform();
  const push = native ? "unsupported" : pushStatus();
  const pushState: PermState = push === "granted" ? "granted" : push === "denied" ? "denied" : push === "default" ? "prompt" : "unknown";

  useEffect(() => {
    let live = true;
    void queryPermission("microphone").then((s) => live && setMic(s));
    void queryPermission("camera").then((s) => live && setCam(s));
    return () => {
      live = false;
    };
  }, []);

  const blocked = [mic, cam, pushState].includes("denied");

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-6">
      <p className="px-4 text-[15px] leading-snug text-muted-foreground">
        {t("Dream Pocket asks for a permission only when you use the feature that needs it. You can change these at any time.")}
      </p>

      <SettingsGroup>
        <SettingsRow
          icon={Bell}
          iconBg="bg-red-500"
          title={t("Notifications")}
          description={t("Reminders, budget alerts and family updates. Asked when you turn notifications on.")}
          value={push === "ios-install" || push === "unsupported" ? undefined : stateLabel(pushState)}
          onClick={() => navigate({ to: "/settings", search: { view: "notifications" } })}
        />
        <SettingsRow
          icon={Mic}
          iconBg="bg-orange-500"
          title={t("Microphone")}
          description={t("Only while you speak an expense. The recording is not kept.")}
          value={stateLabel(mic)}
        />
        <SettingsRow
          icon={Camera}
          iconBg="bg-blue-500"
          title={t("Camera and photos")}
          description={t("Only when you scan a bill or add a photo. You choose each picture.")}
          value={stateLabel(cam)}
        />
        <SettingsRow
          icon={Fingerprint}
          iconBg="bg-emerald-500"
          title={t("Fingerprint or face")}
          description={t("Only for App Lock. Your phone does the check; Dream Pocket never sees your fingerprint or face.")}
          onClick={() => navigate({ to: "/settings", search: { view: "privacy" } })}
        />
      </SettingsGroup>

      {blocked && (
        <p className="px-4 text-[13px] leading-snug text-muted-foreground">
          {t("To allow a blocked permission, open your browser's site settings for Dream Pocket (or your phone's Settings > Apps > Dream Pocket) and set it to Allow.")}
        </p>
      )}
    </div>
  );
}
