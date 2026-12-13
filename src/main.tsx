import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  onlineManager,
  type Mutation,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { routeTree } from "./routeTree.gen";
import "./styles.css";
import { initI18n, t } from "./lib/i18n";
import { OfflineError, errorKind, friendlyError, isOffline } from "./lib/net-errors";

/*
 * Network failures, handled once for the whole app (no silent failures, no endless spinners):
 * - a save started while offline fails at once with "You seem to be offline…" (the screen's own
 *   error toast shows it, the form keeps what was typed);
 * - a save still waiting after 12 s (Firestore holds writes while the connection is down) shows
 *   "Still saving…" until it finishes;
 * - a page whose data fails to load shows a toast (while offline the offline banner says it).
 */
const SLOW_SAVE_MS = 12_000;
const slowSaveTimers = new WeakMap<Mutation<unknown, unknown, unknown, unknown>, number>();
const slowToastId = (m: Mutation<unknown, unknown, unknown, unknown>) => `dp-slow-save-${m.mutationId}`;

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.meta?.silentError) return;
      if (errorKind(error) === "offline") return; // the offline banner already explains it
      toast.error(friendlyError(error, t("Could not load your data. Check your internet and try again.")), {
        id: "dp-load-error",
      });
    },
  }),
  mutationCache: new MutationCache({
    onMutate: (_variables, mutation) => {
      if (isOffline()) throw new OfflineError();
      const timer = window.setTimeout(() => {
        if (mutation.state.status !== "pending") return;
        toast.loading(t("Still saving… Your internet seems slow. It will finish when the connection is back."), {
          id: slowToastId(mutation),
        });
      }, SLOW_SAVE_MS);
      slowSaveTimers.set(mutation, timer);
    },
    onError: (error, _variables, _context, mutation) => {
      // Screens with their own error message show it; this covers the ones without.
      if (!mutation.options.onError) toast.error(friendlyError(error));
    },
    onSettled: (_data, _error, _variables, _context, mutation) => {
      window.clearTimeout(slowSaveTimers.get(mutation));
      slowSaveTimers.delete(mutation);
      toast.dismiss(slowToastId(mutation));
    },
  }),
});

// Start in the real network state, so data loads wait for the connection instead of failing.
if (typeof navigator !== "undefined") onlineManager.setOnline(navigator.onLine);

// A failed network call that no screen handled: say so instead of failing silently.
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    const kind = errorKind(event.reason);
    if (kind === "network" || kind === "offline") {
      toast.error(friendlyError(event.reason), { id: "dp-network-error" });
    }
  });
}

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  // Restore the exact scroll position on Back and after the PWA is reloaded from
  // Recents (Android kills backgrounded PWAs; positions are kept in sessionStorage).
  scrollRestoration: true,
  scrollRestorationBehavior: "instant",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// A tapped notification asks the open app (via the service worker) to show its page.
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event) => {
    const msg = event.data as { type?: string; url?: string } | null;
    if (msg?.type === "dp-navigate" && typeof msg.url === "string" && msg.url.startsWith("/") && !msg.url.startsWith("//")) {
      // href (not to): the url may carry ?search (e.g. /family-budget/<id>?week=...).
      void router.navigate({ href: msg.url });
      // Tell the service worker the page moved, else it loads the page itself.
      event.ports?.[0]?.postMessage("ok");
    }
  });
}

// After an app update, a page that stayed open may ask for code files that have new names now.
// Reload once into the new version instead of showing a broken screen.
if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      if (sessionStorage.getItem("dp-chunk-reload")) return;
      sessionStorage.setItem("dp-chunk-reload", "1");
    } catch {
      return;
    }
    event.preventDefault();
    window.location.reload();
  });
}

const rootElement = document.getElementById("root")!;
// Load the chosen language file first, so the first screen is already translated.
void initI18n().finally(() => {
  if (!rootElement.innerHTML) {
    const root = createRoot(rootElement);
    root.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </StrictMode>
    );
  }
});
