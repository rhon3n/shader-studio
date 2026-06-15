import { expect, test, type Download } from "@playwright/test";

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

async function setNumber(page: import("@playwright/test").Page, label: string, value: string) {
  await page.getByRole("spinbutton", { name: label, exact: true }).fill(value);
}

async function downloadBytes(download: Download) {
  const stream = await download.createReadStream();
  expect(stream).not.toBeNull();
  const chunks: Buffer[] = [];
  if (stream) {
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
  }
  return Buffer.concat(chunks);
}

function pngDimensions(bytes: Buffer) {
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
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

async function uploadGeneratedImage(page: import("@playwright/test").Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 160;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(18, 10, 60, 44);
    ctx.fillStyle = "#f97316";
    ctx.fillRect(18, 106, 60, 44);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((next) => resolve(next as Blob), "image/png"));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });

  await page.locator('input[type="file"]').setInputFiles({
    name: "shader-studio-frame-test.png",
    mimeType: "image/png",
    buffer: Buffer.from(bytes),
  });
}

test("studio loads, renders a nonblank canvas, and exposes v1 transforms", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Shader Studio" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add Media Prep/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add Lumen/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add ASCII/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Export PNG/i })).toBeVisible();
  await expect(page.getByText("media -> layer")).toBeVisible();
  await expect(page.getByText("prev -> output")).toBeVisible();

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
  await expect(page.getByLabel("Video speed")).toBeVisible();
  await setRange(page, "Video speed", "0.5");
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /02 Liquid Shape normal/i }).click();
  await setRange(page, "Motion", "1.2");
  await setRange(page, "Grain", "0");
  await setRange(page, "Edge Pull", "0.4");
  await setRange(page, "Media Mix", "0.7");
  await expectCanvasChanges(page);
  await page.getByRole("button", { name: /Pause preview/i }).click();
  await expect(page.getByRole("button", { name: /Play preview/i })).toBeVisible();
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

test("motion speed and liquid accent controls are exposed by modules", async ({ page }) => {
  await page.goto("/");
  const inspector = page.getByRole("region", { name: "Parameters and export" });
  await expect(inspector.getByLabel("Speed")).toBeVisible();

  await page.getByRole("button", { name: /02 Liquid Shape normal/i }).click();
  await expect(inspector.getByLabel("Speed")).toBeVisible();
  await expect(inspector.getByLabel("Accent", { exact: true })).toHaveValue("#7afcff");

  await page.getByRole("button", { name: /Add ASCII/i }).click();
  await expect(inspector.getByLabel("Char Rate")).toBeVisible();

  await page.getByRole("button", { name: /Add Particular Drift/i }).click();
  await expect(inspector.getByLabel("Motion Speed")).toBeVisible();
});

