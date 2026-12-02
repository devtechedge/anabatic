import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/** Pixel variance of a screenshot buffer; blank canvases score ~0. */
async function pixelVariance(png: Buffer): Promise<number> {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const channels = info.channels;
  const pixels = info.width * info.height;
  // Sample up to ~4096 pixels for speed; variance over RGB luminance.
  const stride = Math.max(1, Math.floor(pixels / 4096));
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

async function loadAndWait(page: Page): Promise<void> {
  await page.goto("/");
  // Real chunk progress, then the overlay unmounts.
  await expect(page.getByTestId("loading")).toHaveCount(0, { timeout: 30_000 });
  await page.waitForTimeout(800);
}

test("loads, renders non-blank canvas, shows airspeed, no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));

  await loadAndWait(page);

  // HUD shows airspeed text.
  const airspeed = page.getByTestId("airspeed");
  await expect(airspeed).toBeVisible();
  await expect(airspeed).toContainText(/\d+\s*km\/h/);

  // Canvas is non-blank: screenshot pixel variance above a floor.
  const shot = await page.screenshot();
  const variance = await pixelVariance(shot);
  expect(variance, `screenshot pixel variance ${variance.toFixed(1)}`).toBeGreaterThan(50);

  expect(errors, errors.join("\n")).toEqual([]);
});

test("C key changes the camera", async ({ page }) => {
  await loadAndWait(page);
  const before = await page.screenshot();
  await page.keyboard.press("c");
  await page.waitForTimeout(700);
  const after = await page.screenshot();
  expect(before.equals(after)).toBe(false);
  // The active camera chip reflects the new mode.
  await expect(page.locator(".hud__chip--mode")).not.toHaveText("chase");
});

test("no horizontal overflow at 390x844", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loadAndWait(page);
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth };
  });
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
});
