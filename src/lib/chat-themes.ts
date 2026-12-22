/**
 * Group chat wallpapers (WhatsApp "Chat theme"): ONE list, any theme works in light and dark mode.
 * Doodle themes tint the money doodle (`/chat/doodle.svg`, used as a mask); photo themes use a
 * wallpaper picture. Each theme also colours your own expense cards, with a light shade for light
 * mode and a deep shade for dark mode so text always stays readable.
 * Saved on this device only (localStorage), like WhatsApp's wallpaper setting.
 */
import { useEffect, useState } from "react";
import { tk } from "@/lib/i18n";

/** A colour for light mode and one for dark mode. */
type Pair = { l: string; d: string };

export type ChatTheme = {
  id: string;
  /** i18n key (English text); render with t(). */
  name: string;
  kind: "doodle" | "photo";
  /** Wallpaper base colour (under the doodle or picture). */
  bg: Pair;
  /** Doodle tint and how strong it shows; opacity 0 = no doodle. */
  doodle: Pair;
  doodleOpacity: Pair;
  /** Wallpaper picture (photo themes). */
  image?: string;
  /** Small picture for the picker. */
  thumb?: string;
  /** Your own expense cards. */
  mine: Pair;
};

const same = (c: string): Pair => ({ l: c, d: c });
const doodle = (id: string, name: string, bg: string, tint: string, op: number, mine: Pair): ChatTheme => ({
  id,
  name,
  kind: "doodle",
  bg: same(bg),
  doodle: same(tint),
  doodleOpacity: same(String(op)),
  mine,
});
/** `file`: the picture's name in /chat/ when it differs from the id (ids must be unique). */
const photo = (id: string, name: string, bg: string, mine: Pair, file = id): ChatTheme => ({
  id,
  name,
  kind: "photo",
  bg: same(bg),
  doodle: same("#000"),
  doodleOpacity: same("0"),
  image: `/chat/${file}.webp`,
  thumb: `/chat/${file}-thumb.webp`,
  mine,
});

export const CHAT_THEMES: ChatTheme[] = [
  // The app's own look: follows light / dark mode.
  {
    id: "default",
    name: tk("Default"),
    kind: "doodle",
    bg: { l: "#eef0f4", d: "#0b0b0d" },
    doodle: { l: "#5b6270", d: "#ffffff" },
    doodleOpacity: { l: "0.07", d: "0.06" },
    mine: { l: "#e4effd", d: "#1e3352" },
  },
  doodle("cream", tk("Cream"), "#efe7dc", "#8a7258", 0.13, { l: "#d9fdd3", d: "#005c4b" }),
  doodle("mint", tk("Mint"), "#dcefe4", "#3d7a5c", 0.12, { l: "#c9f2d9", d: "#0f5c3c" }),
  doodle("sky", tk("Sky"), "#dce8f6", "#3f6290", 0.12, { l: "#cfe2ff", d: "#1d3f73" }),
  doodle("blush", tk("Blush"), "#f6e1e6", "#9a5568", 0.12, { l: "#ffd9e2", d: "#6e2a44" }),
  doodle("forest", tk("Forest"), "#0d1f18", "#3fb98a", 0.16, { l: "#d3f5e3", d: "#0f5a40" }),
  doodle("ocean", tk("Ocean"), "#0b1a2b", "#4c8fe0", 0.16, { l: "#d6e7ff", d: "#1b4279" }),
  doodle("teal", tk("Teal"), "#08201f", "#36b5a8", 0.16, { l: "#cdf3ee", d: "#0d5953" }),
  doodle("grape", tk("Grape"), "#1a1228", "#9a7ae6", 0.17, { l: "#e7defd", d: "#4a2f86" }),
  doodle("berry", tk("Berry"), "#24101c", "#e06aa8", 0.16, { l: "#ffdcee", d: "#7a2356" }),
  doodle("ember", tk("Ember"), "#26150a", "#ee8a3c", 0.16, { l: "#ffe4cc", d: "#7a3f12" }),
  doodle("ruby", tk("Ruby"), "#260d0f", "#e25c5c", 0.16, { l: "#ffdcdc", d: "#7a2226" }),
  doodle("olive", tk("Olive"), "#1a1c0c", "#b2b84a", 0.17, { l: "#eef2c8", d: "#525a17" }),
  doodle("graphite", tk("Graphite"), "#151619", "#9aa0aa", 0.14, { l: "#e3e6eb", d: "#3a3f48" }),
  photo("lavender-silk", tk("Lavender silk"), "#b9a4e6", { l: "#ece4ff", d: "#4b3a80" }),
  photo("peach-silk", tk("Peach silk"), "#efb27a", { l: "#ffe6cf", d: "#7a4318" }),
  photo("mint-silk", tk("Mint silk"), "#9fd8bf", { l: "#d6f5e6", d: "#13614a" }),
  photo("charcoal-silk", tk("Charcoal silk"), "#1d1e22", { l: "#e6e7ea", d: "#3b3e46" }),
  photo("night-wave", tk("Night wave"), "#0c0d11", { l: "#dfe3ea", d: "#2f3540" }),
  photo("sea", tk("Sea"), "#2a8a9a", { l: "#d2f0f4", d: "#0f5866" }, "ocean"),
  photo("clouds", tk("Clouds"), "#8fb4e0", { l: "#dbe9ff", d: "#234a80" }, "sky"),
  photo("petals", tk("Petals"), "#f0b9cb", { l: "#ffe0ea", d: "#7a2f4c" }),
  photo("sunset", tk("Sunset"), "#e7a07e", { l: "#ffe1cf", d: "#7d3a2a" }),
];

const KEY = "dp-chat-theme";
const EVENT = "dp-chat-theme";

/** Old saves were {light, dark}; keep the light pick if it still exists, else the default. */
export function readChatTheme(): string {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return "default";
    let id: unknown = raw;
    if (raw.startsWith("{")) id = (JSON.parse(raw) as { light?: string }).light;
    else if (raw.startsWith('"')) id = JSON.parse(raw);
    return typeof id === "string" && CHAT_THEMES.some((x) => x.id === id) ? id : "default";
  } catch {
    return "default";
  }
}

export function saveChatTheme(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* storage full or blocked: the choice lasts for this visit only */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function themeById(id: string): ChatTheme {
  return CHAT_THEMES.find((x) => x.id === id) ?? CHAT_THEMES[0]!;
}

/** The current choice, kept in step across open screens. */
export function useChatTheme(): [string, (id: string) => void] {
  const [choice, setChoice] = useState<string>(() => readChatTheme());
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

/** CSS variables for the chat (both modes; the page picks with `dark:`). */
export function chatThemeVars(id: string): Record<string, string> {
  const th = themeById(id);
  return {
    "--chat-bg-l": th.bg.l,
    "--chat-bg-d": th.bg.d,
    "--chat-doodle-l": th.doodle.l,
    "--chat-doodle-d": th.doodle.d,
    "--chat-dots-l": th.doodleOpacity.l,
    "--chat-dots-d": th.doodleOpacity.d,
    "--chat-mine-l": th.mine.l,
    "--chat-mine-d": th.mine.d,
  };
}

/** The doodle mask, shared by the chat and the picker. */
export const DOODLE_MASK = {
  WebkitMaskImage: "url(/chat/doodle.svg)",
  maskImage: "url(/chat/doodle.svg)",
  WebkitMaskRepeat: "repeat",
  maskRepeat: "repeat",
} as const;
