// Chat theme doodle tile (founder 2026-12-13: WhatsApp-like doodle wallpapers, but our own art).
// Money-and-home line icons from lucide (ISC licence) scattered on a 360 px tile that repeats
// seamlessly. The page tints it with CSS (mask), so one file serves every doodle colour.
// Run: node scripts/make-chat-doodle.mjs   (writes public/chat/doodle.svg)
import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as L from "lucide-react";

const ICONS = [
  "PiggyBank", "Wallet", "Coins", "ShoppingBag", "Receipt", "Calculator", "House", "TrendingUp",
  "Sprout", "Gift", "Plane", "Car", "Utensils", "ShoppingCart", "Heart", "Star", "IndianRupee",
  "CreditCard", "Smartphone", "Coffee", "Landmark", "Target", "Banknote", "Sun",
];
const TILE = 360;
// A loose grid with jitter, so it reads as hand-scattered (fixed numbers: same tile every run).
const spots = [];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let gy = 0; gy < 5; gy++) {
  for (let gx = 0; gx < 5; gx++) {
    const x = gx * 72 + 12 + rnd() * 26 + (gy % 2) * 18;
    const y = gy * 72 + 10 + rnd() * 26;
    spots.push({ x: x % TILE, y, r: Math.round(rnd() * 50 - 25), s: 26 + Math.round(rnd() * 12) });
  }
}
let i = 0;
const parts = spots.map(({ x, y, r, s }) => {
  const Icon = L[ICONS[i++ % ICONS.length]];
  const inner = renderToStaticMarkup(createElement(Icon, { size: 24, strokeWidth: 1.5 }))
    .replace(/^<svg[^>]*>/, "")
    .replace(/<\/svg>$/, "");
  const k = s / 24;
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r} ${s / 2} ${s / 2}) scale(${k.toFixed(3)})" fill="none" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
});
// small dots and rings between the icons
for (let n = 0; n < 22; n++) {
  const x = (rnd() * TILE).toFixed(1);
  const y = (rnd() * TILE).toFixed(1);
  parts.push(n % 3 ? `<circle cx="${x}" cy="${y}" r="1.6" fill="#000"/>` : `<circle cx="${x}" cy="${y}" r="3.2" fill="none" stroke="#000" stroke-width="1.2"/>`);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}" viewBox="0 0 ${TILE} ${TILE}">${parts.join("")}</svg>`;
fs.mkdirSync("public/chat", { recursive: true });
fs.writeFileSync("public/chat/doodle.svg", svg);
console.log("public/chat/doodle.svg", svg.length, "bytes");
