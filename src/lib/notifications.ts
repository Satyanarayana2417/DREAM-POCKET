import { getToken, deleteToken, onMessage } from "firebase/messaging";
import { doc, setDoc, deleteDoc, getDoc, collection, getDocs } from "firebase/firestore";
import { firebaseMessaging, firebaseDb } from "./firebase";
import { toast } from "sonner";
import { router } from "@/main";
import { t } from "./i18n";
import { Capacitor } from "@capacitor/core";

// Define the preferences interface
export interface NotificationPreferences {
  expenseReminders: boolean;
  incomeReminders: boolean;
  familyActivity: boolean;
  monthlySummary: boolean;
}

export const defaultPreferences: NotificationPreferences = {
  expenseReminders: true,
  incomeReminders: true,
  familyActivity: true,
  monthlySummary: true,
};

/** A stable id for this browser/app install (tokens rotate; the device does not). */
function deviceId(): string {
  try {
    let id = localStorage.getItem("dp-device-id");
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
      localStorage.setItem("dp-device-id", id);
    }
    return id;
  } catch {
    return "";
  }
}

/**
 * Saves this device's token and removes this device's older tokens, so one phone gets
 * each push once (an old rotated token kept next to the new one sent every push twice).
 * Older saves without a device id are matched by the same browser (user agent).
 */
async function saveDeviceToken(uid: string, token: string, extra: Record<string, unknown>) {
  const dev = deviceId();
  await setDoc(
    doc(firebaseDb(), `users/${uid}/fcmTokens`, token),
    {
      token,
      deviceId: dev,
      devicePlatform: navigator.platform,
      userAgent: navigator.userAgent,
      updatedAt: new Date().toISOString(),
      ...extra,
    },
    { merge: true },
  );
  try {
    const all = await getDocs(collection(firebaseDb(), `users/${uid}/fcmTokens`));
    const old = all.docs
      .filter((d) => d.id !== token)
      .filter((d) => {
        const x = d.data();
        return (dev && x.deviceId === dev) || (!x.deviceId && x.userAgent === navigator.userAgent);
      });
    // A replaced token keeps this device's choices (else they fell back to the defaults).
    const mine = all.docs.find((d) => d.id === token)?.data();
    const prefs = old.map((d) => d.data()["preferences"]).find(Boolean);
    if (!extra["preferences"] && !mine?.["preferences"] && prefs) {
      await setDoc(doc(firebaseDb(), `users/${uid}/fcmTokens`, token), { preferences: prefs }, { merge: true });
    }
    await Promise.all(old.map((d) => deleteDoc(d.ref)));
  } catch (e) {
    console.warn("old token cleanup skipped", e);
  }
}

/* ------------------------------------------------ this device's push state */

/**
 * Root cause of "the Settings switch turns itself off" (2026-12-13): the switch showed ON only
 * while a Firestore doc named after the token that getToken() returns RIGHT NOW existed, but
 * that doc was saved only by refreshPushToken, at most once a calendar day. The Firebase SDK
 * replaces the token by itself (weekly refresh, browser push-subscription change; even the
 * switch's own getToken call can do it), and logout deletes the doc while the same-day login
 * skipped saving it again. Then the switch looked for a doc that was never saved (OFF), the
 * cron kept pushing to the old token until FCM called it dead and deleted it (no pushes), and
 * switching OFF was not remembered either (the next day's refresh saved the token again).
 * Now: the user's choice is kept per device (PUSH_OFF), and syncPushToken saves the CURRENT
 * token whenever it differs from the last saved one (and repairs a token the server removed).
 */
const PUSH_OFF = (uid: string) => `dp-push-off:${uid}`;
const PUSH_SAVED = (uid: string) => `dp-push-saved:${uid}`;

function store(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage blocked */
  }
  return null;
}

/** True when the user switched push OFF on this device (kept until they switch it on again). */
export const pushTurnedOff = (uid: string) => store(PUSH_OFF(uid)) === "1";

/** "<token>|<YYYY-MM-DD>" of the last save; one value per day keeps the doc's updatedAt fresh. */
const savedMark = (token: string) => `${token}|${new Date().toISOString().slice(0, 10)}`;

let tokenInFlight: Promise<string | null> | null = null;
/**
 * This device's current FCM token, always for the same service worker registration. Calls at
 * the same time share one getToken (two parallel calls could each refresh the token).
 * Never asks for permission (getToken would show the popup while permission is "default").
 */
