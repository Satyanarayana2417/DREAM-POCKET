import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { getMessaging, type Messaging, isSupported } from "firebase/messaging";
import type { AppCheck } from "firebase/app-check";
import { Capacitor } from "@capacitor/core";

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;
let messagingInstance: Messaging | null = null;
let appCheckPromise: Promise<AppCheck | null> | null = null;

/**
 * Firebase App Check (reCAPTCHA Enterprise) proves requests come from the real web app.
 * Started a moment after launch so the reCAPTCHA script never slows the first screen; the
 * Firebase SDKs pick it up from then on. Console: App Check is in MONITOR mode (not enforced)
 * until billing is on, because the free reCAPTCHA tier stops at 10,000 checks a month.
 * Off in the Capacitor shells (reCAPTCHA can't run on capacitor://localhost) and when no key is set.
 */
// reCAPTCHA Enterprise site key (public; made 2026-12-13 in Google Cloud > Fraud Defense for
// dream-pocket.vercel.app + localhost). App Check runs in monitor mode (nothing enforced).
const APP_CHECK_SITE_KEY: string = import.meta.env.VITE_APPCHECK_SITE_KEY || "6LdLY0YuAAAAANKEXEzmGaxBPfF-sx4yy8R2C_Cr";

function startAppCheck(firebaseApp: FirebaseApp) {
  if (appCheckPromise || !APP_CHECK_SITE_KEY || typeof window === "undefined" || Capacitor.isNativePlatform()) return;
  appCheckPromise = new Promise<void>((r) => setTimeout(r, 1500))
    .then(() => import("firebase/app-check"))
    .then(({ initializeAppCheck, ReCaptchaEnterpriseProvider }) =>
      initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
        isTokenAutoRefreshEnabled: true,
      }),
    )
    .catch((e) => {
      console.warn("App Check did not start", e);
      return null;
    });
}

/**
 * Headers for calls to our own server (api/*): the App Check token when there is one, so the
 * server can tell real app calls from scripts. Never waits more than 2 s and never throws.
 */
export async function appCheckHeaders(): Promise<Record<string, string>> {
  if (!appCheckPromise) return {};
  try {
    const ac = await appCheckPromise;
    if (!ac) return {};
    const { getToken } = await import("firebase/app-check");
    const res = await Promise.race([
      getToken(ac, false),
      new Promise<null>((r) => setTimeout(() => r(null), 2000)),
    ]);
    return res?.token ? { "X-Firebase-AppCheck": res.token } : {};
  } catch {
    return {};
  }
}

export function initFirebase(config: FirebaseOptions) {
  if (!config.apiKey) {
    throw new Error("Missing Firebase API Key. Please create a .env file with VITE_FIREBASE_WEB_API_KEY.");
  }
  
  if (!app) {
    app = getApps().length ? getApps()[0]! : initializeApp(config);
    startAppCheck(app);
    authInstance = getAuth(app);
    dbInstance = getFirestore(app);
    storageInstance = getStorage(app);
    isSupported().then(supported => {
      if (supported && app) {
        messagingInstance = getMessaging(app);
      }
    });
  }
  return { auth: authInstance!, db: dbInstance!, storage: storageInstance! };
}

export function firebaseAuth(): Auth {
  if (!authInstance) throw new Error("Firebase is still starting up. Please try again.");
  return authInstance;
}

export function firebaseDb(): Firestore {
  if (!dbInstance) throw new Error("Firebase is still starting up. Please try again.");
  return dbInstance;
}

export function firebaseStorage(): FirebaseStorage {
  if (!storageInstance) throw new Error("Firebase is still starting up. Please try again.");
  return storageInstance;
}

export function isFirebaseReady() {
  return Boolean(authInstance && dbInstance);
}

export async function firebaseMessaging(): Promise<Messaging | null> {
  const supported = await isSupported();
  if (!supported) return null;
  if (!messagingInstance) {
    if (!app) return null;
    messagingInstance = getMessaging(app);
  }
  return messagingInstance;
}
