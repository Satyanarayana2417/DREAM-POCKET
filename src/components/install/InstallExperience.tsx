import * as Dialog from "@radix-ui/react-dialog";
import { useRouterState } from "@tanstack/react-router";
import { ChevronLeft, Check, Copy, Download, ExternalLink, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { boot } from "@/lib/boot";
import { isAndroid, isInAppBrowser, isIOS, isIOSSafari, isIPad } from "@/lib/device";
import { t } from "@/lib/i18n";
import { closeInstall, installState, openInstall, usePWAInstall } from "@/hooks/usePWAInstall";
import { AndroidMenuArt, HomeScreenArt, IosAddArt, IosListArt, IosShareArt, ShareGlyph } from "./InstallArt";

/**
 * The install sheet. Opens by itself on a phone browser when the app is not installed, and from
 * Settings / Profile at any time.
 *  - Android: "Install App" opens the browser's own install popup (a browser opens it only from a
 *    tap, so the sheet comes first). Browsers without that popup get the menu steps.
 *  - iPhone / iPad: no website can install itself there, so the sheet shows the three real steps.
 *  - Inside Instagram, Facebook etc.: says to open Chrome or Safari first.
 */
const KEY = "dp-install-ask";
/** Days to wait after the 1st and 2nd "Not now"; after the 3rd it never opens by itself again. */
const WAIT_DAYS = [3, 14];
/** An invite has its own install steps; legal pages are for reading. */
const QUIET_PAGES = /^\/(join|privacy|terms|verify-email)(\/|$)/;

function mayAsk(): boolean {
  try {
    const { n = 0, at = 0 } = JSON.parse(localStorage.getItem(KEY) || "{}") as { n?: number; at?: number };
    if (!n) return true;
    const wait = WAIT_DAYS[n - 1];
    return wait !== undefined && Date.now() - at > wait * 86_400_000;
  } catch {
    return false; // storage blocked: it could not remember "Not now", so never ask by itself
  }
}
function noteAsked() {
  try {
    const { n = 0 } = JSON.parse(localStorage.getItem(KEY) || "{}") as { n?: number };
    localStorage.setItem(KEY, JSON.stringify({ n: n + 1, at: Date.now() }));
  } catch {
    /* storage blocked */
  }
}
/** Never over the opening animation, another popup, the welcome tour or half-typed text. */
const screenBusy = () =>
  boot.introVisible() ||
  boot.holds() > 0 ||
  !!document.querySelector('[role="dialog"],[role="alertdialog"]') ||
  /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");

const canAutoAsk = () => isIOS || isInAppBrowser || !!installState().prompt;

export function InstallExperience() {
  const { isInstalled, isDesktop, sheetOpen, hasDeferredPrompt, promptInstall } = usePWAInstall();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const quiet = QUIET_PAGES.test(path);
  const [step, setStep] = useState<number | null>(null); // null = first screen, 0.. = guide
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (isInstalled || isDesktop || quiet || !mayAsk()) return;
    const id = window.setInterval(() => {
      if (!canAutoAsk() || screenBusy()) return;
      window.clearInterval(id);
      noteAsked();
      openInstall();
    }, 1200);
    return () => window.clearInterval(id);
  }, [isInstalled, isDesktop, quiet]);

  useEffect(() => {
    if (sheetOpen) return;
    const id = window.setTimeout(() => {
      setStep(null);
      setDone(false);
    }, 250);
    return () => window.clearTimeout(id);
  }, [sheetOpen]);

  const steps = isIOS ? iosSteps() : androidSteps();
  const current = step === null ? null : steps[step];

  async function install() {
    const result = await promptInstall();
    if (result === "accepted") setDone(true);
    else if (result === "unsupported") setStep(0);
    else if (result === "dismissed") closeInstall();
  }

  const primary =
    "flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground transition-[background-color,scale] duration-200 hover:bg-primary/90 active:scale-[0.98]";
  const quietBtn = "h-11 w-full rounded-full text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground";

  return (
    <Dialog.Root open={sheetOpen && (!isInstalled || done)} onOpenChange={(o) => !o && closeInstall()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dream-ai-overlay fixed inset-0 z-[70] bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="dream-ai-panel fixed inset-x-0 bottom-0 z-[71] mx-auto max-h-[94dvh] max-w-[480px] overflow-y-auto rounded-t-[30px] bg-card px-6 pb-[max(env(safe-area-inset-bottom),18px)] pt-3 text-foreground shadow-[0_-16px_50px_-16px_rgb(0_0_0/0.35)] outline-none"
        >
          <span aria-hidden className="mx-auto block h-1 w-10 rounded-full bg-foreground/15" />
          <Dialog.Close aria-label={t("Close")} className="absolute right-4 top-4 z-10 grid size-9 place-items-center rounded-full bg-secondary text-foreground active:scale-90">
            <X className="size-[18px]" />
          </Dialog.Close>

          {done ? (
            <div className="pt-6 text-center">
              <HomeScreenArt />
              <Dialog.Title className="mt-6 text-[23px] font-semibold tracking-[-0.02em]">{t("Dream Pocket is installed")}</Dialog.Title>
              <p className="mx-auto mt-2 max-w-[34ch] text-[15px] leading-relaxed text-muted-foreground">{t("Open it from your Home Screen from now on.")}</p>
              <button type="button" onClick={closeInstall} className={`${primary} mt-6`}>
                <Check className="size-5" /> {t("Got It")}
              </button>
            </div>
          ) : current ? (
            <div className="pt-2">
              <div className="flex h-10 items-center">
                <button
                  type="button"
                  onClick={() => setStep(step ? step - 1 : null)}
                  className="-ms-2 flex h-10 items-center gap-0.5 rounded-full pe-3 ps-1 text-[15px] font-medium text-primary"
                >
                  <ChevronLeft className="size-5 rtl:rotate-180" /> {t("Back")}
                </button>
              </div>
              <div key={step} className="dp-install-step">
                <div className="mt-2">{current.art}</div>
                <p className="num mt-5 text-[14px] font-medium text-primary">{t("Step {n} of {total}", { n: step! + 1, total: steps.length })}</p>
                <Dialog.Title className="mt-1 text-[22px] font-semibold tracking-[-0.02em]">{current.title}</Dialog.Title>
                <p className="mt-1.5 min-h-[68px] text-[15px] leading-relaxed text-muted-foreground">{current.text}</p>
              </div>
              <div className="mb-4 mt-3 flex justify-center gap-1.5" aria-hidden>
                {steps.map((_, i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-[width,background-color] duration-300 ${i === step ? "w-6 bg-primary" : "w-1.5 bg-foreground/15"}`} />
                ))}
              </div>
              <button type="button" onClick={() => (step! + 1 < steps.length ? setStep(step! + 1) : closeInstall())} className={primary}>
                {step! + 1 < steps.length ? t("Next") : t("Got It")}
              </button>
            </div>
          ) : (
            <div className="pt-6 text-center">
              <HomeScreenArt />
              <Dialog.Title className="mx-auto mt-6 max-w-[18ch] text-[24px] font-semibold leading-tight tracking-[-0.02em]">
                {isIPad ? t("Install Dream Pocket on your iPad") : isIOS ? t("Install Dream Pocket on your iPhone") : t("Install the Dream Pocket app")}
              </Dialog.Title>
              <p className="mx-auto mt-2 max-w-[36ch] text-[15px] leading-relaxed text-muted-foreground">
                {t("Add Dream Pocket to your Home Screen for quick access to your finances.")}
              </p>
              {(isInAppBrowser || (isIOS && !isIOSSafari)) && <OpenInBrowser />}
              <div className="mt-6">
                {isIOS ? (
                  <button type="button" onClick={() => setStep(0)} className={primary}>
                    <ShareGlyph className="size-5" /> {t("Show Me How to Install")}
                  </button>
                ) : isInAppBrowser ? null : (
                  <button type="button" onClick={() => void install()} className={primary}>
                    <Download className="size-5" /> {hasDeferredPrompt ? t("Install App") : t("Show Me How to Install")}
                  </button>
                )}
                <button type="button" onClick={closeInstall} className={`${quietBtn} mt-1.5`}>
                  {t("Not now")}
                </button>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** This browser can't install the app (or not reliably): open the page in Chrome / Safari. */
function OpenInBrowser() {
  const { host, pathname, href } = window.location;
  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      toast.success(t("Link copied"));
    } catch {
      toast.error(t("Could not copy. Select the link and copy it."));
    }
  }
  return (
    <div className="mt-5 rounded-[20px] bg-secondary/70 p-4 text-start dark:bg-white/[0.06]">
      <p className="text-[14.5px] leading-relaxed">
        {isAndroid
          ? t("This page is open inside another app. Open it in Chrome to install Dream Pocket.")
          : t("For the best result, open Dream Pocket in Safari: copy the link, open Safari and paste it.")}
      </p>
      {isAndroid ? (
        <a
          href={`intent://${host}${pathname}#Intent;scheme=https;package=com.android.chrome;end`}
          className="mt-3 flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground active:scale-[0.98]"
        >
          <ExternalLink className="size-[18px]" /> {t("Open in Chrome")}
        </a>
      ) : (
        <button type="button" onClick={copy} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-card text-[15px] font-semibold ring-1 ring-border active:scale-[0.98]">
          <Copy className="size-[17px]" /> {t("Copy link")}
        </button>
      )}
    </div>
  );
}

const iosSteps = () => [
  {
    art: <IosShareArt top={isIPad} />,
    title: t("Open Share"),
    text: isIPad
      ? t("Tap the Share icon at the top right of the browser.")
      : t("Tap the Share icon in the browser toolbar. If you don't see it, tap the three dots (•••) first, then Share."),
  },
  {
    art: <IosListArt />,
    title: t("Add to Home Screen"),
    text: t("Scroll down in the Share menu and tap \"Add to Home Screen\"."),
  },
  {
    art: <IosAddArt />,
    title: t("Confirm"),
    text: t("Tap \"Add\" at the top right. Dream Pocket appears on your Home Screen."),
  },
];

const androidSteps = () => [
  {
    art: <AndroidMenuArt step={0} />,
    title: t("Open the browser menu"),
    text: t("Tap the three dots (⋮) at the top right or bottom of your browser."),
  },
  {
    art: <AndroidMenuArt step={1} />,
    title: t("Install app"),
    text: t("Tap \"Install app\" or \"Add to Home screen\", then tap Install."),
  },
];
