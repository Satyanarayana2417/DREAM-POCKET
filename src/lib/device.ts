import { Capacitor } from "@capacitor/core";

/**
 * Which device the app is open on. Read once per page load: a device never changes while open.
 * Dream Pocket is a phone app; computers see DesktopGate instead (founder, 2026-12-25).
 */
const nav = typeof navigator === "undefined" ? null : navigator;
const ua = nav?.userAgent ?? "";
const touch = (nav?.maxTouchPoints ?? 0) > 1;
const coarse = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

export const isNativeApp = Capacitor.isNativePlatform();
export const isIPhone = /iPhone|iPod/i.test(ua);
/** iPadOS says it is a Mac; a Mac has no touch screen. */
export const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && touch);
export const isIOS = isIPhone || isIPad;
/** Android phones and tablets, also with "Desktop site" on (then the browser says plain Linux). */
export const isAndroid = /Android/i.test(ua) || (/Linux/i.test(ua) && !/CrOS/i.test(ua) && touch && coarse);
export const isDesktop = !isNativeApp && !isIOS && !isAndroid;

/** Pages opened inside Instagram, Facebook etc.: these can't install an app. */
export const isInAppBrowser = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|LinkedInApp|Twitter|; wv\)/i.test(ua) || (isIOS && !/Safari\//i.test(ua));
export const isIOSSafari = isIOS && !isInAppBrowser && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\//i.test(ua);

/**
 * The desktop layout is switched off, not removed: all its code (sidebar, md: styles) is still
 * here. To bring it back, build with VITE_DESKTOP_APP=1 (Vercel > Environment Variables).
 */
export const DESKTOP_APP_ENABLED = import.meta.env.VITE_DESKTOP_APP === "1";
