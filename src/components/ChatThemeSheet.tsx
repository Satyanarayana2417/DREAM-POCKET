/**
 * Chat theme picker (WhatsApp: Chat theme > Light / Dark). Each mode has its own wallpaper;
 * a tap applies it at once. Previews show a small chat so people see what they pick.
 */
import { useState } from "react";
import { Check, Moon, Sun } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { t } from "@/lib/i18n";
import { DARK_THEMES, LIGHT_THEMES, useChatTheme, type ChatTheme } from "@/lib/chat-themes";

const DOTS =
  "radial-gradient(circle at 10px 10px, currentColor 1.1px, transparent 1.3px), radial-gradient(circle at 30px 25px, currentColor 0.8px, transparent 1px)";

function Preview({ theme, dark, selected, onPick }: { theme: ChatTheme; dark: boolean; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={t(theme.name)}
      onClick={onPick}
      className="group flex flex-col items-center gap-1.5 rounded-2xl p-1 text-[12.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#0a8a5f]"
    >
      <span
        className={`relative block aspect-[9/14] w-full overflow-hidden rounded-[16px] ring-2 transition-[box-shadow,transform] duration-200 group-active:scale-95 ${
          selected ? "ring-[#0a8a5f]" : dark ? "ring-white/10" : "ring-black/[0.08]"
        }`}
        style={{ backgroundColor: theme.bg, clipPath: "inset(0 round 16px)" }}
      >
        <span
          aria-hidden
          className={`absolute inset-0 ${dark ? "text-white" : "text-black"}`}
          style={{ backgroundImage: DOTS, backgroundSize: "40px 40px", opacity: theme.dots * 2.2 }}
        />
        {/* a tiny chat: one bubble from someone, one system note */}
        <span className={`absolute left-2 right-5 top-3 h-4 rounded-md ${dark ? "bg-[#2a2a2e]" : "bg-white"} shadow-sm`} />
        <span className={`absolute left-1/2 top-9 h-2.5 w-3/5 -translate-x-1/2 rounded ${dark ? "bg-[#3a3320]" : "bg-[#fff6d6]"}`} />
        <span className="absolute bottom-3 left-5 right-2 h-4 rounded-md bg-[#0b57d0]/85" />
        {selected && (
          <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-[#0a8a5f] text-white shadow">
            <Check className="size-3" strokeWidth={3} />
          </span>
        )}
      </span>
      <span className={selected ? "text-[#0a8a5f] dark:text-[#34d399]" : "text-muted-foreground"}>{t(theme.name)}</span>
    </button>
  );
}

export function ChatThemeSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [choice, setChoice] = useChatTheme();
  const isDark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  const [mode, setMode] = useState<"light" | "dark">(isDark ? "dark" : "light");
  const list = mode === "dark" ? DARK_THEMES : LIGHT_THEMES;
  const current = mode === "dark" ? choice.dark : choice.light;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-[28px] border-0 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 md:mx-auto md:max-w-[560px]">
        <div aria-hidden className="mx-auto mb-4 h-1 w-10 rounded-full bg-foreground/15" />
        <SheetTitle className="text-[21px] font-semibold tracking-tight">{t("Chat theme")}</SheetTitle>
        <SheetDescription className="mt-0.5 text-[14px]">
          {t("Pick a wallpaper for light mode and one for dark mode. Only you see it, on this phone.")}
        </SheetDescription>

        <div role="tablist" aria-label={t("Chat theme")} className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-secondary/70 p-1 dark:bg-white/[0.06]">
          {(["light", "dark"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`flex h-10 items-center justify-center gap-2 rounded-full text-[14.5px] font-semibold transition-colors ${
                mode === m ? "bg-background text-foreground shadow-sm dark:bg-white/15" : "text-muted-foreground"
              }`}
            >
              {m === "light" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              {m === "light" ? t("Light mode") : t("Dark mode")}
            </button>
          ))}
        </div>

        <div role="radiogroup" aria-label={mode === "light" ? t("Light mode") : t("Dark mode")} className="mt-4 grid grid-cols-4 gap-2.5">
          {list.map((th) => (
            <Preview
              key={th.id}
              theme={th}
              dark={mode === "dark"}
              selected={current === th.id}
              onPick={() => setChoice(mode === "dark" ? { ...choice, dark: th.id } : { ...choice, light: th.id })}
            />
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
