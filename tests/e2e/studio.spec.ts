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

async function webmMetadata(page: import("@playwright/test").Page, bytes: Buffer) {
  return await page.evaluate(async (base64) => {
    const binary = atob(base64);
    const data = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([data], { type: "video/webm" }));
    const video = document.createElement("video");
    try {
      video.src = url;
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error("Exported WebM metadata could not be loaded"));
      });
      return { width: video.videoWidth, height: video.videoHeight, duration: video.duration };
    } finally {
      URL.revokeObjectURL(url);
    }
  }, bytes.toString("base64"));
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

test("desktop parameter panel stays usable and every shader exposes editable controls", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");

  const inspector = page.getByRole("region", { name: "Parameters and export" });
  const preview = page.getByRole("region", { name: "Live preview" });
  const parameterPanel = inspector.locator(".parameter-scroll");
  const panelBox = await parameterPanel.boundingBox();
  const previewBox = await preview.boundingBox();
  const inspectorBox = await inspector.boundingBox();

  expect(panelBox).not.toBeNull();
  expect(previewBox).not.toBeNull();
  expect(inspectorBox).not.toBeNull();
  expect(panelBox?.height).toBeGreaterThanOrEqual(200);
  expect((previewBox?.x ?? 0) + (previewBox?.width ?? 0))
    .toBeLessThanOrEqual(inspectorBox?.x ?? 0);
  expect(await parameterPanel.evaluate((panel) => panel.scrollHeight > panel.clientHeight)).toBe(true);

  const addShaderButtons = page.getByRole("button", { name: /^Add / });
  const shaderCount = await addShaderButtons.count();
  expect(shaderCount).toBeGreaterThan(0);

  for (let index = 0; index < shaderCount; index += 1) {
    await addShaderButtons.nth(index).click();
    const range = parameterPanel.locator('input[type="range"]').first();
    await expect(range).toBeAttached();
    await range.scrollIntoViewIfNeeded();
    const original = await range.inputValue();
    const min = Number(await range.getAttribute("min"));
    const max = Number(await range.getAttribute("max"));
    const replacement = String(Number(original) === min ? max : min);
    await range.fill(replacement);
    await expect(range).toHaveValue(replacement);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(parameterPanel).toBeVisible();
  expect((await parameterPanel.boundingBox())?.height).toBeGreaterThanOrEqual(200);

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(parameterPanel).toBeVisible();
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(horizontalOverflow).toBe(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parameterPanel).toBeVisible();
  await parameterPanel.locator('input[type="range"]').first().scrollIntoViewIfNeeded();
  await expect(parameterPanel.locator('input[type="range"]').first()).toBeEditable();
  const narrowOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(narrowOverflow).toBe(0);
  expect(pageErrors).toEqual([]);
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
  await page.locator("#aspect-preset").selectOption("16:9");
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

test("webp and gif export paths still download valid files without page errors", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.goto("/");
  await setNumber(page, "Export W", "256");
  await setNumber(page, "Export H", "256");
  await setNumber(page, "Loop seconds", "1");

  const webpDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export WebP" }).click();
  const webp = await downloadBytes(await webpDownloadPromise);
  expect(webp.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(webp.subarray(8, 12).toString("ascii")).toBe("WEBP");

  const gifDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export GIF" }).click();
  const gif = await downloadBytes(await gifDownloadPromise);
  expect(gif.subarray(0, 6).toString("ascii")).toMatch(/^GIF8[79]a$/);
  expect(gif.length).toBeGreaterThan(1000);
  expect(pageErrors).toEqual([]);
});

test("export aspect ratio lock resizes both ways and uses displayed dimensions", async ({ page }) => {
  await page.goto("/");
  const width = page.getByRole("spinbutton", { name: "Export W", exact: true });
  const height = page.getByRole("spinbutton", { name: "Export H", exact: true });
  const lock = page.getByRole("button", { name: "Lock export aspect ratio" });

  await expect(lock).toHaveAttribute("aria-pressed", "false");
  await setNumber(page, "Export W", "1000");
  await expect(height).toHaveValue("1080");
  await setNumber(page, "Export H", "500");

  await lock.click();
  const unlock = page.getByRole("button", { name: "Unlock export aspect ratio" });
  await expect(unlock).toHaveAttribute("aria-pressed", "true");
  await expect(unlock).toContainText("Locked");

  await setNumber(page, "Export W", "640");
  await expect(height).toHaveValue("320");
  await setNumber(page, "Export H", "480");
  await expect(width).toHaveValue("960");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export PNG/i }).click();
  const bytes = await downloadBytes(await downloadPromise);
  expect(pngDimensions(bytes)).toEqual({ width: 960, height: 480 });

  await unlock.click();
  await setNumber(page, "Export W", "700");
  await expect(height).toHaveValue("480");

  await page.getByRole("button", { name: "Lock export aspect ratio" }).click();
  await setNumber(page, "Export H", "240");
  await expect(width).toHaveValue("350");
});