test("shader color controls can select transparent", async ({ page }) => {
  await page.goto("/");
  const inspector = page.getByRole("region", { name: "Parameters and export" });
  await page.getByRole("button", { name: /02 Liquid Shape normal/i }).click();
  await expect(inspector.getByLabel("Accent", { exact: true })).toHaveValue("#7afcff");
  await inspector.getByLabel("Accent transparent").check();
  await expect(inspector.getByLabel("Accent", { exact: true })).toBeDisabled();
  await inspector.getByLabel("Accent transparent").uncheck();
  await expect(inspector.getByLabel("Accent", { exact: true })).toBeEnabled();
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

test("source media framing controls change uploaded media composition", async ({ page }) => {
  await page.goto("/");
  await uploadGeneratedImage(page);
  await expect(page.getByText("shader-studio-frame-test.png")).toBeVisible();
  await expect(page.getByLabel("Media fit")).toBeVisible();
  await expect(page.getByText("432x720")).toBeVisible();
  await page.getByLabel("Aspect").selectOption("16:9");
  await expect(page.getByText("1280x720")).toBeVisible();
  const before = await canvasChecksum(page);
  await page.getByLabel("Media fit").selectOption("contain");
  await setRange(page, "Focus Y", "0");
  await setRange(page, "Media zoom", "1.6");
  await expect.poll(async () => canvasChecksum(page), {
    intervals: [50, 100, 250],
    timeout: 2_000,
  }).not.toBe(before);
});

test("uploaded media sets canvas aspect and canvas scale presets resize it", async ({ page }) => {
  await page.goto("/");
  await uploadGeneratedImage(page);
  await expect(page.getByText("shader-studio-frame-test.png")).toBeVisible();
  await expect(page.getByText("432x720")).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Canvas W", exact: true })).toHaveValue("432");
  await expect(page.getByRole("spinbutton", { name: "Canvas H", exact: true })).toHaveValue("720");
  await expect(page.getByRole("spinbutton", { name: "Export W", exact: true })).toHaveValue("432");
  await expect(page.getByRole("spinbutton", { name: "Export H", exact: true })).toHaveValue("720");

  await page.getByLabel("Canvas scale").selectOption("1.5");
  await expect(page.getByText("648x1080")).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Canvas W", exact: true })).toHaveValue("648");
  await expect(page.getByRole("spinbutton", { name: "Canvas H", exact: true })).toHaveValue("1080");
  await expect(page.getByLabel("Canvas scale")).toHaveValue("1.5");

  await setNumber(page, "Canvas W", "640");
  await expect(page.getByLabel("Canvas scale")).toHaveValue("custom");
});

test("media prep inserts before shaders and visibly changes downstream output", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Add Media Prep/i }).click();
  await expect(page.getByRole("heading", { name: "Media Prep" })).toBeVisible();
  await expect(page.getByRole("button", { name: /01 Media Prep normal/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /02 Lumen normal/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /03 Liquid Shape normal/i })).toBeVisible();
  const before = await canvasChecksum(page);
  await setRange(page, "Hue Shift", "120");
  await setRange(page, "Contrast", "2.4");
  await setRange(page, "Vignette", "0.8");
  await expect.poll(async () => canvasChecksum(page), {
    intervals: [50, 100, 250],
    timeout: 2_000,
  }).not.toBe(before);
});

test("media prep color controls work as a standalone layer without canvas filters", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(CanvasRenderingContext2D.prototype, "filter", {
      configurable: true,
      get() {
        return "none";
      },
      set() {
        return undefined;
      },
    });
  });

  await page.goto("/");
  await uploadGeneratedImage(page);
  await expect(page.getByText("shader-studio-frame-test.png")).toBeVisible();
  await page.getByRole("button", { name: /01 Lumen normal/i }).click();
  await page.getByRole("button", { name: /Delete selected layer/i }).click();
  await expect(page.getByRole("button", { name: /01 Liquid Shape normal/i })).toBeVisible();
  await page.getByRole("button", { name: /01 Liquid Shape normal/i }).click();
  await page.getByRole("button", { name: /Delete selected layer/i }).click();
  await expect(page.getByRole("button", { name: /01 Liquid Shape normal/i })).toHaveCount(0);
  await page.getByRole("button", { name: /Add Media Prep/i }).click();
  await expect(page.getByRole("heading", { name: "Media Prep" })).toBeVisible();
  await expect(page.getByRole("button", { name: /01 Media Prep normal/i })).toBeVisible();

  await setRange(page, "Warp", "0");
  await setRange(page, "Clarity", "0");
  await setRange(page, "Grain", "0");
  await setRange(page, "Vignette", "0");
  await setRange(page, "Brightness", "1");
  await setRange(page, "Contrast", "1");
  await setRange(page, "Saturation", "1");
  await setRange(page, "Hue Shift", "0");
  await page.waitForTimeout(100);
  const neutral = await canvasChecksum(page);

  await setRange(page, "Brightness", "1.8");
  await setRange(page, "Contrast", "2.6");
  await setRange(page, "Saturation", "0.25");
  await expect.poll(async () => canvasChecksum(page), {
    intervals: [50, 100, 250],
    timeout: 2_000,
  }).not.toBe(neutral);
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
  await page.waitForTimeout(350);
  const second = await canvasChecksum(page);
  expect(first).toBeGreaterThan(0);
  expect(second).toBe(first);
});

test("png export downloads a nonempty file", async ({ page }) => {
  await page.goto("/");
  await setNumber(page, "Export W", "320");
  await setNumber(page, "Export H", "180");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export PNG/i }).click();
  const download = await downloadPromise;
  const bytes = await downloadBytes(download);
  expect(bytes.length).toBeGreaterThan(1000);
  expect(pngDimensions(bytes)).toEqual({ width: 320, height: 180 });
});
