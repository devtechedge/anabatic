// Author-time screenshot capture for the README (BRIEF.md sections 10-11).
// Drives the production app, sets the time-of-day slider, verifies pixel
// variance with sharp before saving, and never fakes a frame.
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = process.env.SHOT_BASE ?? "http://localhost:3000";
const OUT = fileURLToPath(new URL("../docs/screenshots/", import.meta.url));
mkdirSync(OUT, { recursive: true });

async function pixelVariance(png) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const pixels = info.width * info.height;
  const channels = info.channels;
  const stride = Math.max(1, Math.floor(pixels / 8192));
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let p = 0; p < pixels; p += stride) {
    const i = p * channels;
    const lum = 0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0);
    sum += lum;
    sumSq += lum * lum;
    count += 1;
  }
  const mean = sum / Math.max(count, 1);
  return sumSq / Math.max(count, 1) - mean * mean;
}

async function setHour(page, hour) {
  await page.evaluate((value) => {
    const el = document.querySelector('input[aria-label="time of day"]');
    if (!el) return;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
    setter?.call(el, String(value));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, hour);
  await page.waitForTimeout(900);
}

const browser = await chromium.launch({
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

await page.goto(BASE + "/");
await page.getByTestId("loading").waitFor({ state: "detached", timeout: 30000 });
await page.waitForTimeout(1200);

async function shot(name) {
  const buf = await page.screenshot();
  const variance = await pixelVariance(buf);
  if (variance <= 50) {
    throw new Error(`refusing to save blank screenshot ${name} (variance ${variance.toFixed(1)})`);
  }
  writeFileSync(OUT + name, buf);
  console.log(`saved ${name} variance=${variance.toFixed(1)} bytes=${buf.length}`);
}

await shot("hero-golden-hour.png");

await setHour(page, 6);
await shot("time-0600.png");
await setHour(page, 14);
await shot("time-1400.png");
await setHour(page, 18);
await shot("time-1800.png");

await browser.close();
