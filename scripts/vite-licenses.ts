/**
 * Open-source licence notices, made at build time from the packages that really end up in the app.
 *
 * After Vite bundles the app, every bundled module path inside node_modules is mapped to its
 * package. For each package the plugin reads its package.json (name, version, licence, home page)
 * and its LICENSE / NOTICE files, then writes two files into the build:
 *   - licenses.json             short list the Settings > About > Open Source Licenses page shows
 *   - third-party-notices.txt   the full licence texts (MIT/BSD/Apache need the text kept with copies)
 *
 * The service worker (built separately by vite-plugin-pwa) and the Capacitor phone shells use a
 * few packages that are not in the page bundle; they are added from EXTRA. Fonts come from Google
 * Fonts under the SIL Open Font License.
 */
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

type Entry = { name: string; version: string; license: string; url?: string; text?: string };

/** Used by the service worker or the Android/iOS apps, not by the page bundle. */
const EXTRA = [
  "workbox-core",
  "workbox-precaching",
  "workbox-routing",
  "workbox-strategies",
  "workbox-expiration",
  "@capacitor/android",
  "@capacitor/ios",
  "@capgo/capacitor-native-biometric",
  "capacitor-secure-storage-plugin",
];

const FONTS: Entry[] = [
  { name: "Inter (font)", version: "", license: "OFL-1.1", url: "https://github.com/rsms/inter" },
  { name: "Poppins (font)", version: "", license: "OFL-1.1", url: "https://github.com/itfoundry/Poppins" },
];

const LICENSE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

function packageRoot(id: string): string | null {
  const clean = id.replace(/^\0/, "").split("?")[0]!.replace(/\\/g, "/");
  const i = clean.lastIndexOf("/node_modules/");
  if (i < 0) return null;
  const rest = clean.slice(i + "/node_modules/".length).split("/");
  const name = rest[0]!.startsWith("@") ? `${rest[0]}/${rest[1]}` : rest[0]!;
  return `${clean.slice(0, i)}/node_modules/${name}`;
}

function repoUrl(pkg: Record<string, unknown>): string | undefined {
  const r = pkg["repository"];
  let url = typeof r === "string" ? r : (r as { url?: string } | undefined)?.url;
  if (!url && typeof pkg["homepage"] === "string") url = pkg["homepage"] as string;
  if (!url) return undefined;
  url = url.replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git:\/\//, "https://");
  if (/^github:/.test(url)) url = url.replace(/^github:/, "https://github.com/");
  else if (/^[\w.-]+\/[\w.-]+$/.test(url)) url = `https://github.com/${url}`;
  return /^https?:\/\//.test(url) ? url : undefined;
}

function licenseOf(pkg: Record<string, unknown>): string {
  const l = pkg["license"] ?? pkg["licenses"];
  if (typeof l === "string") return l;
  if (Array.isArray(l)) return l.map((x) => (typeof x === "string" ? x : (x as { type?: string }).type ?? "")).filter(Boolean).join(" OR ");
  if (l && typeof l === "object") return (l as { type?: string }).type ?? "See licence text";
  return "See licence text";
}

function readEntry(root: string): Entry | null {
  let pkg: Record<string, unknown>;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  } catch {
    return null;
  }
  if (typeof pkg["name"] !== "string" || pkg["private"] === true) return null;
  let text = "";
  try {
    for (const f of fs.readdirSync(root).filter((f) => LICENSE_FILE.test(f)).sort()) {
      const body = fs.readFileSync(path.join(root, f), "utf8").trim();
      if (body) text += (text ? "\n\n" : "") + body;
    }
  } catch {
    /* no licence files */
  }
  return {
    name: pkg["name"] as string,
    version: String(pkg["version"] ?? ""),
    license: licenseOf(pkg),
    url: repoUrl(pkg),
    text: text || undefined,
  };
}

export function licensesPlugin(): Plugin {
  return {
    name: "dream-pocket-licenses",
    apply: "build",
    generateBundle(_opts, bundle) {
      const roots = new Set<string>();
      for (const out of Object.values(bundle)) {
        if (out.type !== "chunk") continue;
        const ids = (out as { moduleIds?: string[] }).moduleIds ?? Object.keys(out.modules ?? {});
        for (const id of ids) {
          const r = packageRoot(id);
          if (r) roots.add(r);
        }
      }
      const nm = path.resolve("node_modules").replace(/\\/g, "/");
      for (const name of EXTRA) roots.add(`${nm}/${name}`);

      const byName = new Map<string, Entry>();
      for (const r of roots) {
        const e = readEntry(r);
        if (e && !byName.has(`${e.name}@${e.version}`)) byName.set(`${e.name}@${e.version}`, e);
      }
      const list = [...byName.values(), ...FONTS].sort((a, b) => a.name.localeCompare(b.name));

      const notices = [
        "Dream Pocket - third-party open-source notices",
        `Generated at build time on ${new Date().toISOString().slice(0, 10)} from the packages included in the app.`,
        "",
      ];
      for (const e of list) {
        notices.push("=".repeat(78), `${e.name}${e.version ? ` ${e.version}` : ""}  (${e.license})`);
        if (e.url) notices.push(e.url);
        notices.push("", e.text ?? (e.license === "OFL-1.1" ? "SIL Open Font License 1.1: https://openfontlicense.org/open-font-license-official-text/" : `Licensed under ${e.license}. The package did not include a separate licence file.`), "");
      }

      this.emitFile({
        type: "asset",
        fileName: "licenses.json",
        source: JSON.stringify(list.map(({ text: _t, ...rest }) => rest)),
      });
      this.emitFile({ type: "asset", fileName: "third-party-notices.txt", source: notices.join("\n") });
    },
  };
}
