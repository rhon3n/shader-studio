import type { ExportFormatId } from "./types";

export interface LoopFrame {
  frame: number;
  timestampUs: number;
  loopPhase: number;
}

const recorderMimeCandidates = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
] as const;

export function createLoopFramePlan(durationSec: number, fps: number): LoopFrame[] {
  const safeDuration = Number.isFinite(durationSec) ? Math.max(1, durationSec) : 1;
  const safeFps = Number.isFinite(fps) ? Math.max(1, Math.round(fps)) : 1;
  const frameCount = Math.max(2, Math.round(safeDuration * safeFps));

  return Array.from({ length: frameCount }, (_, frame) => ({
    frame,
    timestampUs: Math.round((frame * 1_000_000) / safeFps),
    loopPhase: frame / frameCount,
  }));
}

export function isAnimatedExportFormat(format: ExportFormatId) {
  return format === "webm" || format === "gif";
}

export function pickMediaRecorderMime(isTypeSupported: (mime: string) => boolean): string | null {
  for (const mime of recorderMimeCandidates) {
    try {
      if (isTypeSupported(mime)) return mime;
    } catch {
      return null;
    }
  }
  return null;
}
