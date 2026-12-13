/**
 * Group chat wallpapers (WhatsApp "Chat theme"): one pick for light mode and one for dark mode.
 * Saved on this device only (localStorage), like WhatsApp's wallpaper setting.
 */
import { useEffect, useState } from "react";
import { tk } from "@/lib/i18n";

export type ChatTheme = {
  id: string;
  /** i18n key (English text); render with t(). */
  name: string;
  bg: string;
  /** Opacity of the dot pattern, 0 = plain colour. */
  dots: number;
};

export const LIGHT_THEMES: ChatTheme[] = [
  { id: "default", name: tk("Default"), bg: "#eef0f4", dots: 0.05 },
  { id: "mint", name: tk("Mint"), bg: "#e2f3ea", dots: 0.06 },
  { id: "sky", name: tk("Sky"), bg: "#e1ecfa", dots: 0.06 },
  { id: "peach", name: tk("Peach"), bg: "#fbeadf", dots: 0.06 },
  { id: "lavender", name: tk("Lavender"), bg: "#ece7fa", dots: 0.06 },
  { id: "sand", name: tk("Sand"), bg: "#f2ead9", dots: 0.07 },
  { id: "rose", name: tk("Rose"), bg: "#fbe6ec", dots: 0.06 },
  { id: "white", name: tk("Plain white"), bg: "#ffffff", dots: 0 },
];

export const DARK_THEMES: ChatTheme[] = [
  { id: "default", name: tk("Default"), bg: "#0b0b0d", dots: 0.07 },
  { id: "forest", name: tk("Forest"), bg: "#0a1a13", dots: 0.08 },
  { id: "navy", name: tk("Navy"), bg: "#0a1222", dots: 0.08 },
  { id: "plum", name: tk("Plum"), bg: "#1a0f22", dots: 0.08 },
  { id: "cocoa", name: tk("Cocoa"), bg: "#1b130d", dots: 0.08 },
  { id: "teal", name: tk("Teal"), bg: "#06191b", dots: 0.08 },
  { id: "slate", name: tk("Slate"), bg: "#15181e", dots: 0.07 },
  { id: "black", name: tk("Pure black"), bg: "#000000", dots: 0 },
];

export type ChatThemeChoice = { light: string; dark: string };
const KEY = "dp-chat-theme";
const EVENT = "dp-chat-theme";

export function readChatTheme(): ChatThemeChoice {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<ChatThemeChoice>;
    return { light: v.light || "default", dark: v.dark || "default" };
  } catch {
    return { light: "default", dark: "default" };
  }
}

export function saveChatTheme(next: ChatThemeChoice) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: the choice lasts for this visit only */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function themeById(list: ChatTheme[], id: string): ChatTheme {
  return list.find((x) => x.id === id) ?? list[0]!;
}

/** The current choice, kept in step across open screens. */
export function useChatTheme(): [ChatThemeChoice, (next: ChatThemeChoice) => void] {
  const [choice, setChoice] = useState<ChatThemeChoice>(() => readChatTheme());
  useEffect(() => {
    const sync = () => setChoice(readChatTheme());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return [choice, saveChatTheme];
}

/** CSS variables for the chat background (both modes; the page picks with `dark:`). */
export function chatThemeVars(choice: ChatThemeChoice): Record<string, string> {
  const l = themeById(LIGHT_THEMES, choice.light);
  const d = themeById(DARK_THEMES, choice.dark);
  return { "--chat-bg-l": l.bg, "--chat-bg-d": d.bg, "--chat-dots-l": String(l.dots), "--chat-dots-d": String(d.dots) };
}
