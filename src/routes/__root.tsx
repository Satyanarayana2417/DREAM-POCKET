import { QueryClient } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { AuthProvider } from "../lib/auth";
import { PWAPrompt } from "../components/PWAPrompt";
import { StatusBarColor } from "../components/StatusBarColor";
import { AppLockProvider } from "../components/AppLockProvider";
import { ThemeProvider } from "../components/theme-provider";
import { MotionEffects } from "../components/MotionEffects";
import { MoneyAnimationLayer } from "../components/MoneyAnimation";
import { LaunchIntro } from "../components/LaunchIntro";
import { Toaster } from "../components/ui/sonner";
import { DesktopGate } from "../components/DesktopGate";
import { InstallExperience } from "../components/install/InstallExperience";
import { DESKTOP_APP_ENABLED, isDesktop } from "../lib/device";
import { I18nProvider, LanguageRemount, t } from "../lib/i18n";

function NotFoundComponent() {
  return (
    <div className="aurora flex min-h-screen items-center justify-center bg-background px-4">
      <div aria-hidden className="aurora-blob size-[420px] -top-32 -left-24" style={{ background: "var(--gradient-aurora-1)" }} />
      <div aria-hidden className="aurora-blob size-[360px] -bottom-28 -right-20" style={{ background: "var(--gradient-aurora-2)", animationDelay: "-8s" }} />
      <div className="stagger max-w-md text-center">
        <h1 className="font-display text-8xl font-semibold tracking-tight">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t("Page not found")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("The page you're looking for doesn't exist or has been moved.")}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="btn-pill btn-primary"
          >
            {t("Go home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  // A page that failed because the phone is offline says so, instead of "went wrong on our end".
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="stagger max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {offline ? t("You're offline.") : t("This page didn't load")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {offline
            ? t("This page needs the internet. Connect and tap Try again.")
            : t("Something went wrong on our end. You can try refreshing or head back home.")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="btn-pill btn-primary"
          >
            {t("Try again")}
          </button>
          <a
            href="/"
            className="press inline-flex items-center justify-center rounded-full border border-input bg-background px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t("Go home")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

/** Legal pages stay readable on a computer (sign-in providers and app stores link to them). */
const DESKTOP_PAGES = /^\/(privacy|terms)\/?$/;

function RootComponent() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Computers: "Dream Pocket is a phone app" instead of the app (src/lib/device.ts turns it off).
  if (isDesktop && !DESKTOP_APP_ENABLED && !DESKTOP_PAGES.test(path)) {
    return (
      <I18nProvider>
        <ThemeProvider defaultTheme="light" storageKey="expense-harmony-theme">
          <DesktopGate />
          <Toaster />
        </ThemeProvider>
      </I18nProvider>
    );
  }
  return (
    <I18nProvider>
      <ThemeProvider defaultTheme="light" storageKey="expense-harmony-theme">
        <AuthProvider>
          <AppLockProvider>
            <LanguageRemount>
              <Outlet />
              <PWAPrompt />
              <InstallExperience />
            </LanguageRemount>
            <StatusBarColor />
            <MotionEffects />
            <MoneyAnimationLayer />
            <LaunchIntro />
            {/* Every toast() in the app shows here (success, errors, "UPI ID saved"…) */}
            <Toaster />
          </AppLockProvider>
        </AuthProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
