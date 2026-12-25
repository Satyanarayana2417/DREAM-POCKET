import { useCallback, useEffect, useSyncExternalStore } from "react";
import { tk } from "@/lib/i18n";
import { isAndroid, isDesktop, isIOS, isIOSSafari, isIPad, isIPhone, isNativeApp } from "@/lib/device";

export type DeviceType = "android" | "ios" | "desktop";
export type InstallStatus = "Installed" | "Installation Available" | "Not Installed";
export type InstallResult = "accepted" | "dismissed" | "guide" | "already-installed" | "unsupported";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

/**
 * One install state for the whole app, filled from the moment this file loads (the browser's
 * beforeinstallprompt event comes once, early, often before any screen that needs it is open).
 */
type State = { prompt: BeforeInstallPromptEvent | null; standalone: boolean; installed: boolean; sheet: boolean };
const inApp = () =>
  isNativeApp ||
  (typeof window !== "undefined" &&
    (window.matchMedia("(display-mode: standalone)").matches || (window.navigator as { standalone?: boolean }).standalone === true));

let state: State = { prompt: null, standalone: inApp(), installed: false, sheet: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // the app's own sheet asks first, then opens this browser popup
    set({ prompt: e as BeforeInstallPromptEvent, installed: false });
  });
  window.addEventListener("appinstalled", () => set({ installed: true, prompt: null }));
  window.matchMedia("(display-mode: standalone)").addEventListener?.("change", () => set({ standalone: inApp() }));
  // Android Chrome can tell that the app is already on the phone (manifest related_applications).
  const related = (navigator as { getInstalledRelatedApps?: () => Promise<unknown[]> }).getInstalledRelatedApps;
  if (related && !state.standalone) {
    related.call(navigator).then((apps) => apps.length && set({ installed: true })).catch(() => {});
  }
}

/** Opens the install sheet (Settings, Profile). */
export const openInstall = () => set({ sheet: true });
export const closeInstall = () => set({ sheet: false });
export const installState = () => state;

export function usePWAInstall() {
  const s = useSyncExternalStore(subscribe, installState, installState);
  useEffect(() => {
    if (inApp() !== state.standalone) set({ standalone: inApp() });
  }, []);

  const isInstalled = s.standalone || s.installed;
  // Values stay English (compared in code); show them with t(installStatus).
  let installStatus: InstallStatus = tk("Not Installed");
  if (isInstalled) installStatus = tk("Installed");
  else if (isIOS || s.prompt) installStatus = tk("Installation Available");

  /** Must be called from a tap: browsers open their install popup only for a real tap. */
  const promptInstall = useCallback(async (): Promise<InstallResult> => {
    if (state.standalone || state.installed) return "already-installed";
    if (isIOS) {
      openInstall();
      return "guide";
    }
    const event = state.prompt;
    if (!event) return "unsupported";
    try {
      await event.prompt();
      const { outcome } = await event.userChoice;
      // A prompt event works once; the browser sends a new one when it may ask again.
      set({ prompt: null, ...(outcome === "accepted" ? { installed: true } : {}) });
      return outcome;
    } catch (err) {
      console.error("Installation prompt error:", err);
      return "unsupported";
    }
  }, []);

  return {
    installStatus,
    isInstalled,
    isStandalone: s.standalone,
    deviceType: (isAndroid ? "android" : isIOS ? "ios" : "desktop") as DeviceType,
    isAndroid,
    isIOS,
    isIPhone,
    isIPad,
    isIOSSafari,
    isIOSOtherBrowser: isIOS && !isIOSSafari,
    isDesktop,
    sheetOpen: s.sheet,
    promptInstall,
    hasDeferredPrompt: !!s.prompt,
  };
}
