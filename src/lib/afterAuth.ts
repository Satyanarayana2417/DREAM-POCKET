import type { useNavigate } from "@tanstack/react-router";

/** Same key as join.$code.tsx PENDING_JOIN_KEY (kept literal to avoid a route import cycle). */
const JOIN_KEY = "dp-join-code";

/** Pages that send the person on after sign-in. */
const AUTH_PAGES = ["/login", "/signup", "/verify-email"];

/** A shared group chat link opened while signed out: opened again after sign-in. */
const CHAT_KEY = "dp-open-chat";
const CHAT_PATH = /^\/family-budget\/[A-Za-z0-9]{1,40}$/;

export function rememberChatLink(path: string) {
  try {
    if (CHAT_PATH.test(path)) localStorage.setItem(CHAT_KEY, path);
  } catch {
    /* private mode */
  }
}

function pendingChat(): string | null {
  try {
    const path = localStorage.getItem(CHAT_KEY);
    localStorage.removeItem(CHAT_KEY);
    return path && CHAT_PATH.test(path) ? path : null;
  } catch {
    return null;
  }
}

function pendingJoinCode(): string | null {
  try {
    const code = localStorage.getItem(JOIN_KEY);
    return code && /^[A-Za-z0-9]{6,32}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/**
 * After login / sign-up / verification: verify first, then a waiting family invite, else Home.
 * Only moves when the person is still on an auth page: the page's own effect and its submit
 * handler can both get here, and the second call must not undo the first (that sent people who
 * opened an invite link back to Home and lost the invite).
 */
export function goAfterAuth(navigate: ReturnType<typeof useNavigate>, needsVerify: boolean) {
  if (typeof window !== "undefined" && !AUTH_PAGES.some((p) => window.location.pathname.startsWith(p))) return;
  if (needsVerify) {
    if (!window.location.pathname.startsWith("/verify-email")) navigate({ to: "/verify-email", replace: true });
    return;
  }
  const code = pendingJoinCode();
  const chat = code ? null : pendingChat();
  if (code) navigate({ to: "/join/$code", params: { code }, replace: true });
  else if (chat) navigate({ to: "/family-budget/$familyId", params: { familyId: chat.split("/")[2]! }, replace: true });
  else navigate({ to: "/", replace: true });
}
