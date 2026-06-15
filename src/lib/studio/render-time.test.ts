import { describe, expect, it } from "vitest";
import {
  createExportRenderTime,
  createPreviewRenderTime,
  loopPhaseFor,
} from "./render-time";

describe("render-time helpers", () => {
  it("creates preview render time from animation and media clocks", () => {
    const time = createPreviewRenderTime({
      nowMs: 2500,
      mediaTimeSec: 1.25,
      durationSec: 5,
    });

    expect(time.previewTimeMs).toBe(2500);
    expect(time.exportTimeMs).toBe(2500);
    expect(time.elapsedSec).toBeCloseTo(2.5);
    expect(time.mediaTimeSec).toBeCloseTo(1.25);
    expect(time.loopPhase).toBeCloseTo(0.5);
    expect(time.frame).toBe(0);
    expect(time.isExport).toBe(false);
  });

  it("creates deterministic export render time from frame, fps, and duration", () => {
    const time = createExportRenderTime({
      frame: 15,
      fps: 30,
      durationSec: 4,
      mediaDurationSec: 2,
      mediaPlaybackRate: 0.5,
    });

    expect(time.previewTimeMs).toBe(500);
    expect(time.exportTimeMs).toBe(500);
    expect(time.elapsedSec).toBeCloseTo(0.5);
    expect(time.mediaTimeSec).toBeCloseTo(0.25);
    expect(time.loopPhase).toBeCloseTo(0.125);
    expect(time.frame).toBe(15);
    expect(time.isExport).toBe(true);
  });

  it("wraps loop phase and media time deterministically", () => {
    expect(loopPhaseFor(6500, 3)).toBeCloseTo(0.166666, 5);

    const time = createExportRenderTime({
      frame: 75,
      fps: 30,
      durationSec: 3,
      mediaDurationSec: 2,
    });

    expect(time.elapsedSec).toBeCloseTo(2.5);
    expect(time.mediaTimeSec).toBeCloseTo(0.5);
    expect(time.loopPhase).toBeCloseTo(0.833333, 5);
  });
});
