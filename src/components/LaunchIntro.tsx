import { useEffect, useState } from "react";
import { DotRing } from "./DotRing";
import { boot } from "@/lib/boot";

/**
 * App-open animation (founder's design, 2026-12-03): the colour dot rings fly toward the
 * viewer around the Dream Pocket logo. Plays once per app open for about 2 seconds, on top of
 * the app while it loads (it never adds time on top of loading), then fades away.
 * Purely visual: it never blocks or changes any app logic. Tap or any key skips it.
 * Reduced motion: the rings stay still and only fade (styles.css).
 */
const KEY = "dp-intro-played";
/** Visible time before the fade starts; with the fade the intro takes about 2 s. */
const MIN_MS = 1500;
const FADE_MS = 500; // matches the .dp-intro opacity transition
/** If loading is still going on, the intro stays (it is the loading animation) but never longer than this. */
const MAX_MS = 8000;

function shouldPlay() {
  if (typeof window === "undefined") return false;
  try {
    // Played earlier in this session. A reload within a few seconds of that (the service
    // worker activating a new version right after launch) continues the same intro.
    const at = Number(sessionStorage.getItem(KEY) || 0);
    if (at && Date.now() - at > 8000) return false;
    if (!at) sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* storage unavailable: still play once for this mount */
  }
  return true;
}

export function LaunchIntro() {
  const [show, setShow] = useState(() => {
    const play = shouldPlay();
    boot.setIntroVisible(play);
    return play;
  });
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!show) return;
    boot.setIntroVisible(true);
    const started = Date.now();
    let fadeTimer = 0;
    const finish = () => {
      if (fadeTimer) return;
      setLeaving(true);
      fadeTimer = window.setTimeout(() => {
        boot.setIntroVisible(false);
        setShow(false);
      }, FADE_MS);
    };
    // Leave once the rings have played and nothing is still loading underneath.
    const check = () => {
      const elapsed = Date.now() - started;
      if (elapsed >= MAX_MS || (elapsed >= MIN_MS && boot.holds() === 0)) finish();
    };
    const tick = window.setInterval(check, 100);
    const unsub = boot.subscribe(check);
    // Never hold the user hostage: a tap or any key skips the intro.
    window.addEventListener("keydown", finish);
    window.addEventListener("pointerdown", finish);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(fadeTimer);
      unsub();
      window.removeEventListener("keydown", finish);
      window.removeEventListener("pointerdown", finish);
      boot.setIntroVisible(false);
    };
  }, [show]);

  if (!show) return null;

  return (
    <div className={leaving ? "dp-intro is-leaving" : "dp-intro"} aria-hidden data-testid="launch-intro">
      <div className="dp-intro-center">
        <DotRing size={300} variant="toward" />
      </div>
    </div>
  );
}
