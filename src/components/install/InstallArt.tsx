import type { ReactNode } from "react";
import { BookOpen, Copy, Eye, MoreVertical, SquarePlus, Star } from "lucide-react";

/**
 * Drawings of the real phone screens for the install steps (decoration; the step text says the
 * same). Words inside them are the phone's own English labels, so they are not translated.
 * `dp-tap` = the soft ring on the thing to tap (styles.css).
 */
const FRAME = "relative mx-auto h-[218px] w-full max-w-[340px] overflow-hidden rounded-[26px] bg-[#e9ebf0] dark:bg-[#1c1d22]";

export function ShareGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M12 15V3.5M8 7l4-4 4 4M8.5 10H7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1.5" />
    </svg>
  );
}

const AppIcon = ({ className = "" }: { className?: string }) => (
  <span className={`grid place-items-center bg-white shadow-[0_6px_16px_-6px_rgb(0_0_0/0.35)] ring-1 ring-black/5 ${className}`}>
    <img src="/logo.png" alt="" className="size-[74%] object-contain" />
  </span>
);

/** First screen: a phone's Home Screen with the app dropping into place. */
export function HomeScreenArt() {
  return (
    <div aria-hidden className="relative mx-auto h-[170px] w-[248px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_72%,transparent)]">
      <div className="absolute inset-x-0 top-0 h-[260px] rounded-[40px] bg-[#14151a] p-[8px]">
        <div className="h-full rounded-[33px] bg-[linear-gradient(160deg,#5b5fae,#c98a9a_55%,#f3b58d)] px-6 pt-8">
          <span className="absolute left-1/2 top-[16px] h-[15px] w-[62px] -translate-x-1/2 rounded-full bg-[#14151a]" />
          <div className="grid grid-cols-4 gap-x-3.5 gap-y-4">
            {Array.from({ length: 12 }, (_, i) =>
              i === 5 ? <AppIcon key={i} className="dp-install-drop aspect-square w-full scale-[1.28] rounded-[11px]" /> : <span key={i} className="aspect-square w-full rounded-[10px] bg-white/25" />,
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Step 1: Safari's toolbar (bottom on iPhone, top on iPad) with Share marked. */
export function IosShareArt({ top }: { top?: boolean }) {
  const bar = (
    <div className={`absolute inset-x-3 ${top ? "top-3" : "bottom-3"} rounded-[22px] bg-white/95 px-4 py-2.5 shadow-[0_4px_18px_-6px_rgb(0_0_0/0.25)] dark:bg-[#2b2c33]`}>
      <div className="mx-auto h-7 w-full rounded-full bg-black/[0.06] text-center text-[12px] leading-7 text-black/60 dark:bg-white/10 dark:text-white/70">dream-pocket.vercel.app</div>
      <div className="mt-2 flex items-center justify-between text-[#0a7aff]">
        <span className="text-[22px] leading-none opacity-50">‹</span>
        <span className="text-[22px] leading-none opacity-25">›</span>
        <span className="dp-tap relative grid size-9 place-items-center rounded-full">
          <ShareGlyph className="size-6" />
        </span>
        <BookOpen className="size-5 opacity-50" />
        <Copy className="size-5 opacity-50" />
      </div>
    </div>
  );
  return (
    <div aria-hidden className={FRAME}>
      <div className={`absolute inset-x-8 ${top ? "top-[118px]" : "top-7"} space-y-2.5`}>
        <span className="block h-4 w-2/5 rounded-full bg-black/10 dark:bg-white/10" />
        <span className="block h-3 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
        <span className="block h-3 w-4/5 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
      </div>
      {bar}
    </div>
  );
}

const Row = ({ label, icon, mark }: { label: string; icon: ReactNode; mark?: boolean }) => (
  <div className={`flex h-[46px] items-center justify-between px-4 text-[15px] ${mark ? "dp-row-mark font-semibold text-[#0a7aff]" : "text-black/55 dark:text-white/55"}`}>
    {label} {icon}
  </div>
);

/** Step 2: the Share menu scrolled to "Add to Home Screen". */
export function IosListArt() {
  return (
    <div aria-hidden className={FRAME}>
      <div className="absolute inset-x-3 bottom-0 top-4 rounded-t-[22px] bg-[#f6f6f8] px-3 pt-2.5 dark:bg-[#26272d]">
        <span className="mx-auto block h-1 w-9 rounded-full bg-black/15 dark:bg-white/20" />
        <div className="dp-install-scroll mt-3 divide-y divide-black/[0.07] overflow-hidden rounded-[14px] bg-white dark:divide-white/10 dark:bg-[#33343b]">
          <Row label="Add to Reading List" icon={<Eye className="size-[18px]" />} />
          <Row label="Add Bookmark" icon={<Star className="size-[18px]" />} />
          <Row label="Add to Home Screen" icon={<SquarePlus className="size-5" />} mark />
        </div>
      </div>
    </div>
  );
}

/** Step 3: the "Add to Home Screen" page with Add marked. */
export function IosAddArt() {
  return (
    <div aria-hidden className={FRAME}>
      <div className="absolute inset-x-3 bottom-0 top-4 rounded-t-[22px] bg-[#f6f6f8] px-4 pt-3 dark:bg-[#26272d]">
        <div className="flex items-center justify-between text-[14px]">
          <span className="text-[#0a7aff] opacity-60">Cancel</span>
          <span className="font-semibold text-black/75 dark:text-white/85">Add to Home Screen</span>
          <span className="dp-tap relative rounded-full px-2.5 py-1 font-semibold text-[#0a7aff]">Add</span>
        </div>
        <div className="mt-5 flex items-center gap-3.5 rounded-[16px] bg-white p-3.5 dark:bg-[#33343b]">
          <AppIcon className="size-[54px] shrink-0 rounded-[13px]" />
          <div className="min-w-0 flex-1 text-black/80 dark:text-white/85">
            <p className="border-b border-black/10 pb-1.5 text-[15px] dark:border-white/10">DreamPocket</p>
            <p className="truncate pt-1.5 text-[12.5px] opacity-55">https://dream-pocket.vercel.app/</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Android browsers without an install popup: the ⋮ menu, then its "Install app" row. */
export function AndroidMenuArt({ step }: { step: 0 | 1 }) {
  return (
    <div aria-hidden className={FRAME}>
      <div className="absolute inset-x-0 top-0 flex h-[54px] items-center gap-3 bg-white px-4 dark:bg-[#2b2c33]">
        <span className="h-8 flex-1 truncate rounded-full bg-black/[0.06] px-3.5 text-[12.5px] leading-8 text-black/60 dark:bg-white/10 dark:text-white/70">dream-pocket.vercel.app</span>
        <span className={`relative grid size-9 place-items-center rounded-full text-black/70 dark:text-white/80 ${step === 0 ? "dp-tap" : ""}`}>
          <MoreVertical className="size-5" />
        </span>
      </div>
      {step === 1 ? (
        <div className="absolute right-3 top-[46px] w-[212px] divide-y divide-black/[0.06] overflow-hidden rounded-[16px] bg-white shadow-[0_16px_40px_-14px_rgb(0_0_0/0.4)] dark:divide-white/10 dark:bg-[#33343b]">
          <Row label="New tab" icon={null} />
          <Row label="Install app" icon={<SquarePlus className="size-5" />} mark />
          <Row label="Settings" icon={null} />
        </div>
      ) : (
        <div className="absolute inset-x-8 top-[86px] space-y-2.5">
          <span className="block h-4 w-2/5 rounded-full bg-black/10 dark:bg-white/10" />
          <span className="block h-3 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          <span className="block h-3 w-4/5 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
        </div>
      )}
    </div>
  );
}
