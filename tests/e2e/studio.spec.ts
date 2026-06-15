import { expect, test } from "@playwright/test";

test("studio loads, renders a nonblank canvas, and exposes v1 transforms", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Shader Studio" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add Lumen/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add ASCII/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Export PNG/i })).toBeVisible();

  await page.getByRole("button", { name: /Add ASCII/i }).click();
  await page.getByRole("button", { name: /Move selected layer up/i }).click();
  await page.getByLabel("Blend mode").selectOption("screen");

  const nonBlank = await page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] > 12 || pixels[index + 1] > 12 || pixels[index + 2] > 12) {
        return true;
      }
    }
    return false;
  });

  expect(nonBlank).toBe(true);
});