async function currentToken(): Promise<string | null> {
  if (pushStatus() !== "granted") return null;
  tokenInFlight ??= (async () => {
    const messaging = await firebaseMessaging();
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!messaging || !vapidKey) return null;
    const registration = await navigator.serviceWorker.ready;
    return (await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration })) || null;
  })().finally(() => {
    tokenInFlight = null;
  });
  return tokenInFlight;
}

/**
 * Keeps this device's CURRENT token saved for the user while push is allowed and not switched
 * off here. Saves when the token changed since the last save (or once a day); when a token we
 * saved before is gone from Firestore (the cron deletes tokens FCM calls dead), gets a fresh
 * token first. Returns the token now saved, or null (off, not allowed, or failed).
 */
export async function syncPushToken(uid: string, force = false): Promise<string | null> {
  if (pushStatus() !== "granted" || pushTurnedOff(uid)) return null;
  let token = await currentToken();
  if (!token) return null;
  const saved = store(PUSH_SAVED(uid));
  if (!force && saved === savedMark(token)) return token;
  if (saved?.startsWith(`${token}|`)) {
    const still = await getDoc(doc(firebaseDb(), `users/${uid}/fcmTokens`, token));
    if (!still.exists()) {
      const messaging = await firebaseMessaging();
      if (messaging) {
        await deleteToken(messaging).catch(() => false);
        token = await currentToken();
        if (!token) return null;
      }
    }
  }
  await saveDeviceToken(uid, token, {});
  store(PUSH_SAVED(uid), savedMark(token));
  return token;
}

/** Why the last enablePush failed (shown in the Settings error toast). */
let lastPushError = "";

/** Gets this device's FCM token and saves it for the user (permission must already be granted). */
async function registerDeviceToken(uid: string, preferences: NotificationPreferences): Promise<boolean> {
  const messaging = await firebaseMessaging();
  if (!messaging) {
    lastPushError = t("Firebase Messaging is not supported on this browser.");
    return false;
  }
  let registration: ServiceWorkerRegistration | undefined;
  try {
    registration = await navigator.serviceWorker.ready;
  } catch (e) {
    console.error("Error waiting for service worker:", e);
  }
  if (!registration) {
    lastPushError = t("Service worker not found. Please refresh the page and try again.");
    return false;
  }
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey) {
    console.error("Missing VITE_FIREBASE_VAPID_KEY in .env");
    lastPushError = t("Missing VAPID key configuration.");
    return false;
  }
  const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
  if (!token) {
    lastPushError = t("Failed to generate notification token.");
    return false;
  }
  await saveDeviceToken(uid, token, { createdAt: new Date().toISOString(), preferences });
  store(PUSH_OFF(uid), null);
  store(PUSH_SAVED(uid), savedMark(token));
  return true;
}

export type EnablePushResult = PushStatus | "dismissed" | "native" | "error";

/**
 * Turns push on for this device with the phone's / browser's OWN permission popup (the app
 * shows no popup of its own first). Call it straight from a tap: browsers show the popup only
 * for a real user action, so nothing is awaited before Notification.requestPermission runs.
 * - granted: FCM token registered and saved for the user ("granted")
 * - blocked earlier: never asks again ("denied"); the caller may show the Settings help
 * - iPhone outside the installed app / old browsers: "ios-install" / "unsupported"
 * No toasts here: the caller decides what (if anything) to show.
 */
export async function enablePush(uid: string, preferences: NotificationPreferences = defaultPreferences): Promise<EnablePushResult> {
  lastPushError = "";
  if (Capacitor.isNativePlatform()) return "native";
  const status = pushStatus();
  if (status === "unsupported" || status === "ios-install" || status === "denied") return status;
  try {
    let permission: NotificationPermission = Notification.permission;
    if (permission === "default") {
      // Old Safari only has the callback form; new browsers return a promise.
      permission = await new Promise<NotificationPermission>((resolve, reject) => {
        const promise = Notification.requestPermission((result) => resolve(result));
        if (promise) promise.then(resolve).catch(reject);
      });
    }
    if (permission === "denied") return "denied";
    if (permission !== "granted") return "dismissed";
    return (await registerDeviceToken(uid, preferences)) ? "granted" : "error";
  } catch (error: any) {
    console.error("Error getting notification permission or token", error);
    lastPushError = error?.message || t("Unknown error");
    return "error";
  }
}