test("json export downloads current typed project state", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.goto("/");
  await page.getByRole("button", { name: /Add ASCII/i }).click();
  await setRange(page, "Contrast", "1.75");
  await page.getByLabel("Invert").check();
  await setNumber(page, "Export W", "1440");
  await setNumber(page, "Export H", "900");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export project JSON/i }).click();
  const download = await downloadPromise;
  const parsed = JSON.parse((await downloadBytes(download)).toString("utf8"));
  const ascii = parsed.layers.find((layer: { moduleId: string }) => layer.moduleId === "ascii");

  expect(download.suggestedFilename()).toBe("shader-studio.json");
  expect(parsed.exportSettings).toMatchObject({ width: 1440, height: 900 });
  expect(ascii.params.contrast).toBe(1.75);
  expect(typeof ascii.params.contrast).toBe("number");
  expect(ascii.params.invert).toBe(true);
  expect(typeof ascii.params.invert).toBe("boolean");
  expect(pageErrors).toEqual([]);
});

test("animated export controls only appear for animated formats", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("spinbutton", { name: "Loop seconds" })).toBeVisible();
  await expect(page.getByLabel("Frame rate")).toHaveValue("30");
  await page.getByLabel("Format").selectOption("png");
  await expect(page.getByRole("spinbutton", { name: "Loop seconds" })).toHaveCount(0);
  await expect(page.getByLabel("Frame rate")).toHaveCount(0);
});

test("webm export downloads a playable clean loop repeatedly", async ({ page }) => {
  await page.goto("/");
  await setNumber(page, "Export W", "256");
  await setNumber(page, "Export H", "256");
  await setNumber(page, "Loop seconds", "1");
  await page.getByLabel("Frame rate").selectOption("24");

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export WebM" }).click();
    const bytes = await downloadBytes(await downloadPromise);
    expect(bytes.length).toBeGreaterThan(1000);
    expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    const metadata = await webmMetadata(page, bytes);
    expect(metadata.width).toBe(256);
    expect(metadata.height).toBe(256);
    expect(metadata.duration).toBeGreaterThanOrEqual(0.9);
    expect(metadata.duration).toBeLessThanOrEqual(1.1);
    await expect(page.getByRole("status")).toHaveText("WebM downloaded");
  }
});

test("webm export reports unsupported browsers clearly", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "VideoEncoder", { configurable: true, value: undefined });
    Object.defineProperty(window, "VideoFrame", { configurable: true, value: undefined });
    Object.defineProperty(window, "MediaRecorder", { configurable: true, value: undefined });
  });
  await page.goto("/");

  await page.getByRole("button", { name: "Export WebM" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "WebM unavailable: this browser cannot record canvas video",
  );
  await expect(page.getByRole("button", { name: "Export WebM" })).toBeEnabled();
});

test("webm export can be cancelled and releases the exporter for another run", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "VideoEncoder", { configurable: true, value: undefined });
    Object.defineProperty(window, "VideoFrame", { configurable: true, value: undefined });
  });
  await page.goto("/");
  await setNumber(page, "Export W", "256");
  await setNumber(page, "Export H", "256");
  await setNumber(page, "Loop seconds", "5");

  await page.getByRole("button", { name: "Export WebM" }).click();
  await page.getByRole("button", { name: "Cancel video export" }).click();
  await expect(page.getByRole("status")).toHaveText("WebM export cancelled");
  await expect(page.getByRole("button", { name: "Export WebM" })).toBeEnabled();
});
