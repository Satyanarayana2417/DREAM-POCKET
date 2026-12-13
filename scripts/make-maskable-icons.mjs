/**
 * One-off: makes the Android "maskable" app icons from public/pwa-512x512.png.
 * Android crops maskable icons to a circle / squircle, so the logo must sit inside the centre
 * safe zone (a circle of 40% of the size). Light pixels (the icon's own white card, its faint
 * border and shadow) become one flat background; the "dp" logo is scaled so its farthest coloured
 * pixel is 33% of the size from the centre.
 * Run: node scripts/make-maskable-icons.mjs
 */
import sharp from "sharp";

const BG = { r: 253, g: 253, b: 253 };
const { data, info } = await sharp("public/pwa-512x512.png").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const out = Buffer.alloc(W * W * 3);
let maxD = 0;
for (let i = 0; i < W * W; i++) {
  const [r, g, b, a] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3] / 255];
  // flatten on the background
  let R = r * a + BG.r * (1 - a), G = g * a + BG.g * (1 - a), B = b * a + BG.b * (1 - a);
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const ink = !(min > 200 && max - min < 18); // not a light grey / white pixel
  if (!ink) { R = BG.r; G = BG.g; B = BG.b; }
  else {
    const x = i % W, y = Math.floor(i / W);
    maxD = Math.max(maxD, Math.hypot(x - W / 2, y - W / 2));
  }
  out[i * 3] = R; out[i * 3 + 1] = G; out[i * 3 + 2] = B;
}
const scale = Math.min(1, (0.33 * W) / maxD);
console.log({ maxD: Math.round(maxD), scale: scale.toFixed(3) });
const inner = Math.round(W * scale);
const logo = await sharp(out, { raw: { width: W, height: W, channels: 3 } }).resize(inner, inner).png().toBuffer();
for (const size of [512, 192]) {
  const off = Math.round((W - inner) / 2);
  const full = await sharp({ create: { width: W, height: W, channels: 3, background: BG } })
    .composite([{ input: logo, left: off, top: off }])
    .png()
    .toBuffer();
  await sharp(full).resize(size, size).png({ compressionLevel: 9 }).toFile(`public/maskable-${size}x${size}.png`);
}
console.log("wrote public/maskable-512x512.png and public/maskable-192x192.png");
