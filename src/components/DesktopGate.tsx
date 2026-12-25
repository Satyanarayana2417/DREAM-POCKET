import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";

/**
 * What a computer shows instead of the app: Dream Pocket is a phone app. The QR code opens the
 * same page on the phone (a family invite link stays that invite).
 */
export function DesktopGate() {
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [link] = useState(() => {
    const { origin, pathname, search } = window.location;
    return /^\/(join)\//.test(pathname) ? origin + pathname + search : origin + "/";
  });

  useEffect(() => {
    let live = true;
    import("qrcode")
      .then((m) => m.default.toDataURL(link, { width: 440, margin: 0, color: { dark: "#14151a", light: "#ffffff" } }))
      .then((url) => live && setQr(url))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [link]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("Could not copy. Select the link and copy it."));
    }
  }

  return (
    <main className="dp-gate relative flex min-h-dvh flex-col overflow-hidden bg-[#f5f5f7] text-[#14151a] dark:bg-[#0c0d10] dark:text-white">
      <header className="mx-auto flex w-full max-w-[1120px] items-center gap-3 px-8 pt-8">
        <span className="grid size-10 place-items-center rounded-xl bg-white p-1.5 shadow-[0_4px_14px_-4px_rgb(0_0_0/0.2)] ring-1 ring-black/5">
          <img src="/logo.png" alt="" className="size-full object-contain" />
        </span>
        <span className="text-[18px] font-semibold tracking-tight">Dream Pocket</span>
      </header>

      <div className="mx-auto grid w-full max-w-[1120px] flex-1 items-center gap-12 px-8 py-10 min-[900px]:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="stagger">
          <h1 className="max-w-[12ch] font-display text-[clamp(40px,5vw,64px)] font-semibold leading-[1.05] tracking-[-0.03em]">
            {t("Made for your phone.")}
          </h1>
          <p className="mt-5 max-w-[44ch] text-[18px] leading-relaxed text-[#4a4e59] dark:text-white/70">
            {t("Dream Pocket works only on a mobile phone. Scan this code with your phone camera to open it on your iPhone or Android phone.")}
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-6">
            <div className="size-[188px] shrink-0 rounded-[26px] bg-white p-4 shadow-[0_24px_60px_-28px_rgb(20_21_26/0.45)] ring-1 ring-black/[0.06]">
              {qr ? <img src={qr} alt={t("QR code that opens Dream Pocket")} className="size-full" /> : <span className="block size-full animate-pulse rounded-xl bg-black/[0.05]" />}
            </div>
            <div className="min-w-0">
              <p className="text-[14px] text-[#5b5f6b] dark:text-white/60">{t("Or type this address on your phone")}</p>
              <p className="mt-1 max-w-[320px] select-all break-all text-[17px] font-semibold tracking-tight">{link.replace(/^https?:\/\//, "").replace(/\/$/, "")}</p>
              <button
                type="button"
                onClick={copy}
                className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground transition-[background-color,scale] duration-200 hover:bg-primary/90 active:scale-[0.97]"
              >
                {copied ? <Check className="size-[18px]" /> : <Copy className="size-[18px]" />}
                {copied ? t("Copied") : t("Copy link")}
              </button>
            </div>
          </div>
        </div>

        <div className="relative hidden justify-self-center min-[900px]:block" aria-hidden>
          <span className="absolute -inset-16 rounded-full bg-[radial-gradient(closest-side,rgb(10_138_95/0.22),transparent)]" />
          <div className="dp-gate-phone relative w-[290px] rounded-[48px] bg-[#14151a] p-[10px] shadow-[0_50px_90px_-40px_rgb(20_21_26/0.7)] ring-1 ring-white/10">
            <img src="/screenshots/home.webp" alt="" className="aspect-[1/2] w-full rounded-[38px] object-cover object-top" />
          </div>
        </div>
      </div>

      <footer className="mx-auto flex w-full max-w-[1120px] gap-6 px-8 pb-8 text-[14px] text-[#5b5f6b] dark:text-white/60">
        <Link to="/privacy" className="hover:text-foreground">{t("Privacy Policy")}</Link>
        <Link to="/terms" className="hover:text-foreground">{t("Terms of Service")}</Link>
      </footer>
    </main>
  );
}
