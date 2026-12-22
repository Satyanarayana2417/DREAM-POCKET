/**
 * Chat theme picker (WhatsApp: Chat theme). One list: every theme works in light and dark mode.
 * A tap applies it at once, for everyone in the group (the chat shows who changed it). Each
 * preview shows a tiny chat on that wallpaper: a card from someone else and your own card in
 * the theme's colour.
 */
import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { t } from "@/lib/i18n";
import { CHAT_THEMES, DOODLE_MASK, chatThemeVars, type ChatTheme } from "@/lib/chat-themes";

export function ChatWallpaper({ theme, size = 360 }: { theme: ChatTheme; size?: number }) {
  return (
    <>
      {theme.image && (
        <span aria-hidden className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${theme.image})` }} />
      )}
      {theme.kind === "doodle" && (
        <span
          aria-hidden
          className="absolute inset-0 bg-[var(--chat-doodle-l)] opacity-[var(--chat-dots-l)] dark:bg-[var(--chat-doodle-d)] dark:opacity-[var(--chat-dots-d)]"
          style={{ ...DOODLE_MASK, WebkitMaskSize: `${size}px`, maskSize: `${size}px` }}
        />
      )}
    </>
  );
}

function Preview({ theme, selected, disabled, onPick }: { theme: ChatTheme; selected: boolean; disabled?: boolean; onPick: () => void }) {
  const vars = chatThemeVars(theme.id);
  const wall = theme.thumb ? { ...theme, image: theme.thumb } : theme;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={t(theme.name)}
      disabled={disabled}
      onClick={onPick}
      className="group flex disabled:cursor-not-allowed disabled:opacity-60 flex-col items-center gap-1.5 rounded-2xl p-1 text-[12.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#0a8a5f]"
    >
      <span
        className={`relative block aspect-[9/15] w-full overflow-hidden rounded-[16px] bg-[var(--chat-bg-l)] ring-2 transition-[box-shadow,transform] duration-200 group-active:scale-95 dark:bg-[var(--chat-bg-d)] ${
          selected ? "ring-[#0a8a5f] dark:ring-[#34d399]" : "ring-black/[0.08] dark:ring-white/10"
        }`}
        style={{ ...(vars as CSSProperties), clipPath: "inset(0 round 16px)", WebkitMaskImage: "-webkit-radial-gradient(white, black)" }}
      >
        <ChatWallpaper theme={wall} size={150} />
        {/* a tiny chat: someone's card, then yours in the theme colour */}
        <span className="absolute left-2 right-6 top-[22%] h-[17%] rounded-[8px] rounded-tl-[3px] bg-white shadow-[0_1px_1px_rgb(0_0_0/0.12)] dark:bg-[#1c1c1e]" />
        <span className="absolute bottom-[24%] left-6 right-2 h-[17%] rounded-[8px] rounded-tr-[3px] bg-[var(--chat-mine-l)] shadow-[0_1px_1px_rgb(0_0_0/0.12)] dark:bg-[var(--chat-mine-d)]" />
        {selected && (
          <span className="absolute inset-x-0 bottom-2 mx-auto grid size-6 place-items-center rounded-full bg-[#0a8a5f] text-white shadow-md">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
        )}
      </span>
      <span className={`line-clamp-1 ${selected ? "text-[#0a8a5f] dark:text-[#34d399]" : "text-muted-foreground"}`}>{t(theme.name)}</span>
    </button>
  );
}

export function ChatThemeSheet({
  open,
  onOpenChange,
  value,
  onPick,
  canChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** The group's theme now. */
  value: string;
  onPick: (id: string) => void;
  /** False: this member may not change the group's theme (group permissions). */
  canChange: boolean;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-[28px] border-0 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 md:mx-auto md:max-w-[640px]">
        <div aria-hidden className="mx-auto mb-4 h-1 w-10 rounded-full bg-foreground/15" />
        <SheetTitle className="text-[21px] font-semibold tracking-tight">{t("Chat theme")}</SheetTitle>
        <SheetDescription className="mt-0.5 text-[14px]">
          {canChange
            ? t("Everyone in the group sees the theme you pick. Your own cards take its colour.")
            : t("Only admins can change this group's theme.")}
        </SheetDescription>
        <div role="radiogroup" aria-label={t("Chat theme")} className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
          {CHAT_THEMES.map((th) => (
            <Preview key={th.id} theme={th} selected={value === th.id} disabled={!canChange} onPick={() => value !== th.id && onPick(th.id)} />
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
