import { useEffect, useMemo, useState } from "react";
import { ExternalLink, FileText, Search } from "lucide-react";
import { t } from "@/lib/i18n";

type Pkg = { name: string; version: string; license: string; url?: string };

/**
 * Settings > About > Open Source Licenses. The list is made at build time from the packages that
 * are really inside the app (scripts/vite-licenses.ts writes /licenses.json and the full texts in
 * /third-party-notices.txt), so it never goes stale.
 */
export function OpenSourceLicenses() {
  const [list, setList] = useState<Pkg[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/licenses.json", { cache: "no-cache" })
      .then((r) => (r.ok ? (r.json() as Promise<Pkg[]>) : Promise.reject(new Error(String(r.status)))))
      .then((d) => live && setList(Array.isArray(d) ? d : []))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of list ?? []) m.set(p.license, (m.get(p.license) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [list]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list ?? []).filter((p) => !s || p.name.toLowerCase().includes(s) || p.license.toLowerCase().includes(s));
  }, [list, q]);

  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-5">
      <div className="px-1">
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          {t("Dream Pocket is built with these open-source packages. Thank you to everyone who makes them.")}
        </p>
        {list && (
          <p className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[12px] font-semibold text-primary">
              {t("{count} packages", { count: list.length })}
            </span>
            {counts.map(([lic, n]) => (
              <span key={lic} className="rounded-full bg-secondary px-2.5 py-1 text-[12px] font-medium text-muted-foreground">
                {lic} · {n}
              </span>
            ))}
          </p>
        )}
      </div>

      <a
        href="/third-party-notices.txt"
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-[52px] items-center gap-3.5 rounded-[18px] bg-card px-4 py-2.5 text-[16px] text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span aria-hidden className="grid size-[30px] shrink-0 place-items-center rounded-[8px] bg-indigo-500 text-white">
          <FileText className="size-[17px] stroke-[2.1]" />
        </span>
        <span className="min-w-0 flex-1">{t("Full license texts")}</span>
        <ExternalLink aria-hidden className="size-4 text-muted-foreground" />
      </a>

      {failed && (
        <p className="surface px-4 py-4 text-[15px] text-muted-foreground">
          {t("The list could not be loaded. Check your internet connection and open this page again.")}
        </p>
      )}

      {!failed && !list && (
        <div aria-hidden className="group-list">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex min-h-[52px] items-center bg-card px-4">
              <span className="h-3.5 w-1/2 animate-pulse rounded-full bg-muted" />
            </div>
          ))}
        </div>
      )}

      {list && (
        <>
          <label className="relative block">
            <span className="sr-only">{t("Search")}</span>
            <Search aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Search")}
              className="h-11 w-full rounded-full border border-border bg-card ps-10 pe-4 text-[16px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary/40"
            />
          </label>
          <ul className="group-list">
            {shown.map((p) => {
              const body = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[16px] leading-tight text-foreground">{p.name}</span>
                    <span className="mt-0.5 block text-[13px] text-muted-foreground">
                      {p.version ? `${p.version} · ` : ""}
                      {p.license}
                    </span>
                  </span>
                  {p.url && <ExternalLink aria-hidden className="size-4 shrink-0 text-muted-foreground/60" />}
                </>
              );
              return (
                <li key={`${p.name}@${p.version}`} className="bg-card">
                  {p.url ? (
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[56px] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                    >
                      {body}
                    </a>
                  ) : (
                    <div className="flex min-h-[56px] items-center gap-3 px-4 py-2.5">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {shown.length === 0 && <p className="px-4 text-[15px] text-muted-foreground">{t("No results")}</p>}
        </>
      )}
    </div>
  );
}
