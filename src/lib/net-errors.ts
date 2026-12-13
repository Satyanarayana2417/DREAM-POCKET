import { t } from "./i18n";

/**
 * One place that turns network / server failures into clear messages for the user.
 *
 * Firestore keeps writes in a local queue while the phone is offline: the promise of
 * `updateDoc`/`deleteDoc` then never settles, so a button that waits for it would spin
 * forever. `netWrite` refuses to start while offline and stops waiting after a while;
 * the global Query/Mutation handlers (main.tsx) use `friendlyError` for their messages.
 */

/** The device has no network right now. */
export class OfflineError extends Error {
  constructor() {
    super(t("You seem to be offline. Check your internet and try again."));
    this.name = "OfflineError";
  }
}

/** The server did not answer in time (very slow or broken connection). */
export class SlowNetworkError extends Error {
  constructor() {
    super(t("No answer from the server. Check your internet connection and try again."));
    this.name = "SlowNetworkError";
  }
}

export function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Throws OfflineError when the device is offline. */
export function assertOnline() {
  if (isOffline()) throw new OfflineError();
}

export type ErrorKind = "offline" | "network" | "permission" | "other";

const NETWORK_CODES = new Set([
  "unavailable",
  "deadline-exceeded",
  "auth/network-request-failed",
  "auth/timeout",
  "storage/retry-limit-exceeded",
]);
const PERMISSION_CODES = new Set(["permission-denied", "unauthenticated", "auth/requires-recent-login"]);

export function errorKind(err: unknown): ErrorKind {
  if (err instanceof OfflineError) return "offline";
  if (err instanceof SlowNetworkError) return "network";
  const code = String((err as { code?: unknown } | null)?.code ?? "");
  if (PERMISSION_CODES.has(code)) return "permission";
  if (NETWORK_CODES.has(code)) return isOffline() ? "offline" : "network";
  const message = String((err as { message?: unknown } | null)?.message ?? err ?? "");
  const name = String((err as { name?: unknown } | null)?.name ?? "");
  if (
    name === "TimeoutError" ||
    /failed to fetch|network ?error|networkerror|load failed|client is offline|network request failed|err_internet_disconnected/i.test(message)
  ) {
    return isOffline() ? "offline" : "network";
  }
  return isOffline() ? "offline" : "other";
}

/**
 * A message the user can act on. Our own friendly errors keep their text; raw technical
 * texts (Firestore, fetch) are replaced. `fallback` is used for any other error.
 */
export function friendlyError(err: unknown, fallback?: string): string {
  switch (errorKind(err)) {
    case "offline":
      return t("You seem to be offline. Check your internet and try again.");
    case "network":
      return err instanceof SlowNetworkError
        ? err.message
        : t("Network problem. Check your connection and try again.");
    case "permission":
      return t("You don't have permission to do this.");
    default: {
      if (fallback) return fallback;
      const message = (err as { message?: unknown } | null)?.message;
      return typeof message === "string" && message ? message : t("Something went wrong. Try again.");
    }
  }
}

/**
 * Run a server write (update, delete, upload) from a button: fails at once while offline and
 * stops waiting after `ms`, so the button never spins forever. Only for writes that are safe
 * to repeat (the queued write may still finish later); creates use the mutation watchdog.
 */
export async function netWrite<T>(run: () => Promise<T>, ms = 20_000): Promise<T> {
  assertOnline();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new SlowNetworkError()), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