/** Settings switch: same as enablePush, with a short message when it can't be turned on. */
export async function requestNotificationPermissionAndSaveToken(uid: string, preferences: NotificationPreferences = defaultPreferences) {
  const result = await enablePush(uid, preferences);
  if (result === "granted") return true;
  const help = pushHelp(result);
  if (help) toast.error(help);
  else if (result === "error") toast.error(t("Failed to enable notifications: {error}", { error: lastPushError || t("Unknown error") }));
  return false;
}

/** The one-line help for a device that can't get notifications right now (or ""). */
export function pushHelp(status: EnablePushResult): string {
  switch (status) {
    case "denied":
      return t("Notifications are blocked. Turn them on in your phone's Settings > Notifications > DreamPocket (or the browser's site settings).");
    case "ios-install":
      return t("On iPhone, notifications work in the installed app: tap Share > Add to Home Screen, then open DreamPocket from your Home Screen.");
    case "unsupported":
      return t("This browser can't show notifications. Install the app on your phone to get them.");
    case "native":
      return t("Web push is not supported in the native app yet. Please use the website.");
    default:
      return "";
  }
}

/**
 * Stops pushes to this device for this user (deletes the saved token).
 * byUser = the Settings switch: remembered, so nothing saves the token again until the user
 * switches it on. Logout passes false: the next login on this device saves it again.
 */
export async function disableNotifications(uid: string, byUser = false) {
  if (byUser) store(PUSH_OFF(uid), "1");
  store(PUSH_SAVED(uid), null);
  try {
    const token = await currentToken();
    if (token) {
      // Delete the token from Firestore
      const tokenDocRef = doc(firebaseDb(), `users/${uid}/fcmTokens`, token);
      await deleteDoc(tokenDocRef);
    }
  } catch (error) {
    console.error("Error disabling notifications", error);
  }
}

export async function setupForegroundMessageListener(uid?: string) {
  const messaging = await firebaseMessaging();
  if (!messaging) return () => {};

  return onMessage(messaging, async (payload) => {
    console.log("Received foreground message:", payload);
    const title = payload.notification?.title || "New Notification";
    const body = payload.notification?.body || "";
    const url = payload.data?.url || "";
    // The server already saved its own notifications to the inbox (data.stored = "1").
    const alreadyStored = payload.data?.stored === "1";
    
    // The stored copy keeps the English fallback title; only the toast is translated.
    toast(payload.notification?.title || t("New Notification"), {
      description: body,
      action: url ? {
        label: t("View"),
        onClick: () => {
          // href (not to): the url may carry ?search, e.g. /family-budget/<id>?week=...
          void router.navigate({ href: url });
        }
      } : undefined
    });

    if (uid && !alreadyStored) {
      const { addNotificationHistory } = await import("./notificationHistory");
      await addNotificationHistory(uid, {
        title,
        body,
        type: "system",
        read: false,
        route: url || undefined,
        data: payload.data,
        createdAt: new Date().toISOString()
      });
    }
  });
}

/* ---------------------------------------------------------- push status */

export type PushStatus = "unsupported" | "ios-install" | "default" | "granted" | "denied";

const isIOS = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true);

/** What the "Allow notifications" step can do on this device. */
export function pushStatus(): PushStatus {
  if (typeof window === "undefined") return "unsupported";
  // iPhone/iPad: web push works only in the app added to the Home Screen (iOS 16.4+).
  if (isIOS() && !isStandalone()) return "ios-install";
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";
  return Notification.permission as PushStatus;
}

/**
 * Keeps this device's push token saved while permission is granted and push is not switched
 * off here (tokens rotate; the cron only reaches saved tokens). Silent; see syncPushToken.
 */
export async function refreshPushToken(uid: string) {
  try {
    await syncPushToken(uid);
  } catch (e) {
    console.warn("push token refresh skipped", e);
  }
}

/** India-time slot that is due now (same hours as api/cron/notify.ts). */
function dueSlot(): string | null {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  const h = d.getUTCHours();
  const slot = h >= 21 ? "night" : h >= 17 ? "evening" : h >= 13 ? "midday" : h >= 9 ? "morning" : null;
  return slot ? `${d.toISOString().slice(0, 10)}_${slot}` : null;
}

/**
 * Backup trigger for the day's notification slots: the first app open after a slot is due
 * starts it (the server runs each slot once for everyone, so extra pings send nothing).
 */
export function kickNotificationSlot() {
  try {
    const run = dueSlot();
    if (!run || localStorage.getItem("dp-slot-kick") === run) return;
    localStorage.setItem("dp-slot-kick", run);
    void fetch("/api/cron/notify?run=app", { keepalive: true }).catch(() => {});
  } catch {
    /* storage blocked: skip */
  }
}
