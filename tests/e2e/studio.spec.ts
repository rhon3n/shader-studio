import { expect, test } from "@playwright/test";

async function canvasChecksum(page: import("@playwright/test").Page) {
  return page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return 0;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let index = 0; index < pixels.length; index += 64) {
      sum = (sum + pixels[index] * 3 + pixels[index + 1] * 5 + pixels[index + 2] * 7 + pixels[index + 3]) % 1_000_000_007;
    }
    return sum;
  });
}

async function expectCanvasChanges(page: import("@playwright/test").Page) {
  const first = await canvasChecksum(page);
  await expect.poll(async () => canvasChecksum(page), {
    intervals: [50, 100, 250],
    timeout: 2_000,
  }).not.toBe(first);
}

async function setRange(page: import("@playwright/test").Page, label: string, value: string) {
  await page.getByLabel(label).evaluate((input, nextValue) => {
    const range = input as HTMLInputElement;
    const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
    valueSetter?.call(range, String(nextValue));
    range.dispatchEvent(new Event("input", { bubbles: true }));
    range.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

async function uploadGeneratedVideo(page: import("@playwright/test").Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    const stream = canvas.captureStream(12);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.start();
    for (let frame = 0; frame < 18; frame += 1) {
      ctx.fillStyle = `rgb(${frame * 12}, ${180 - frame * 6}, 220)`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(frame * 4, 20, 22, 54);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.stop();
    });
    const blob = new Blob(chunks, { type: "video/webm" });
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });

  await page.locator('input[type="file"]').setInputFiles({
    name: "shader-studio-test.webm",
    mimeType: "video/webm",
    buffer: Buffer.from(bytes),
  });
}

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

test("liquid shape visibly animates with default settings", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Add Liquid Shape/i }).click();
  await setRange(page, "Distortion", "0.9");
  await setRange(page, "Motion", "1.4");
  await expectCanvasChanges(page);
});

test("liquid shape samples an uploaded short video", async ({ page }) => {
  await page.goto("/");
  await uploadGeneratedVideo(page);
  await expect(page.getByText("shader-studio-test.webm")).toBeVisible();
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /Pause preview/i }).click();
  await expect(page.getByRole("button", { name: /Play preview/i })).toBeVisible();
  await page.getByRole("button", { name: /02 Liquid Shape normal/i }).click();
  await setRange(page, "Motion", "0");
  await setRange(page, "Grain", "0");
  await setRange(page, "Edge Pull", "0");
  await setRange(page, "Media Mix", "0");
  await page.waitForTimeout(100);
  const generatedChecksum = await canvasChecksum(page);
  await setRange(page, "Media Mix", "1");
  await expect.poll(async () => canvasChecksum(page), {
    intervals: [50, 100, 250],
    timeout: 2_000,
  }).not.toBe(generatedChecksum);
});

test("ascii transparent overlay keeps prior layers visible", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Add ASCII/i }).click();
  const before = await canvasChecksum(page);
  const transparent = page.getByLabel("Transparent BG");
  if (!(await transparent.isChecked())) {
    await transparent.check();
  }
  await page.getByLabel("Blend mode").selectOption("screen");
  await page.waitForTimeout(200);
  const after = await canvasChecksum(page);
  expect(after).not.toBe(0);
  expect(after).not.toBe(before);
});

test("particular drift can capture a deterministic snapshot", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Add Particular Drift/i }).click();
  await setRange(page, "Trail", "0");
  await page.getByRole("button", { name: /Capture Snapshot/i }).click();
  await expect(page.getByLabel("Snapshot")).toHaveValue("captured");
  await page.getByRole("button", { name: /Pause preview/i }).click();
  await expect(page.getByRole("button", { name: /Play preview/i })).toBeVisible();
  await page.waitForTimeout(100);
  const first = await canvasChecksum(page);
  expect(first).toBeGreaterThan(0);
  await expect.poll(async () => canvasChecksum(page), {
    intervals: [100, 150, 250],
    timeout: 1_500,
  }).toBe(first);
});

test("png export downloads a nonempty file", async ({ page }) => {
  await page.goto("/");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export PNG/i }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  expect(stream).not.toBeNull();
  let size = 0;
  if (stream) {
    for await (const chunk of stream) {
      size += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
    }
  }
  expect(size).toBeGreaterThan(1000);
});
