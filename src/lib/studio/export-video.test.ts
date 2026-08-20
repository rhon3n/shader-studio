import { describe, expect, it, vi } from "vitest";
import {
  createLoopFramePlan,
  isAnimatedExportFormat,
  pickMediaRecorderMime,
} from "./export-video";

describe("video export helpers", () => {
  it("captures one complete loop without duplicating the endpoint frame", () => {
    const plan = createLoopFramePlan(2, 24);

    expect(plan).toHaveLength(48);
    expect(plan[0]).toEqual({ frame: 0, timestampUs: 0, loopPhase: 0 });
    expect(plan.at(-1)).toEqual({
      frame: 47,
      timestampUs: 1_958_333,
      loopPhase: 47 / 48,
    });
    expect(plan.every((frame) => frame.loopPhase < 1)).toBe(true);
  });

  it("uses safe integer timing for invalid duration and frame rate inputs", () => {
    const plan = createLoopFramePlan(Number.NaN, 0);

    expect(plan).toHaveLength(2);
    expect(plan.map((frame) => frame.frame)).toEqual([0, 1]);
    expect(plan[1].timestampUs).toBe(1_000_000);
  });

  it("only shows animation timing controls for animated formats", () => {
    expect(isAnimatedExportFormat("webm")).toBe(true);
    expect(isAnimatedExportFormat("gif")).toBe(true);
    expect(isAnimatedExportFormat("png")).toBe(false);
    expect(isAnimatedExportFormat("webp")).toBe(false);
  });

  it("picks the first browser-supported WebM recorder MIME type", () => {
    const isTypeSupported = vi.fn((mime: string) => mime.includes("vp8"));

    expect(pickMediaRecorderMime(isTypeSupported)).toBe("video/webm;codecs=vp8");
    expect(isTypeSupported).toHaveBeenCalledWith("video/webm;codecs=vp9");
  });

  it("returns null when the browser cannot record WebM", () => {
    expect(pickMediaRecorderMime(() => false)).toBeNull();
  });
});
