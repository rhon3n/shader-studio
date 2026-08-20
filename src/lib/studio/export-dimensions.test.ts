import { describe, expect, it } from "vitest";
import {
  captureAspectRatio,
  normalizeExportDimension,
  resizeExportDimensions,
} from "./export-dimensions";

describe("export dimensions", () => {
  it("captures only a valid ratio", () => {
    expect(captureAspectRatio({ width: 1920, height: 1080 })).toBeCloseTo(16 / 9);
    expect(captureAspectRatio({ width: 0, height: 1080 })).toBeNull();
    expect(captureAspectRatio({ width: Number.NaN, height: 1080 })).toBeNull();
  });

  it("normalizes integer dimensions within export limits", () => {
    expect(normalizeExportDimension(511.7)).toBe(512);
    expect(normalizeExportDimension(0)).toBe(2);
    expect(normalizeExportDimension(-10)).toBe(2);
    expect(normalizeExportDimension(99_999)).toBe(3840);
    expect(normalizeExportDimension(Number.NaN)).toBeNull();
  });

  it("resizes height when locked width changes", () => {
    expect(resizeExportDimensions(
      { width: 1920, height: 1080 },
      "width",
      1280,
      16 / 9,
    )).toEqual({ width: 1280, height: 720 });
  });

  it("resizes width when locked height changes", () => {
    expect(resizeExportDimensions(
      { width: 1920, height: 1080 },
      "height",
      900,
      16 / 9,
    )).toEqual({ width: 1600, height: 900 });
  });

  it("keeps edits independent while unlocked", () => {
    expect(resizeExportDimensions(
      { width: 1920, height: 1080 },
      "width",
      1000,
      null,
    )).toEqual({ width: 1000, height: 1080 });
  });

  it("rejects NaN without changing either displayed dimension", () => {
    expect(resizeExportDimensions(
      { width: 1920, height: 1080 },
      "width",
      Number.NaN,
      16 / 9,
    )).toEqual({ width: 1920, height: 1080 });
  });

  it("clamps runaway locked sizes while preserving the ratio", () => {
    expect(resizeExportDimensions(
      { width: 1600, height: 900 },
      "width",
      99_999,
      16 / 9,
    )).toEqual({ width: 3840, height: 2160 });

    expect(resizeExportDimensions(
      { width: 1600, height: 900 },
      "height",
      99_999,
      16 / 9,
    )).toEqual({ width: 3840, height: 2160 });
  });
});
