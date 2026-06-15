import type { RenderTime } from "./types";

interface PreviewRenderTimeInput {
  nowMs: number;
  mediaTimeSec?: number;
  durationSec?: number;
}

interface ExportRenderTimeInput {
  frame: number;
  fps: number;
  durationSec: number;
  mediaDurationSec?: number;
}

export function loopPhaseFor(timeMs: number, durationSec: number) {
  const durationMs = Math.max(1, durationSec) * 1000;
  return (((timeMs % durationMs) + durationMs) % durationMs) / durationMs;
}

export function createPreviewRenderTime({
  nowMs,
  mediaTimeSec = 0,
  durationSec = 6,
}: PreviewRenderTimeInput): RenderTime {
  const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
  return {
    previewTimeMs: safeNow,
    exportTimeMs: safeNow,
    elapsedSec: safeNow / 1000,
    mediaTimeSec: Math.max(0, mediaTimeSec),
    loopPhase: loopPhaseFor(safeNow, durationSec),
    frame: 0,
    isExport: false,
  };
}

export function createExportRenderTime({
  frame,
  fps,
  durationSec,
  mediaDurationSec,
}: ExportRenderTimeInput): RenderTime {
  const safeFps = Math.max(1, fps);
  const safeFrame = Math.max(0, Math.floor(frame));
  const elapsedSec = safeFrame / safeFps;
  const exportTimeMs = elapsedSec * 1000;
  const safeMediaDuration =
    mediaDurationSec && Number.isFinite(mediaDurationSec)
      ? mediaDurationSec
      : durationSec;
  const mediaTimeSec =
    safeMediaDuration > 0 ? elapsedSec % safeMediaDuration : elapsedSec;

  return {
    previewTimeMs: exportTimeMs,
    exportTimeMs,
    elapsedSec,
    mediaTimeSec,
    loopPhase: loopPhaseFor(exportTimeMs, durationSec),
    frame: safeFrame,
    isExport: true,
  };
}
