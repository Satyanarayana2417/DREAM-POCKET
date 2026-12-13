/**
 * Scan a group's invite QR code (WhatsApp: Invitations > scan). Opens the camera, reads the QR,
 * and goes to the join page for that group. No camera or no permission: "Choose photo" reads
 * the QR from a picture (for example a screenshot someone sent). Only the invite code is taken
 * from the QR; the app opens its own join page, never the scanned address.
 */
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ImageUp, ScanLine, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/lib/i18n";

/** The invite code inside a scanned text: a full join link, or the bare code. */
export function inviteCodeFrom(text: string): string | null {
  const s = text.trim();
  const m = s.match(/\/join\/([A-Za-z0-9]{6,32})(?![A-Za-z0-9])/) ?? s.match(/^([A-Za-z0-9]{12,32})$/);
  return m ? m[1]! : null;
}

type Status = "starting" | "scanning" | "denied" | "nocamera" | "wrong";

export function InviteScanner({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const [status, setStatus] = useState<Status>("starting");

  const go = (code: string) => {
    if (done.current) return;
    done.current = true;
    onOpenChange(false);
    navigate({ to: "/join/$code", params: { code }, search: { via: "qr" } });
  };

  useEffect(() => {
    if (!open) return;
    done.current = false;
    setStatus("starting");
    let scanner: { stop(): void; destroy(): void } | null = null;
    let cancelled = false;
    let wrongTimer = 0;
    void (async () => {
      const video = videoRef.current;
      if (!video) return;
      try {
        const { default: QrScanner } = await import("qr-scanner");
        if (cancelled) return;
        if (!(await QrScanner.hasCamera())) {
          setStatus("nocamera");
          return;
        }
        const s = new QrScanner(
          video,
          (result) => {
            const code = inviteCodeFrom(result.data);
            if (code) return go(code);
            // A QR that isn't a group invite: say so, keep scanning.
            setStatus("wrong");
            window.clearTimeout(wrongTimer);
            wrongTimer = window.setTimeout(() => setStatus("scanning"), 2500);
          },
          { preferredCamera: "environment", maxScansPerSecond: 8, returnDetailedScanResult: true },
        );
        scanner = s;
        if (cancelled) return s.destroy();
        await s.start();
        if (!cancelled) setStatus("scanning");
      } catch (err) {
        if (cancelled) return;
        const name = String((err as { name?: string } | null)?.name ?? err ?? "");
        setStatus(/NotAllowed|Permission|denied/i.test(name) ? "denied" : "nocamera");
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(wrongTimer);
      scanner?.stop();
      scanner?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function fromPhoto(file: File | undefined) {
    if (!file) return;
    try {
      const { default: QrScanner } = await import("qr-scanner");
      const result = await QrScanner.scanImage(file, { returnDetailedScanResult: true });
      const code = inviteCodeFrom(result.data);
      if (code) return go(code);
      setStatus("wrong");
    } catch {
      setStatus("wrong");
    }
  }

  const note =
    status === "denied"
      ? t("Camera access is off. Allow the camera for DreamPocket, or choose a photo of the QR code.")
      : status === "nocamera"
        ? t("No camera found. Choose a photo of the QR code instead.")
        : status === "wrong"
          ? t("That isn't a DreamPocket group QR code. Try another one.")
          : t("Point your camera at a DreamPocket group QR code.");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[100dvh] max-h-none w-full max-w-none flex-col gap-0 rounded-none border-0 bg-black p-0 text-white sm:h-[min(720px,92dvh)] sm:max-w-[440px] sm:rounded-[28px] sm:overflow-hidden [&>button:last-child]:hidden">
        <div className="flex items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),12px)]">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t("Close")}
            className="grid size-11 place-items-center rounded-full text-white transition-colors hover:bg-white/10 active:scale-95"
          >
            <X className="size-6" />
          </button>
          <DialogTitle className="text-[18px] font-semibold text-white">{t("Scan QR code")}</DialogTitle>
        </div>
        <DialogDescription className="sr-only">{t("Point your camera at a DreamPocket group QR code.")}</DialogDescription>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <video ref={videoRef} muted playsInline className="absolute inset-0 size-full object-cover" />
          {/* Viewfinder: a clear square with corner marks, the rest dimmed (WhatsApp style). */}
          <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="relative size-[min(68vw,280px)] rounded-[28px] shadow-[0_0_0_200vmax_rgba(0,0,0,0.55)]">
              <span className="absolute left-0 top-0 size-10 rounded-tl-[28px] border-l-4 border-t-4 border-[#25d366]" />
              <span className="absolute right-0 top-0 size-10 rounded-tr-[28px] border-r-4 border-t-4 border-[#25d366]" />
              <span className="absolute bottom-0 left-0 size-10 rounded-bl-[28px] border-b-4 border-l-4 border-[#25d366]" />
              <span className="absolute bottom-0 right-0 size-10 rounded-br-[28px] border-b-4 border-r-4 border-[#25d366]" />
              {status === "scanning" && <span className="qr-scan-line absolute inset-x-4 top-4 h-[3px] rounded-full bg-[#25d366] shadow-[0_0_12px_#25d366]" />}
            </div>
          </div>
          {(status === "denied" || status === "nocamera") && (
            <div className="absolute inset-0 grid place-items-center bg-black/70 px-8 text-center">
              <ScanLine className="size-14 text-white/70" strokeWidth={1.6} />
            </div>
          )}
        </div>

        <div className="space-y-3 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 text-center">
          <p role="status" aria-live="polite" className={`min-h-[44px] text-[15px] leading-snug ${status === "wrong" || status === "denied" ? "text-[#ffd60a]" : "text-white/85"}`}>
            {note}
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void fromPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="mx-auto flex h-12 items-center justify-center gap-2 rounded-full bg-white/15 px-6 text-[15px] font-semibold text-white transition-colors hover:bg-white/25 active:scale-95"
          >
            <ImageUp className="size-5" /> {t("Choose photo")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
